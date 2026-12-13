import { randomUUID } from "node:crypto";
import { attachments, bomItems, productRevisions, products, users } from "@qualichain/db/schema";
import type { AttachmentKind } from "@qualichain/validation";
import { and, asc, eq, sql } from "drizzle-orm";
import { assertProjectManage, assertProjectRead, withAudit } from "./apqp-services";
import {
  logicalAttachmentName,
  MAX_ATTACHMENT_BYTES,
  readAttachmentBytes,
  removeAttachmentBytes,
  sanitizeOriginalName,
  saveAttachmentBytes,
  signedAttachmentUrl,
  validateAttachmentFile,
  validateAttachmentSignature,
} from "./attachment-storage";
import { parseBomCsv } from "./bom-csv";
import {
  type Actor,
  assertPermission,
  type DbExecutor,
  isUniqueViolation,
  recordAudit,
  ServiceError,
} from "./services";

const KIND_EXTENSIONS: Record<AttachmentKind, readonly string[]> = {
  drawing: ["pdf", "dxf", "png", "jpg", "jpeg"],
  bom: ["csv"],
  other: ["pdf", "dxf", "csv", "txt", "png", "jpg", "jpeg"],
};

export type AttachmentRow = {
  id: string;
  kind: AttachmentKind;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  version: number;
  uploadedByName: string;
  createdAt: Date;
  productCode: string;
  productRevision: string;
  productRevisionId: string;
  downloadUrl: string;
};

export type BomItemRow = {
  id: string;
  itemCode: string;
  description: string;
  quantity: number;
  unit: string;
  sequence: number;
  attachmentId: string | null;
};

export type RevisionOption = {
  id: string;
  productCode: string;
  revision: string;
  label: string | null;
  status: string;
};

async function getProjectRevision(
  db: DbExecutor,
  actor: Actor,
  projectId: string,
  productRevisionId: string,
) {
  const [revision] = await db
    .select({
      id: productRevisions.id,
      projectId: productRevisions.projectId,
      siteId: productRevisions.siteId,
      status: productRevisions.status,
      revision: productRevisions.revision,
    })
    .from(productRevisions)
    .innerJoin(
      products,
      and(eq(products.id, productRevisions.productId), eq(products.tenantId, actor.tenantId)),
    )
    .where(
      and(
        eq(productRevisions.id, productRevisionId),
        eq(productRevisions.tenantId, actor.tenantId),
      ),
    )
    .limit(1);
  if (!revision || revision.projectId !== projectId) {
    throw new ServiceError("product_revision_project_mismatch", 400);
  }
  return revision;
}

export async function listProjectRevisionOptions(
  db: DbExecutor,
  actor: Actor,
  projectId: string,
): Promise<RevisionOption[]> {
  assertPermission(actor, "apqp:read");
  await assertProjectRead(db, actor, projectId);
  return db
    .select({
      id: productRevisions.id,
      productCode: products.code,
      revision: productRevisions.revision,
      label: productRevisions.label,
      status: productRevisions.status,
    })
    .from(productRevisions)
    .innerJoin(
      products,
      and(eq(products.id, productRevisions.productId), eq(products.tenantId, actor.tenantId)),
    )
    .where(
      and(eq(productRevisions.tenantId, actor.tenantId), eq(productRevisions.projectId, projectId)),
    )
    .orderBy(asc(products.code), asc(productRevisions.revision));
}

export async function listProjectAttachments(
  db: DbExecutor,
  actor: Actor,
  projectId: string,
): Promise<AttachmentRow[]> {
  assertPermission(actor, "apqp:read");
  await assertProjectRead(db, actor, projectId);
  const rows = await db
    .select({
      id: attachments.id,
      kind: attachments.kind,
      originalName: attachments.originalName,
      mimeType: attachments.mimeType,
      sizeBytes: attachments.sizeBytes,
      sha256: attachments.sha256,
      version: attachments.version,
      uploadedByName: users.displayName,
      createdAt: attachments.createdAt,
      productCode: products.code,
      productRevision: productRevisions.revision,
      productRevisionId: attachments.productRevisionId,
    })
    .from(attachments)
    .innerJoin(users, eq(users.id, attachments.uploadedByUserId))
    .innerJoin(
      productRevisions,
      and(
        eq(productRevisions.id, attachments.productRevisionId),
        eq(productRevisions.tenantId, actor.tenantId),
      ),
    )
    .innerJoin(
      products,
      and(eq(products.id, productRevisions.productId), eq(products.tenantId, actor.tenantId)),
    )
    .where(and(eq(attachments.tenantId, actor.tenantId), eq(attachments.projectId, projectId)))
    .orderBy(asc(attachments.createdAt), asc(attachments.originalName));
  return rows.map((row) => ({ ...row, downloadUrl: signedAttachmentUrl(row.id) }));
}

