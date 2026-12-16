import { createHash, randomUUID } from "node:crypto";
import {
  characteristics,
  industrialDocumentLinks,
  industrialDocumentMarkers,
  industrialDocuments,
  industrialDocumentVersions,
  processSteps,
  productRevisions,
  products,
  projects,
} from "@qualichain/db/schema";
import {
  industrialDocumentDecisionSchema,
  industrialDocumentLinkSchema,
  industrialDocumentUploadSchema,
  industrialMarkerRemoveSchema,
  industrialMarkerSchema,
} from "@qualichain/validation";
import { and, asc, desc, eq } from "drizzle-orm";
import { PDFDocument, PDFName, rgb, StandardFonts } from "pdf-lib";
import {
  attachmentExtension,
  MAX_ATTACHMENT_BYTES,
  readAttachmentBytes,
  removeAttachmentBytes,
  sanitizeOriginalName,
  saveAttachmentBytes,
  validateAttachmentFile,
  validateAttachmentSignature,
} from "./attachment-storage";
import {
  assertOrganizationReferencePermission,
  hasOrganizationReferencePermission,
  listIndustrialScopes,
} from "./industrial-reference";
import {
  type Actor,
  type DbExecutor,
  isUniqueViolation,
  recordAudit,
  ServiceError,
} from "./services";

export async function listIndustrialDocuments(db: DbExecutor, actor: Actor) {
  assertOrganizationReferencePermission(actor, "reference:read");
  return db
    .select()
    .from(industrialDocuments)
    .where(eq(industrialDocuments.tenantId, actor.tenantId))
    .orderBy(asc(industrialDocuments.code));
}

export async function getIndustrialDocument(db: DbExecutor, actor: Actor, id: string) {
  assertOrganizationReferencePermission(actor, "reference:read");
  const [document] = await db
    .select()
    .from(industrialDocuments)
    .where(and(eq(industrialDocuments.tenantId, actor.tenantId), eq(industrialDocuments.id, id)));
  if (!document) return null;
  const [versions, links, markers] = await Promise.all([
    db
      .select()
      .from(industrialDocumentVersions)
      .where(
        and(
          eq(industrialDocumentVersions.tenantId, actor.tenantId),
          eq(industrialDocumentVersions.documentId, id),
        ),
      )
      .orderBy(desc(industrialDocumentVersions.version)),
    db
      .select({
        link: industrialDocumentLinks,
        productCode: products.code,
        revision: productRevisions.revision,
        project: projects.code,
        step: processSteps.code,
        specification: characteristics.code,
      })
      .from(industrialDocumentLinks)
      .innerJoin(
        industrialDocumentVersions,
        and(
          eq(industrialDocumentVersions.id, industrialDocumentLinks.versionId),
          eq(industrialDocumentVersions.tenantId, industrialDocumentLinks.tenantId),
        ),
      )
      .leftJoin(
        products,
        and(
          eq(products.id, industrialDocumentLinks.productId),
          eq(products.tenantId, industrialDocumentLinks.tenantId),
        ),
      )
      .leftJoin(
        productRevisions,
        and(
          eq(productRevisions.id, industrialDocumentLinks.revisionId),
          eq(productRevisions.tenantId, industrialDocumentLinks.tenantId),
        ),
      )
      .leftJoin(
        projects,
        and(
          eq(projects.id, industrialDocumentLinks.projectId),
          eq(projects.tenantId, industrialDocumentLinks.tenantId),
        ),
      )
      .leftJoin(
        processSteps,
        and(
          eq(processSteps.id, industrialDocumentLinks.stepId),
          eq(processSteps.tenantId, industrialDocumentLinks.tenantId),
        ),
      )
      .leftJoin(
        characteristics,
        and(
          eq(characteristics.id, industrialDocumentLinks.specificationId),
          eq(characteristics.tenantId, industrialDocumentLinks.tenantId),
        ),
      )
      .where(
        and(
          eq(industrialDocumentLinks.tenantId, actor.tenantId),
          eq(industrialDocumentVersions.documentId, id),
        ),
      ),
    db
      .select({
        marker: industrialDocumentMarkers,
        code: characteristics.code,
        version: characteristics.specificationVersion,
      })
      .from(industrialDocumentMarkers)
      .innerJoin(
        industrialDocumentVersions,
        and(
          eq(industrialDocumentVersions.id, industrialDocumentMarkers.versionId),
          eq(industrialDocumentVersions.tenantId, industrialDocumentMarkers.tenantId),
        ),
      )
      .innerJoin(
        characteristics,
        and(
          eq(characteristics.id, industrialDocumentMarkers.specificationId),
          eq(characteristics.tenantId, industrialDocumentMarkers.tenantId),
        ),
      )
      .where(
        and(
          eq(industrialDocumentMarkers.tenantId, actor.tenantId),
          eq(industrialDocumentVersions.documentId, id),
        ),
      )
      .orderBy(asc(industrialDocumentMarkers.page), asc(industrialDocumentMarkers.number)),
  ]);
  return { document, versions, links, markers };
}

