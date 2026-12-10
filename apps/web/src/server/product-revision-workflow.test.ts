import { randomUUID } from "node:crypto";
import { hashPassword } from "@qualichain/auth";
import type { Database } from "@qualichain/db/client";
import {
  auditEvents,
  memberships,
  processSteps,
  productRevisions,
  productRevisionWorkflowEvents,
  sites,
  tenants,
  users,
} from "@qualichain/db/schema";
import { createTestDatabase } from "@qualichain/db/test-utils";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  approveProductRevision,
  getProductRevisionWorkflow,
  requestProductRevisionChanges,
  submitProductRevisionForReview,
  updateProductRevisionDraft,
  withdrawProductRevision,
} from "./product-revision-workflow";
import {
  createCharacteristic,
  createProcess,
  createProcessStep,
  createProduct,
  createProductRevision,
  createWorkElement,
  ensureReferenceCatalog,
  linkCharacteristicToStep,
  listCharacteristicClasses,
  listWorkElementCategories,
} from "./reference-services";
import type { Actor } from "./services";

let db: Database;
let executeSql: (query: string) => Promise<unknown>;
let close: () => Promise<void>;
let passwordHash: string;

type Fixture = {
  tenantId: string;
  siteId: string;
  authorId: string;
  qualityId: string;
  operatorId: string;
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
  const authorId = randomUUID();
  const qualityId = randomUUID();
  const operatorId = randomUUID();

  await db.insert(tenants).values({ id: tenantId, name: slug, slug });
  await db.insert(sites).values({ id: siteId, tenantId, code: "SITE", name: "Site de test" });
  await db.insert(users).values([
    { id: authorId, email: `${slug}.author@example.test`, displayName: "Auteur", passwordHash },
    { id: qualityId, email: `${slug}.quality@example.test`, displayName: "Qualité", passwordHash },
    {
      id: operatorId,
      email: `${slug}.operator@example.test`,
      displayName: "Opérateur",
      passwordHash,
    },
  ]);
  await db.insert(memberships).values([
    { id: randomUUID(), userId: authorId, tenantId, siteId: null, role: "methods" },
    { id: randomUUID(), userId: qualityId, tenantId, siteId: null, role: "quality_engineer" },
    { id: randomUUID(), userId: operatorId, tenantId, siteId, role: "operator" },
  ]);
  await ensureReferenceCatalog(db, tenantId);

  return { tenantId, siteId, authorId, qualityId, operatorId };
}

async function createRevision(fixture: Fixture, code = "PRODUCT", revisionCode = "A") {
  const author = actor(fixture, fixture.authorId, "methods");
  const product = await createProduct(db, author, { code, name: `${code} produit` });
  const revision = await createProductRevision(db, author, {
    productId: product.id,
    revision: revisionCode,
    siteId: fixture.siteId,
    label: `Révision ${revisionCode}`,
  });
  return { product, revision };
}

beforeAll(async () => {
  const testDb = await createTestDatabase();
  db = testDb.db;
  executeSql = (query) => testDb.client.exec(query);
  close = () => testDb.client.close();
  passwordHash = await hashPassword("Demo1234!");
});

afterAll(async () => {
  await close();
});

