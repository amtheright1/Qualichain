import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { hashPassword } from "@qualichain/auth";
import { ensureApqpDemoTemplate } from "@qualichain/db/apqp-template";
import type { Database } from "@qualichain/db/client";
import { attachments, bomItems, memberships, sites, tenants, users } from "@qualichain/db/schema";
import { createTestDatabase } from "@qualichain/db/test-utils";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createProjectFromTemplate, listApqpTemplates } from "./apqp-services";
import {
  authorizeAttachmentDownload,
  getAttachmentPreview,
  importBomFromAttachment,
  listBomItems,
  listProjectAttachments,
  listProjectRevisionOptions,
  uploadProjectAttachment,
} from "./attachment-services";
import {
  signAttachmentAccess,
  signedAttachmentUrl,
  verifyAttachmentAccess,
} from "./attachment-storage";
import { createProduct, createProductRevision, ensureReferenceCatalog } from "./reference-services";
import type { Actor } from "./services";

let db: Database;
let close: () => Promise<void>;
let passwordHash: string;
let storageDir: string;

type Fixture = {
  tenantId: string;
  siteId: string;
  managerId: string;
  qualityId: string;
  qualityMembershipId: string;
  outsiderId: string;
  outsiderMembershipId: string;
  projectId: string;
  productRevisionId: string;
};

function actor(
  fixture: Fixture,
  userId: string,
  role: Actor["role"],
  siteId: string | null = null,
): Actor {
  return { userId, tenantId: fixture.tenantId, role, siteId };
}

async function createFixture(slug: string): Promise<Fixture> {
  const tenantId = randomUUID();
  const siteId = randomUUID();
  const managerId = randomUUID();
  const qualityId = randomUUID();
  const outsiderId = randomUUID();
  const qualityMembershipId = randomUUID();
  const outsiderMembershipId = randomUUID();

  await db.insert(tenants).values({ id: tenantId, name: slug, slug });
  await db.insert(sites).values({ id: siteId, tenantId, code: "ATT", name: `${slug} site` });
  await db.insert(users).values([
    { id: managerId, email: `${slug}.pm@example.test`, displayName: "Manager", passwordHash },
    {
      id: qualityId,
      email: `${slug}.quality@example.test`,
      displayName: "Quality",
      passwordHash,
    },
    {
      id: outsiderId,
      email: `${slug}.outside@example.test`,
      displayName: "Outside",
      passwordHash,
    },
  ]);
  await db.insert(memberships).values([
    { id: randomUUID(), userId: managerId, tenantId, siteId, role: "project_manager" },
    { id: qualityMembershipId, userId: qualityId, tenantId, siteId, role: "quality_engineer" },
    { id: outsiderMembershipId, userId: outsiderId, tenantId, siteId, role: "methods" },
  ]);
  await ensureReferenceCatalog(db, tenantId);
  await ensureApqpDemoTemplate(db, tenantId);

  const manager: Actor = { userId: managerId, tenantId, role: "project_manager", siteId };
  const template = (await listApqpTemplates(db, manager))[0];
  if (!template) {
    throw new Error("missing template");
  }
  const project = await createProjectFromTemplate(db, manager, {
    code: "ATT-001",
    name: "Attachment project",
    siteId,
    templateId: template.id,
    teamMembershipIds: [qualityMembershipId],
  });
  const product = await createProduct(db, manager, {
    code: "PRD-ATT",
    name: "Produit pièces jointes",
    description: undefined,
  });
  const revision = await createProductRevision(db, manager, {
    productId: product.id,
    revision: "A",
    label: "Révision A",
    projectId: project.id,
    siteId,
  });
  return {
    tenantId,
    siteId,
    managerId,
    qualityId,
    qualityMembershipId,
    outsiderId,
    outsiderMembershipId,
    projectId: project.id,
    productRevisionId: revision.id,
  };
}

const pdfBytes = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n%%EOF\n");

beforeAll(async () => {
  storageDir = await mkdtemp(path.join(tmpdir(), "qualichain-attachments-"));
  process.env.ATTACHMENT_STORAGE_DIR = storageDir;
  process.env.AUTH_SECRET = process.env.AUTH_SECRET ?? "test-secret-value-123456";
  const testDb = await createTestDatabase();
  db = testDb.db;
  close = () => testDb.client.close();
  passwordHash = await hashPassword("Demo1234!");
});