function validateDocumentFile(file: { name: string; mimeType: string; bytes: Buffer }) {
  const originalName = sanitizeOriginalName(file.name),
    extension = attachmentExtension(originalName);
  if (!file.bytes.length || file.bytes.length > MAX_ATTACHMENT_BYTES)
    throw new ServiceError("attachment_size_invalid", 400);
  if (["docx", "xlsx", "dwg", "step", "stp"].includes(extension)) {
    const signature =
      extension === "docx" || extension === "xlsx"
        ? file.bytes.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]))
        : extension === "dwg"
          ? /^AC10\d\d/.test(file.bytes.subarray(0, 6).toString("ascii"))
          : file.bytes.subarray(0, 80).toString("ascii").trimStart().startsWith("ISO-10303-21;");
    if (!signature) throw new ServiceError("attachment_content_mismatch", 400);
  } else {
    validateAttachmentFile({
      name: originalName,
      mimeType: file.mimeType,
      sizeBytes: file.bytes.length,
    });
    validateAttachmentSignature(extension, file.bytes);
  }
  return { originalName, extension };
}

export async function storeIndustrialDocument(
  db: DbExecutor,
  actor: Actor,
  raw: unknown,
  file: { name: string; mimeType: string; bytes: Buffer },
) {
  assertOrganizationReferencePermission(actor, "reference:define");
  const input = industrialDocumentUploadSchema.parse(raw);
  const metadata = validateDocumentFile(file);
  const id = randomUUID();
  const storage = await saveAttachmentBytes(actor.tenantId, id, file.bytes);
  try {
    return await db.transaction(async (tx) => {
      let documentId: string,
        version = 1;
      if ("documentId" in input) {
        documentId = input.documentId;
        const [document] = await tx
          .select({ id: industrialDocuments.id })
          .from(industrialDocuments)
          .where(
            and(
              eq(industrialDocuments.tenantId, actor.tenantId),
              eq(industrialDocuments.id, documentId),
            ),
          )
          .for("update");
        if (!document) throw new ServiceError("industrial_catalogue_reference", 404);
        const [latest] = await tx
          .select({
            version: industrialDocumentVersions.version,
            status: industrialDocumentVersions.status,
          })
          .from(industrialDocumentVersions)
          .where(
            and(
              eq(industrialDocumentVersions.tenantId, actor.tenantId),
              eq(industrialDocumentVersions.documentId, documentId),
            ),
          )
          .orderBy(desc(industrialDocumentVersions.version))
          .limit(1);
        if (
          !latest ||
          latest.version !== input.expectedVersion ||
          !["approved", "withdrawn"].includes(latest.status)
        )
          throw new ServiceError("industrial_catalogue_conflict", 409);
        version = latest.version + 1;
      } else {
        documentId = randomUUID();
        await tx.insert(industrialDocuments).values({
          id: documentId,
          tenantId: actor.tenantId,
          code: input.code,
          title: input.title,
          category: input.category,
        });
      }
      await tx.insert(industrialDocumentVersions).values({
        id,
        tenantId: actor.tenantId,
        documentId,
        version,
        createdBy: actor.userId,
        ...metadata,
        ...storage,
        sizeBytes: file.bytes.length,
        reason: input.reason,
      });
      await documentAudit(tx, actor, "reference.document_version_created", id, {
        documentId,
        version,
        sha256: storage.sha256,
        reason: input.reason,
      });
      return documentId;
    });
  } catch (error) {
    await removeAttachmentBytes(actor.tenantId, storage.storageKey);
    if (isUniqueViolation(error)) throw new ServiceError("industrial_catalogue_duplicate", 409);
    throw error;
  }
}