export async function uploadProjectAttachment(
  db: DbExecutor,
  actor: Actor,
  input: { projectId: string; productRevisionId: string; kind: AttachmentKind },
  file: { name: string; mimeType: string; sizeBytes: number; bytes: Buffer },
): Promise<{ id: string }> {
  assertPermission(actor, "apqp:manage");
  await assertProjectManage(db, actor, input.projectId);
  const revision = await getProjectRevision(db, actor, input.projectId, input.productRevisionId);
  if (file.sizeBytes !== file.bytes.length || file.bytes.length > MAX_ATTACHMENT_BYTES) {
    throw new ServiceError("attachment_size_invalid", 400);
  }
  const { extension, originalName } = validateAttachmentFile({
    name: file.name,
    mimeType: file.mimeType,
    sizeBytes: file.sizeBytes,
  });
  if (!KIND_EXTENSIONS[input.kind].includes(extension)) {
    throw new ServiceError("attachment_kind_mismatch", 400);
  }
  validateAttachmentSignature(extension, file.bytes);

  const logicalName = logicalAttachmentName(originalName);
  const [versionRow] = await db
    .select({ version: sql<number>`coalesce(max(${attachments.version}), 0)` })
    .from(attachments)
    .where(
      and(
        eq(attachments.tenantId, actor.tenantId),
        eq(attachments.productRevisionId, revision.id),
        eq(attachments.kind, input.kind),
        eq(attachments.logicalName, logicalName),
      ),
    );
  const version = Number(versionRow?.version ?? 0) + 1;
  const id = randomUUID();
  const { storageKey, sha256 } = await saveAttachmentBytes(actor.tenantId, id, file.bytes);

  try {
    await withAudit(
      db,
      async (tx) => {
        await tx.insert(attachments).values({
          id,
          tenantId: actor.tenantId,
          projectId: input.projectId,
          productRevisionId: revision.id,
          kind: input.kind,
          originalName: sanitizeOriginalName(originalName),
          logicalName,
          storageKey,
          mimeType: file.mimeType.toLowerCase().split(";")[0]?.trim() ?? "application/octet-stream",
          sizeBytes: file.sizeBytes,
          sha256,
          version,
          uploadedByUserId: actor.userId,
        });
      },
      {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        action: "apqp.attachment.uploaded",
        entityType: "attachment",
        entityId: id,
        metadata: {
          projectId: input.projectId,
          productRevisionId: revision.id,
          kind: input.kind,
          version,
          sizeBytes: file.sizeBytes,
          mimeType: file.mimeType,
          sha256,
        },
      },
    );
  } catch (error) {
    await removeAttachmentBytes(actor.tenantId, storageKey);
    if (isUniqueViolation(error)) {
      throw new ServiceError("attachment_version_conflict", 409);
    }
    throw error;
  }
  return { id };
}

async function getAttachmentRow(
  db: DbExecutor,
  actor: Actor,
  attachmentId: string,
): Promise<{
  id: string;
  tenantId: string;
  projectId: string;
  productRevisionId: string;
  kind: AttachmentKind;
  originalName: string;
  storageKey: string;
  mimeType: string;
  sizeBytes: number;
  version: number;
}> {
  const [row] = await db
    .select({
      id: attachments.id,
      tenantId: attachments.tenantId,
      projectId: attachments.projectId,
      productRevisionId: attachments.productRevisionId,
      kind: attachments.kind,
      originalName: attachments.originalName,
      storageKey: attachments.storageKey,
      mimeType: attachments.mimeType,
      sizeBytes: attachments.sizeBytes,
      version: attachments.version,
    })
    .from(attachments)
    .where(and(eq(attachments.id, attachmentId), eq(attachments.tenantId, actor.tenantId)))
    .limit(1);
  if (!row) {
    throw new ServiceError("invalid_attachment", 404);
  }
  return row;
}

