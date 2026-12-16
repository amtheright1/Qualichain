import { randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  characteristicClasses,
  industrialDocumentLinks,
  productRevisions,
  products,
  tenants,
  users,
} from "@qualichain/db/schema";
import { createTestDatabase } from "@qualichain/db/test-utils";
import { degrees, PDFDocument } from "pdf-lib";
import { expect, it } from "vitest";
import {
  decideIndustrialDocument,
  getIndustrialDocument,
  linkIndustrialDocument,
  readIndustrialDocument,
  saveIndustrialDocumentMarker,
  storeIndustrialDocument,
} from "./industrial-documents";
import { createCharacteristic } from "./reference-services";
import type { Actor } from "./services";

it("keeps original document evidence and PDF markers isolated, versioned and protected after approval", async () => {
  const folder = await mkdtemp(path.join(tmpdir(), "qc-document-test-"));
  const previous = process.env.ATTACHMENT_STORAGE_DIR;
  process.env.ATTACHMENT_STORAGE_DIR = folder;
  const { db, client } = await createTestDatabase();
  try {
    const tenantId = randomUUID(),
      foreignTenant = randomUUID(),
      userId = randomUUID(),
      qualityId = randomUUID(),
      siteId = null,
      productId = randomUUID(),
      revisionId = randomUUID(),
      classId = randomUUID();
    const author: Actor = {
      tenantId,
      userId,
      siteId,
      role: "admin_client",
      organizationPermissions: ["reference:define"],
    };
    const quality: Actor = { tenantId, userId: qualityId, siteId, role: "quality_engineer" };
    const foreign: Actor = { ...author, tenantId: foreignTenant };
    await db.insert(tenants).values([
      { id: tenantId, slug: "mega", name: "MEGA INDUSTRIES" },
      { id: foreignTenant, slug: "other", name: "Autre" },
    ]);
    await db.insert(users).values([
      {
        id: userId,
        email: "author@example.test",
        displayName: "Auteur",
        passwordHash: "fixture-only",
      },
      {
        id: qualityId,
        email: "quality@example.test",
        displayName: "Qualité",
        passwordHash: "fixture-only",
      },
    ]);
    await db.insert(products).values({ id: productId, tenantId, code: "CAB", name: "Faisceau" });
    await db
      .insert(productRevisions)
      .values({ id: revisionId, tenantId, productId, revision: "A" });
    await db
      .insert(characteristicClasses)
      .values({ id: classId, tenantId, code: "CC", label: "Critique" });
    const spec = await createCharacteristic(db, author, {
      productRevisionId: revisionId,
      classId,
      code: "CAR-01",
      name: "Hauteur",
      nominalValue: 1.8,
    });
    const pdf = await PDFDocument.create();
    pdf.addPage();
    const rotated = pdf.addPage([550, 720]);
    rotated.setCropBox(10, 20, 500, 650);
    rotated.setRotation(degrees(90));
    const bytes = Buffer.from(await pdf.save());
    const file = { name: "plan.pdf", mimeType: "application/pdf", bytes };
    const input = { code: "PLAN-01", title: "Plan produit", category: "drawing", reason: "Dépôt" };
    await expect(
      storeIndustrialDocument(db, author, input, { ...file, bytes: Buffer.from("bad") }),
    ).rejects.toMatchObject({ code: "attachment_content_mismatch" });
    const doc = await storeIndustrialDocument(db, author, input, file);
    const version = (await getIndustrialDocument(db, author, doc))?.versions[0];
    if (!version) throw new Error("Missing revision");
    await linkIndustrialDocument(db, author, {
      versionId: version.id,
      targetId: productId,
      type: "product",
    });
    await expect(
      db.insert(industrialDocumentLinks).values({
        id: randomUUID(),
        tenantId: foreignTenant,
        versionId: version.id,
        productId,
        createdBy: userId,
      }),
    ).rejects.toThrow();
    await expect(readIndustrialDocument(db, foreign, version.id, false)).rejects.toMatchObject({
      code: "industrial_catalogue_reference",
    });
    const marker = {
      versionId: version.id,
      specificationId: spec.id,
      page: 1,
      number: 1,
      x: 45,
      y: 60,
    };
    await saveIndustrialDocumentMarker(db, author, marker);
    const annotated = await readIndustrialDocument(db, author, version.id, true);
    expect(annotated.inline).toBe(true);
    const background = await readIndustrialDocument(db, author, version.id, true, undefined, true);
    const backgroundPdf = await PDFDocument.load(background.bytes);
    expect(backgroundPdf.getPageCount()).toBe(2);
    expect(backgroundPdf.getPage(1).getCropBox()).toEqual({
      x: 10,
      y: 20,
      width: 500,
      height: 650,
    });
    expect(backgroundPdf.getPage(1).getRotation().angle).toBe(90);
    expect(annotated.bytes).not.toEqual(background.bytes);
    await expect(
      readIndustrialDocument(db, quality, version.id, true, undefined, true),
    ).rejects.toMatchObject({ code: "forbidden" });
    expect((await readIndustrialDocument(db, author, version.id, false)).bytes).toEqual(bytes);
    await decideIndustrialDocument(db, author, {
      versionId: version.id,
      decision: "submit",
      reason: "Revue",
    });
    await expect(
      decideIndustrialDocument(
        db,
        { ...quality, userId },
        { versionId: version.id, decision: "approve", reason: "Auto-approbation" },
      ),
    ).rejects.toMatchObject({ code: "industrial_document_decision" });
    await decideIndustrialDocument(db, quality, {
      versionId: version.id,
      decision: "approve",
      reason: "Conforme",
    });
    await expect(
      saveIndustrialDocumentMarker(db, author, { ...marker, number: 2 }),
    ).rejects.toMatchObject({ code: "industrial_document_immutable" });
    await expect(
      readIndustrialDocument(db, author, version.id, true, undefined, true),
    ).rejects.toMatchObject({ code: "industrial_document_immutable" });
    await storeIndustrialDocument(
      db,
      author,
      { documentId: doc, expectedVersion: 1, reason: "Plan suivant" },
      file,
    );
    expect(
      (await getIndustrialDocument(db, author, doc))?.versions.map((row) => [
        row.version,
        row.status,
      ]),
    ).toEqual([
      [2, "draft"],
      [1, "approved"],
    ]);
    await writeFile(path.join(folder, version.storageKey), Buffer.from("tampered fixture"));
    await expect(readIndustrialDocument(db, author, version.id, false)).rejects.toMatchObject({
      code: "industrial_document_integrity",
    });
  } finally {
    await client.close();
    if (previous === undefined) delete process.env.ATTACHMENT_STORAGE_DIR;
    else process.env.ATTACHMENT_STORAGE_DIR = previous;
    await rm(folder, { recursive: true, force: true });
  }
});