function versionById(db: DbExecutor, actor: Actor, id: string) {
  return db
    .select()
    .from(industrialDocumentVersions)
    .where(
      and(
        eq(industrialDocumentVersions.tenantId, actor.tenantId),
        eq(industrialDocumentVersions.id, id),
      ),
    );
}
export async function decideIndustrialDocument(db: DbExecutor, actor: Actor, raw: unknown) {
  const input = industrialDocumentDecisionSchema.parse(raw);
  assertOrganizationReferencePermission(
    actor,
    input.decision === "approve" ? "workflow:review" : "reference:define",
  );
  return db.transaction(async (tx) => {
    const [version] = await versionById(tx, actor, input.versionId).for("update");
    if (!version) throw new ServiceError("industrial_catalogue_reference", 404);
    const { decision } = input;
    if (
      (decision === "submit" && version.status !== "draft") ||
      (decision === "approve" &&
        (version.status !== "in_review" ||
          actor.role !== "quality_engineer" ||
          [version.createdBy, version.submittedBy].includes(actor.userId))) ||
      (decision === "withdraw" && !["draft", "in_review"].includes(version.status))
    )
      throw new ServiceError("industrial_document_decision", 409);
    if (decision !== "withdraw") await readVerifiedDocument(actor, version);
    await tx
      .update(industrialDocumentVersions)
      .set(
        decision === "submit"
          ? { status: "in_review", submittedBy: actor.userId }
          : decision === "approve"
            ? { status: "approved", approvedBy: actor.userId, decidedAt: new Date() }
            : { status: "withdrawn", decidedAt: new Date() },
      )
      .where(
        and(
          eq(industrialDocumentVersions.tenantId, actor.tenantId),
          eq(industrialDocumentVersions.id, version.id),
        ),
      );
    await documentAudit(tx, actor, `reference.document_${decision}`, version.id, {
      reason: input.reason,
    });
  });
}