afterAll(async () => {
  await close();
  await rm(storageDir, { recursive: true, force: true });
});

describe("private APQP attachments and BOM import", () => {
  it("stores immutable versions, lists signed URLs and rejects bad files", async () => {
    const fixture = await createFixture("attach-a");
    const manager = actor(fixture, fixture.managerId, "project_manager", fixture.siteId);
    const quality = actor(fixture, fixture.qualityId, "quality_engineer", fixture.siteId);

    const options = await listProjectRevisionOptions(db, quality, fixture.projectId);
    expect(options).toHaveLength(1);

    const first = await uploadProjectAttachment(
      db,
      manager,
      {
        projectId: fixture.projectId,
        productRevisionId: fixture.productRevisionId,
        kind: "drawing",
      },
      {
        name: "../../Plan A.pdf",
        mimeType: "application/pdf",
        sizeBytes: pdfBytes.length,
        bytes: pdfBytes,
      },
    );
    const secondBytes = Buffer.concat([pdfBytes, Buffer.from("\n%v2")]);
    const second = await uploadProjectAttachment(
      db,
      manager,
      {
        projectId: fixture.projectId,
        productRevisionId: fixture.productRevisionId,
        kind: "drawing",
      },
      {
        name: "Plan A.pdf",
        mimeType: "application/pdf",
        sizeBytes: secondBytes.length,
        bytes: secondBytes,
      },
    );
    expect(first.id).not.toBe(second.id);

    await expect(
      uploadProjectAttachment(
        db,
        manager,
        {
          projectId: fixture.projectId,
          productRevisionId: fixture.productRevisionId,
          kind: "drawing",
        },
        {
          name: "Faux.pdf",
          mimeType: "application/pdf",
          sizeBytes: 5,
          bytes: Buffer.from("hello"),
        },
      ),
    ).rejects.toThrow("attachment_content_mismatch");
    await expect(
      uploadProjectAttachment(
        db,
        manager,
        {
          projectId: fixture.projectId,
          productRevisionId: fixture.productRevisionId,
          kind: "drawing",
        },
        {
          name: "Type.pdf",
          mimeType: "image/png",
          sizeBytes: pdfBytes.length,
          bytes: pdfBytes,
        },
      ),
    ).rejects.toThrow("attachment_type_not_allowed");
    await expect(
      uploadProjectAttachment(
        db,
        manager,
        {
          projectId: fixture.projectId,
          productRevisionId: fixture.productRevisionId,
          kind: "bom",
        },
        {
          name: "Plan A.pdf",
          mimeType: "application/pdf",
          sizeBytes: pdfBytes.length,
          bytes: pdfBytes,
        },
      ),
    ).rejects.toThrow("attachment_kind_mismatch");

    const list = await listProjectAttachments(db, quality, fixture.projectId);
    expect(list.map((row) => row.version)).toEqual([1, 2]);
    expect(list[0]?.originalName).toBe("Plan A.pdf");
    expect(list[0]?.downloadUrl).toMatch(
      new RegExp(`^/api/attachments/${list[0]?.id}/download\\?expires=\\d+&signature=`),
    );

    const url = new URL(`http://localhost${signedAttachmentUrl(list[0]?.id ?? "")}`);
    const expires = Number(url.searchParams.get("expires"));
    const signature = url.searchParams.get("signature") ?? "";
    expect(verifyAttachmentAccess(list[0]?.id ?? "", expires, signature)).toBe(true);
    expect(verifyAttachmentAccess(list[0]?.id ?? "", expires + 1, signature)).toBe(false);
    expect(verifyAttachmentAccess(list[0]?.id ?? "", Date.now() - 1000, signature)).toBe(false);
    expect(
      verifyAttachmentAccess(list[0]?.id ?? "", expires, signAttachmentAccess("other", expires)),
    ).toBe(false);

    const download = await authorizeAttachmentDownload(db, quality, list[0]?.id ?? "");
    expect(download.attachment.originalName).toBe("Plan A.pdf");
    expect(download.bytes.length).toBeGreaterThanOrEqual(pdfBytes.length);

    const outsider = actor(fixture, fixture.outsiderId, "methods", fixture.siteId);
    await expect(authorizeAttachmentDownload(db, outsider, list[0]?.id ?? "")).rejects.toThrow(
      "project_access_denied",
    );

    await expect(
      db
        .update(attachments)
        .set({ originalName: "Altéré.pdf" })
        .where(eq(attachments.id, first.id)),
    ).rejects.toThrow();
  });

  it("previews and imports a CSV nomenclature without overwriting existing items", async () => {
    const fixture = await createFixture("attach-b");
    const manager = actor(fixture, fixture.managerId, "project_manager", fixture.siteId);
    const csv = Buffer.from(
      "item_code,description,quantity,unit,sequence\nA-1,Vis inox,2,pc,10\nA-2,Écrou,4,pc,20\n",
    );
    const uploaded = await uploadProjectAttachment(
      db,
      manager,
      {
        projectId: fixture.projectId,
        productRevisionId: fixture.productRevisionId,
        kind: "bom",
      },
      { name: "Nomenclature.csv", mimeType: "text/csv", sizeBytes: csv.length, bytes: csv },
    );
    const preview = await getAttachmentPreview(db, manager, uploaded.id);
    expect(preview.kind).toBe("bom");
    expect(preview.text).toContain("A-1");

    const imported = await importBomFromAttachment(db, manager, {
      projectId: fixture.projectId,
      attachmentId: uploaded.id,
    });
    expect(imported.created).toBe(2);
    const items = await listBomItems(db, manager, fixture.projectId, fixture.productRevisionId);
    expect(items[0]).toMatchObject({ itemCode: "A-1", quantity: 2, unit: "pc" });
    await expect(
      importBomFromAttachment(db, manager, {
        projectId: fixture.projectId,
        attachmentId: uploaded.id,
      }),
    ).rejects.toThrow("bom_duplicate_item");
    await expect(
      db
        .update(bomItems)
        .set({ quantity: 99 })
        .where(eq(bomItems.id, items[0]?.id ?? "")),
    ).rejects.toThrow();

    const duplicateCsv = Buffer.from(
      "item_code,description,quantity,unit\nB-1,Pièce,1,pc\nb-1,Doublon,2,pc\n",
    );
    const duplicateUpload = await uploadProjectAttachment(
      db,
      manager,
      {
        projectId: fixture.projectId,
        productRevisionId: fixture.productRevisionId,
        kind: "bom",
      },
      {
        name: "Doublons.csv",
        mimeType: "text/csv",
        sizeBytes: duplicateCsv.length,
        bytes: duplicateCsv,
      },
    );
    await expect(
      importBomFromAttachment(db, manager, {
        projectId: fixture.projectId,
        attachmentId: duplicateUpload.id,
      }),
    ).rejects.toThrow("bom_duplicate_item");
  });

  it("rejects attachments for revisions of another project and tenants", async () => {
    const fixture = await createFixture("attach-c");
    const manager = actor(fixture, fixture.managerId, "project_manager", fixture.siteId);
    const product = await createProduct(db, manager, {
      code: "PRD-ORPHAN",
      name: "Produit sans projet",
      description: undefined,
    });
    const orphan = await createProductRevision(db, manager, {
      productId: product.id,
      revision: "A",
      label: undefined,
      projectId: null,
      siteId: fixture.siteId,
    });
    await expect(
      uploadProjectAttachment(
        db,
        manager,
        {
          projectId: fixture.projectId,
          productRevisionId: orphan.id,
          kind: "drawing",
        },
        {
          name: "Plan.pdf",
          mimeType: "application/pdf",
          sizeBytes: pdfBytes.length,
          bytes: pdfBytes,
        },
      ),
    ).rejects.toThrow("product_revision_project_mismatch");

    const other = await createFixture("attach-d");
    const otherManager = actor(other, other.managerId, "project_manager", other.siteId);
    await expect(listProjectAttachments(db, otherManager, fixture.projectId)).rejects.toThrow(
      "invalid_project",
    );
  });
});