export async function authorizeAttachmentDownload(
  db: DbExecutor,
  actor: Actor,
  attachmentId: string,
): Promise<{
  attachment: { id: string; originalName: string; mimeType: string; sizeBytes: number };
  bytes: Buffer;
}> {
  const row = await getAttachmentRow(db, actor, attachmentId);
  assertPermission(actor, "apqp:read");
  await assertProjectRead(db, actor, row.projectId);
  const bytes = await readAttachmentBytes(actor.tenantId, row.storageKey);
  await recordAudit(db, {
    tenantId: actor.tenantId,
    actorUserId: actor.userId,
    action: "apqp.attachment.downloaded",
    entityType: "attachment",
    entityId: row.id,
    metadata: {
      projectId: row.projectId,
      productRevisionId: row.productRevisionId,
      kind: row.kind,
      version: row.version,
    },
  });
  return {
    attachment: {
      id: row.id,
      originalName: row.originalName,
      mimeType: row.mimeType,
      sizeBytes: row.sizeBytes,
    },
    bytes,
  };
}

export async function getAttachmentPreview(
  db: DbExecutor,
  actor: Actor,
  attachmentId: string,
): Promise<{
  text: string | null;
  kind: AttachmentKind;
  originalName: string;
  projectId: string;
  productRevisionId: string;
  version: number;
  sizeBytes: number;
}> {
  const row = await getAttachmentRow(db, actor, attachmentId);
  assertPermission(actor, "apqp:read");
  await assertProjectRead(db, actor, row.projectId);
  const metadata = {
    kind: row.kind,
    originalName: row.originalName,
    projectId: row.projectId,
    productRevisionId: row.productRevisionId,
    version: row.version,
    sizeBytes: row.sizeBytes,
  };
  if (row.kind !== "bom" && !row.mimeType.startsWith("text/")) {
    return { ...metadata, text: null };
  }
  const bytes = await readAttachmentBytes(actor.tenantId, row.storageKey);
  const text = bytes.subarray(0, 8192).toString("utf8").split("\u0000").join("");
  return { ...metadata, text };
}

export async function importBomFromAttachment(
  db: DbExecutor,
  actor: Actor,
  input: { projectId: string; attachmentId: string },
): Promise<{ created: number }> {
  assertPermission(actor, "apqp:manage");
  await assertProjectManage(db, actor, input.projectId);
  const row = await getAttachmentRow(db, actor, input.attachmentId);
  if (row.projectId !== input.projectId) {
    throw new ServiceError("invalid_attachment", 404);
  }
  if (row.kind !== "bom") {
    throw new ServiceError("attachment_kind_mismatch", 400);
  }
  const bytes = await readAttachmentBytes(actor.tenantId, row.storageKey);
  const rows = parseBomCsv(bytes.toString("utf8"));
  const existing = await db
    .select({ itemCode: bomItems.itemCode })
    .from(bomItems)
    .where(
      and(
        eq(bomItems.tenantId, actor.tenantId),
        eq(bomItems.productRevisionId, row.productRevisionId),
      ),
    );
  const existingCodes = new Set(existing.map((item) => item.itemCode.toLowerCase()));
  if (rows.some((item) => existingCodes.has(item.itemCode.toLowerCase()))) {
    throw new ServiceError("bom_duplicate_item", 409);
  }
  let created = 0;
  try {
    await withAudit(
      db,
      async (tx) => {
        await tx.insert(bomItems).values(
          rows.map((item) => ({
            id: randomUUID(),
            tenantId: actor.tenantId,
            productRevisionId: row.productRevisionId,
            attachmentId: row.id,
            itemCode: item.itemCode,
            description: item.description,
            quantity: item.quantity,
            unit: item.unit,
            sequence: item.sequence,
          })),
        );
        created = rows.length;
      },
      {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        action: "apqp.bom.imported",
        entityType: "attachment",
        entityId: row.id,
        metadata: {
          projectId: input.projectId,
          productRevisionId: row.productRevisionId,
          created: rows.length,
        },
      },
    );
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new ServiceError("bom_duplicate_item", 409);
    }
    throw error;
  }
  return { created };
}

export async function listBomItems(
  db: DbExecutor,
  actor: Actor,
  projectId: string,
  productRevisionId: string,
): Promise<BomItemRow[]> {
  assertPermission(actor, "apqp:read");
  await assertProjectRead(db, actor, projectId);
  const revision = await getProjectRevision(db, actor, projectId, productRevisionId);
  return db
    .select({
      id: bomItems.id,
      itemCode: bomItems.itemCode,
      description: bomItems.description,
      quantity: bomItems.quantity,
      unit: bomItems.unit,
      sequence: bomItems.sequence,
      attachmentId: bomItems.attachmentId,
    })
    .from(bomItems)
    .where(and(eq(bomItems.tenantId, actor.tenantId), eq(bomItems.productRevisionId, revision.id)))
    .orderBy(asc(bomItems.sequence), asc(bomItems.itemCode));
}