export async function linkIndustrialDocument(db: DbExecutor, actor: Actor, raw: unknown) {
  assertOrganizationReferencePermission(actor, "reference:define");
  const input = industrialDocumentLinkSchema.parse(raw);
  const columns = {
    product: "productId",
    revision: "revisionId",
    project: "projectId",
    step: "stepId",
    specification: "specificationId",
  } as const;
  return db.transaction(async (tx) => {
    const [version] = await versionById(tx, actor, input.versionId);
    if (!version || version.status === "withdrawn")
      throw new ServiceError("industrial_catalogue_reference", 404);
    try {
      await tx.insert(industrialDocumentLinks).values({
        id: randomUUID(),
        tenantId: actor.tenantId,
        versionId: version.id,
        createdBy: actor.userId,
        [columns[input.type]]: input.targetId,
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ServiceError("industrial_catalogue_duplicate", 409);
      const cause = error instanceof Error && error.cause instanceof Error ? error.cause : error;
      if (cause instanceof Error && cause.message === "industrial_document_link_scope")
        throw new ServiceError("industrial_catalogue_reference", 404);
      throw error;
    }
    await documentAudit(tx, actor, "reference.document_link_added", version.id, {
      type: input.type,
      targetId: input.targetId,
    });
  });
}

async function readVerifiedDocument(
  actor: Actor,
  version: typeof industrialDocumentVersions.$inferSelect,
) {
  const bytes = await readAttachmentBytes(actor.tenantId, version.storageKey);
  if (
    bytes.length !== version.sizeBytes ||
    createHash("sha256").update(bytes).digest("hex") !== version.sha256
  )
    throw new ServiceError("industrial_document_integrity", 409);
  return bytes;
}

export async function readIndustrialDocument(
  db: DbExecutor,
  actor: Actor,
  versionId: string,
  preview: boolean,
  projectId?: string,
  backgroundOnly = false,
) {
  const global = hasOrganizationReferencePermission(actor, "reference:read");
  if (!global) {
    const scopes = await listIndustrialScopes(db, actor);
    if (!projectId || !scopes.some((scope) => scope.projectId === projectId))
      throw new ServiceError("forbidden", 403);
    const [link] = await db
      .select({ id: industrialDocumentLinks.id })
      .from(industrialDocumentLinks)
      .where(
        and(
          eq(industrialDocumentLinks.tenantId, actor.tenantId),
          eq(industrialDocumentLinks.versionId, versionId),
          eq(industrialDocumentLinks.projectId, projectId),
        ),
      );
    if (!link) throw new ServiceError("industrial_catalogue_reference", 404);
  }
  const [version] = await versionById(db, actor, versionId);
  if (!version || (!global && version.status !== "approved"))
    throw new ServiceError("industrial_catalogue_reference", 404);
  if (backgroundOnly) {
    assertOrganizationReferencePermission(actor, "reference:define");
    if (!preview || version.status !== "draft")
      throw new ServiceError("industrial_document_immutable", 409);
  }
  const bytes = await readVerifiedDocument(actor, version);
  if (!preview) return { bytes, name: version.originalName, inline: false };
  if (version.extension !== "pdf") throw new ServiceError("attachment_type_not_allowed", 400);
  const source = await loadPdf(bytes);
  const output = await PDFDocument.create();
  const pages = await output.copyPages(source, source.getPageIndices());
  const font = await output.embedFont(StandardFonts.HelveticaBold);
  const markers = backgroundOnly
    ? []
    : await db
        .select()
        .from(industrialDocumentMarkers)
        .where(
          and(
            eq(industrialDocumentMarkers.tenantId, actor.tenantId),
            eq(industrialDocumentMarkers.versionId, versionId),
          ),
        );
  for (const [index, page] of pages.entries()) {
    page.node.delete(PDFName.of("Annots"));
    page.node.delete(PDFName.of("AA"));
    const box = page.getCropBox();
    for (const marker of markers.filter((item) => item.page === index + 1)) {
      const x = box.x + marker.x * box.width,
        y = box.y + (1 - marker.y) * box.height;
      page.drawCircle({ x, y, size: 11, color: rgb(0.08, 0.37, 0.34), opacity: 0.95 });
      const label = String(marker.number);
      page.drawText(label, {
        x: x - font.widthOfTextAtSize(label, 9) / 2,
        y: y - 3,
        size: 9,
        font,
        color: rgb(1, 1, 1),
      });
    }
    output.addPage(page);
  }
  return { bytes: await output.save(), name: version.originalName, inline: true };
}

async function loadPdf(bytes: Buffer) {
  try {
    const pdf = await PDFDocument.load(bytes, {
      updateMetadata: false,
      throwOnInvalidObject: true,
    });
    if (pdf.getPageCount() > 150) throw new Error("preview limit");
    return pdf;
  } catch {
    throw new ServiceError("industrial_document_pdf", 400);
  }
}

export async function saveIndustrialDocumentMarker(db: DbExecutor, actor: Actor, raw: unknown) {
  assertOrganizationReferencePermission(actor, "reference:define");
  const { markerId, ...input } = industrialMarkerSchema.parse(raw);
  return db.transaction(async (tx) => {
    const [version] = await versionById(tx, actor, input.versionId).for("update");
    if (version?.status !== "draft" || version.extension !== "pdf")
      throw new ServiceError("industrial_document_immutable", 409);
    const [specification] = await tx
      .select({ id: characteristics.id })
      .from(characteristics)
      .where(
        and(
          eq(characteristics.tenantId, actor.tenantId),
          eq(characteristics.id, input.specificationId),
        ),
      );
    if (!specification) throw new ServiceError("industrial_catalogue_reference", 404);
    const pdf = await loadPdf(await readVerifiedDocument(actor, version));
    if (input.page > pdf.getPageCount()) throw new ServiceError("industrial_document_pdf", 400);
    const values = { ...input, x: input.x / 100, y: input.y / 100 };
    try {
      if (markerId) {
        const [updated] = await tx
          .update(industrialDocumentMarkers)
          .set(values)
          .where(
            and(
              eq(industrialDocumentMarkers.tenantId, actor.tenantId),
              eq(industrialDocumentMarkers.versionId, version.id),
              eq(industrialDocumentMarkers.id, markerId),
            ),
          )
          .returning({ id: industrialDocumentMarkers.id });
        if (!updated) throw new ServiceError("industrial_catalogue_reference", 404);
      } else
        await tx
          .insert(industrialDocumentMarkers)
          .values({ ...values, id: randomUUID(), tenantId: actor.tenantId });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ServiceError("industrial_catalogue_duplicate", 409);
      throw error;
    }
    await documentAudit(tx, actor, "reference.document_marker_saved", version.id, {
      ...input,
      markerId,
    });
  });
}

export async function removeIndustrialDocumentMarker(db: DbExecutor, actor: Actor, raw: unknown) {
  assertOrganizationReferencePermission(actor, "reference:define");
  const { versionId, markerId } = industrialMarkerRemoveSchema.parse(raw);
  return db.transaction(async (tx) => {
    const [version] = await versionById(tx, actor, versionId).for("update");
    if (version?.status !== "draft") throw new ServiceError("industrial_document_immutable", 409);
    const [marker] = await tx
      .delete(industrialDocumentMarkers)
      .where(
        and(
          eq(industrialDocumentMarkers.tenantId, actor.tenantId),
          eq(industrialDocumentMarkers.versionId, versionId),
          eq(industrialDocumentMarkers.id, markerId),
        ),
      )
      .returning();
    if (!marker) throw new ServiceError("industrial_catalogue_reference", 404);
    await documentAudit(tx, actor, "reference.document_marker_removed", versionId, {
      markerId,
      number: marker.number,
    });
  });
}

async function documentAudit(
  db: DbExecutor,
  actor: Actor,
  action: string,
  entityId: string,
  metadata: Record<string, unknown>,
) {
  await recordAudit(db, {
    tenantId: actor.tenantId,
    actorUserId: actor.userId,
    action,
    entityType: "industrial_document_version",
    entityId,
    metadata,
  });
}