describe("product revision workflow", () => {
  it("allows reasoned draft edits, audits them, and locks edits during review", async () => {
    const fixture = await createFixture("workflow-draft-edit");
    const { revision } = await createRevision(fixture);
    const author = actor(fixture, fixture.authorId, "methods");
    const quality = actor(fixture, fixture.qualityId, "quality_engineer");

    await updateProductRevisionDraft(db, author, {
      productRevisionId: revision.id,
      label: "Libellé corrigé",
      comment: "Clarifier la description de révision.",
    });
    await expect(getProductRevisionWorkflow(db, author, revision.id)).resolves.toMatchObject({
      status: "draft",
      label: "Libellé corrigé",
      events: [{ action: "draft_updated", fromStatus: "draft", toStatus: "draft" }],
    });

    await submitProductRevisionForReview(db, author, {
      productRevisionId: revision.id,
      comment: "Soumettre après correction.",
    });
    await expect(
      updateProductRevisionDraft(db, author, {
        productRevisionId: revision.id,
        label: "Édition pendant la revue",
        comment: "Doit être refusée.",
      }),
    ).rejects.toMatchObject({ code: "product_revision_locked", status: 409 });

    await requestProductRevisionChanges(db, quality, {
      productRevisionId: revision.id,
      comment: "Compléter avant la suite.",
    });
    await updateProductRevisionDraft(db, author, {
      productRevisionId: revision.id,
      label: "Version corrigée",
      comment: "Corrections de revue appliquées.",
    });
    const audit = await db
      .select({ action: auditEvents.action })
      .from(auditEvents)
      .where(eq(auditEvents.entityId, revision.id));
    expect(audit.map((item) => item.action)).toContain("product_revision.draft_updated");
  });

  it("submits, requests changes, then approves with a separate quality reviewer", async () => {
    const fixture = await createFixture("workflow-transitions");
    const { revision } = await createRevision(fixture);
    const author = actor(fixture, fixture.authorId, "methods");
    const quality = actor(fixture, fixture.qualityId, "quality_engineer");

    await submitProductRevisionForReview(db, author, {
      productRevisionId: revision.id,
      comment: "Prête pour vérification.",
    });
    await expect(getProductRevisionWorkflow(db, author, revision.id)).resolves.toMatchObject({
      status: "in_review",
      events: [{ action: "submitted", fromStatus: "draft", toStatus: "in_review" }],
    });

    await requestProductRevisionChanges(db, quality, {
      productRevisionId: revision.id,
      comment: "Compléter la description avant validation.",
    });
    await expect(getProductRevisionWorkflow(db, author, revision.id)).resolves.toMatchObject({
      status: "draft",
      events: [
        { action: "submitted", toStatus: "in_review" },
        { action: "changes_requested", fromStatus: "in_review", toStatus: "draft" },
      ],
    });

    await submitProductRevisionForReview(db, author, {
      productRevisionId: revision.id,
      comment: "Corrections terminées.",
    });
    await approveProductRevision(db, quality, {
      productRevisionId: revision.id,
      comment: "Révision vérifiée.",
      confirmed: true,
    });

    const workflow = await getProductRevisionWorkflow(db, quality, revision.id);
    expect(workflow?.status).toBe("approved");
    expect(workflow?.events.at(-1)).toMatchObject({
      action: "approved",
      fromStatus: "in_review",
      toStatus: "approved",
      actorUserId: fixture.qualityId,
      signatureIntent: "approve_product_revision",
    });
    const audit = await db
      .select({ action: auditEvents.action, entityId: auditEvents.entityId })
      .from(auditEvents)
      .where(eq(auditEvents.entityId, revision.id));
    expect(audit.map((item) => item.action)).toEqual(
      expect.arrayContaining([
        "product_revision.submitted",
        "product_revision.changes_requested",
        "product_revision.approved",
      ]),
    );
  });

  it("denies self-approval, unauthorized review, and invalid transitions", async () => {
    const fixture = await createFixture("workflow-permissions");
    const { revision } = await createRevision(fixture);
    const authorAsQuality = actor(fixture, fixture.qualityId, "quality_engineer");
    const operator = actor(fixture, fixture.operatorId, "operator", fixture.siteId);

    await expect(
      submitProductRevisionForReview(db, operator, {
        productRevisionId: revision.id,
        comment: "Soumission non autorisée.",
      }),
    ).rejects.toMatchObject({ code: "forbidden", status: 403 });

    await submitProductRevisionForReview(db, authorAsQuality, {
      productRevisionId: revision.id,
      comment: "Soumission par qualité.",
    });
    await expect(
      requestProductRevisionChanges(db, operator, {
        productRevisionId: revision.id,
        comment: "Revue non autorisée.",
      }),
    ).rejects.toMatchObject({ code: "forbidden", status: 403 });
    await expect(
      approveProductRevision(db, authorAsQuality, {
        productRevisionId: revision.id,
        comment: "Auto-approbation refusée.",
        confirmed: true,
      }),
    ).rejects.toMatchObject({ code: "workflow_self_approval", status: 403 });
    await expect(
      requestProductRevisionChanges(db, authorAsQuality, {
        productRevisionId: revision.id,
        comment: "Auto-revue refusée.",
      }),
    ).rejects.toMatchObject({ code: "workflow_self_review", status: 403 });
    await expect(
      submitProductRevisionForReview(db, authorAsQuality, {
        productRevisionId: revision.id,
        comment: "Transition invalide.",
      }),
    ).rejects.toMatchObject({ code: "workflow_invalid_transition", status: 409 });
  });

  it("keeps approved revisions immutable and starts later revisions as drafts", async () => {
    const fixture = await createFixture("workflow-immutable");
    const { product, revision } = await createRevision(fixture);
    const author = actor(fixture, fixture.authorId, "methods");
    const quality = actor(fixture, fixture.qualityId, "quality_engineer");

    await expect(
      db
        .update(productRevisions)
        .set({ status: "approved" })
        .where(eq(productRevisions.id, revision.id)),
    ).rejects.toThrow();
    await submitProductRevisionForReview(db, author, {
      productRevisionId: revision.id,
      comment: "Soumission de A.",
    });
    await approveProductRevision(db, quality, {
      productRevisionId: revision.id,
      comment: "Approbation de A.",
      confirmed: true,
    });

    await expect(
      updateProductRevisionDraft(db, author, {
        productRevisionId: revision.id,
        label: "Altération API refusée",
        comment: "La révision est déjà approuvée.",
      }),
    ).rejects.toMatchObject({ code: "product_revision_locked", status: 409 });
    await expect(
      db
        .update(productRevisions)
        .set({ label: "Altération directe" })
        .where(eq(productRevisions.id, revision.id)),
    ).rejects.toThrow();
    await expect(
      createProcess(db, author, {
        productRevisionId: revision.id,
        code: "LOCKED",
        name: "Ajout refusé après approbation",
      }),
    ).rejects.toMatchObject({ code: "product_revision_locked", status: 409 });
    await expect(
      db.delete(productRevisions).where(eq(productRevisions.id, revision.id)),
    ).rejects.toThrow();
    const [approvalEvent] = await db
      .select()
      .from(productRevisionWorkflowEvents)
      .where(eq(productRevisionWorkflowEvents.productRevisionId, revision.id));
    if (!approvalEvent) {
      throw new Error("Approval event missing");
    }
    await expect(
      db
        .update(productRevisionWorkflowEvents)
        .set({ comment: "Altération" })
        .where(eq(productRevisionWorkflowEvents.id, approvalEvent.id)),
    ).rejects.toThrow();
    await expect(
      db
        .delete(productRevisionWorkflowEvents)
        .where(eq(productRevisionWorkflowEvents.id, approvalEvent.id)),
    ).rejects.toThrow();

    const next = await createProductRevision(db, author, {
      productId: product.id,
      revision: "B",
      siteId: fixture.siteId,
    });
    await expect(getProductRevisionWorkflow(db, author, next.id)).resolves.toMatchObject({
      status: "draft",
      events: [],
    });
    await expect(getProductRevisionWorkflow(db, author, revision.id)).resolves.toMatchObject({
      status: "approved",
    });
  });

  it("locks reference children after submission and exposes same-revision impact", async () => {
    const fixture = await createFixture("workflow-impact");
    const { revision } = await createRevision(fixture);
    const author = actor(fixture, fixture.authorId, "methods");
    const quality = actor(fixture, fixture.qualityId, "quality_engineer");
    const process = await createProcess(db, author, {
      productRevisionId: revision.id,
      code: "PROC-1",
      name: "Processus de révision",
    });
    const step = await createProcessStep(db, author, {
      processId: process.id,
      sequence: 10,
      code: "STEP-1",
      name: "Étape de révision",
    });
    const category = (await listWorkElementCategories(db, author)).find(
      (item) => item.code === "MACHINE",
    );
    const characteristicClass = (await listCharacteristicClasses(db, author)).find(
      (item) => item.code === "CC",
    );
    if (!category || !characteristicClass) {
      throw new Error("Reference catalogue missing");
    }
    await createWorkElement(db, author, {
      processStepId: step.id,
      categoryId: category.id,
      name: "Machine de test",
    });
    const characteristic = await createCharacteristic(db, author, {
      productRevisionId: revision.id,
      classId: characteristicClass.id,
      code: "CHAR-1",
      name: "Caractéristique de test",
    });
    await linkCharacteristicToStep(db, author, {
      characteristicId: characteristic.id,
      processStepId: step.id,
    });

    await submitProductRevisionForReview(db, author, {
      productRevisionId: revision.id,
      comment: "Figer les dépendances avant revue.",
    });
    await expect(
      createProcessStep(db, author, {
        processId: process.id,
        sequence: 20,
        code: "STEP-2",
        name: "Étape après soumission",
      }),
    ).rejects.toMatchObject({ code: "product_revision_locked", status: 409 });
    await expect(
      db.insert(processSteps).values({
        id: randomUUID(),
        tenantId: fixture.tenantId,
        processId: process.id,
        sequence: 20,
        code: "DIRECT-STEP",
        name: "Insertion directe après soumission",
      }),
    ).rejects.toThrow();

    const workflow = await getProductRevisionWorkflow(db, quality, revision.id);
    expect(workflow?.impact).toMatchObject({
      processes: [{ id: process.id }],
      processSteps: [{ id: step.id }],
      workElements: [{ name: "Machine de test" }],
      characteristics: [{ id: characteristic.id, code: "CHAR-1" }],
      characteristicLinks: 1,
    });
  });

  it("withdraws a draft with an audited reason without deleting it", async () => {
    const fixture = await createFixture("workflow-withdrawal");
    const { revision } = await createRevision(fixture);
    const author = actor(fixture, fixture.authorId, "methods");

    await withdrawProductRevision(db, author, {
      productRevisionId: revision.id,
      comment: "Le dossier est annulé à la demande du projet.",
    });

    await expect(getProductRevisionWorkflow(db, author, revision.id)).resolves.toMatchObject({
      status: "withdrawn",
      events: [{ action: "withdrawn", fromStatus: "draft", toStatus: "withdrawn" }],
    });
    await expect(
      db.delete(productRevisions).where(eq(productRevisions.id, revision.id)),
    ).rejects.toThrow();
  });

  it("rolls back status and workflow event when the audit insert fails", async () => {
    const fixture = await createFixture("workflow-atomic");
    const { revision } = await createRevision(fixture);
    const author = actor(fixture, fixture.authorId, "methods");
    const quality = actor(fixture, fixture.qualityId, "quality_engineer");
    await submitProductRevisionForReview(db, author, {
      productRevisionId: revision.id,
      comment: "Soumission de test transactionnel.",
    });

    await executeSql(`
      CREATE OR REPLACE FUNCTION test_fail_revision_approval_audit() RETURNS trigger AS $$
      BEGIN
        IF NEW.action = 'product_revision.approved' THEN
          RAISE EXCEPTION 'forced approval audit failure';
        END IF;
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql;
      CREATE TRIGGER test_fail_revision_approval_audit_trigger
      BEFORE INSERT ON audit_events FOR EACH ROW
      EXECUTE FUNCTION test_fail_revision_approval_audit();
    `);

    try {
      await expect(
        approveProductRevision(db, quality, {
          productRevisionId: revision.id,
          comment: "Doit échouer et revenir en revue.",
          confirmed: true,
        }),
      ).rejects.toThrow();
      await expect(getProductRevisionWorkflow(db, quality, revision.id)).resolves.toMatchObject({
        status: "in_review",
        events: [{ action: "submitted" }],
      });
      const approvals = await db
        .select()
        .from(productRevisionWorkflowEvents)
        .where(eq(productRevisionWorkflowEvents.productRevisionId, revision.id));
      expect(approvals.map((event) => event.action)).not.toContain("approved");
    } finally {
      await executeSql(
        "DROP TRIGGER test_fail_revision_approval_audit_trigger ON audit_events; DROP FUNCTION test_fail_revision_approval_audit();",
      );
    }
  });

  it("does not reveal or mutate a revision outside the tenant or site", async () => {
    const tenantA = await createFixture("workflow-scope-a");
    const tenantB = await createFixture("workflow-scope-b");
    const { revision } = await createRevision(tenantA, "SCOPED");
    const tenantBActor = actor(tenantB, tenantB.authorId, "methods");

    await expect(getProductRevisionWorkflow(db, tenantBActor, revision.id)).resolves.toBeNull();
    await expect(
      submitProductRevisionForReview(db, tenantBActor, {
        productRevisionId: revision.id,
        comment: "Tentative inter-tenant.",
      }),
    ).rejects.toMatchObject({ code: "invalid_product_revision", status: 404 });

    const otherSiteActor = actor(tenantA, tenantA.authorId, "methods", randomUUID());
    await expect(getProductRevisionWorkflow(db, otherSiteActor, revision.id)).resolves.toBeNull();
    await expect(
      submitProductRevisionForReview(db, otherSiteActor, {
        productRevisionId: revision.id,
        comment: "Tentative hors site.",
      }),
    ).rejects.toMatchObject({ code: "invalid_product_revision", status: 404 });
  });
});
