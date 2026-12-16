import { randomUUID } from "node:crypto";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { hashPassword } from "@qualichain/auth";
import { ensureApqpDemoTemplate } from "@qualichain/db/apqp-template";
import type { Database } from "@qualichain/db/client";
import { DEFAULT_PPAP_DEMO_PROFILE } from "@qualichain/db/demo";
import { ensurePpapDemoCatalog } from "@qualichain/db/ppap-demo";
import {
  attachments,
  auditEvents,
  characteristicClasses,
  characteristics,
  controlPlanPhaseRules,
  controlPlanRevisions,
  controlPlans,
  fmeas,
  memberships,
  msaInstruments,
  msaRuleSets,
  msaStudies,
  msaStudyReviews,
  ppapClientProfiles,
  ppapElementRequirements,
  ppapLevelRules,
  ppapSubmissionItems,
  productRevisions,
  productRevisionWorkflowEvents,
  products,
  projectDeliverables,
  projectGateReviews,
  projectPhases,
  sites,
  spcCapabilityStudies,
  tenants,
  users,
} from "@qualichain/db/schema";
import { createTestDatabase } from "@qualichain/db/test-utils";
import { and, eq } from "drizzle-orm";
import JSZip from "jszip";
import { PDFDocument } from "pdf-lib";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createProjectFromTemplate, listApqpTemplates } from "./apqp-services";
import { removeAttachmentBytes, saveAttachmentBytes } from "./attachment-storage";
import { createPlanPhaseProfile } from "./control-plan-services";
import { attachIndustrialRevision } from "./industrial-reference";
import { readIndustrialSpreadsheet } from "./industrial-spreadsheet";
import {
  closeClient,
  decideClient,
  downloadClient,
  inviteClient,
  openClient,
  readClient,
  revokeClient,
} from "./ppap-external";

const mailer = vi.hoisted(() => vi.fn().mockResolvedValue("local"));
vi.mock("./governance-mail", () => ({ sendGovernanceMail: mailer }));

import { archiveSignedPpap, exportSignedPpap } from "./ppap-export";
import {
  assemblePpapSubmission,
  createPpapProfile,
  createPpapSubmission,
  getPpapSubmission,
  listPpapManualAttachments,
  listPpapSubmissions,
  setPpapManualAttachment,
  signPpapPsw,
} from "./ppap-services";
import { ensureReferenceCatalog } from "./reference-services";
import type { Actor } from "./services";

let db: Database;
let close: () => Promise<void>;
let passwordHash: string;

type Fixture = {
  tenantId: string;
  projectId: string;
  revisionId: string;
  draftRevisionId: string;
  profileId: string;
  pfmeaId: string;
  dfmeaId: string;
  msaStudyId: string;
  spcStudyId: string;
  controlPlanRevisionId: string;
  deliverableId: string;
  gateReviewId: string;
  attachmentId: string;
  admin: Actor;
  manager: Actor;
  quality: Actor;
  outsider: Actor;
  otherTenant: Actor;
};

function errorChain(error: unknown): string {
  const parts: string[] = [];
  let current: unknown = error;
  while (current) {
    const message = (current as { message?: string }).message;
    parts.push(message ?? String(current));
    current = (current as { cause?: unknown }).cause;
  }
  return parts.join(" | ");
}

function demoElements() {
  return DEFAULT_PPAP_DEMO_PROFILE.elements.map((element) => ({
    code: element.code,
    label: element.label,
    sequence: element.sequence,
    sourceKind: element.sourceKind,
    sourceSelector: "sourceSelector" in element ? element.sourceSelector : null,
  }));
}

async function fixture(slug: string): Promise<Fixture> {
  const tenantId = randomUUID(),
    siteId = randomUUID(),
    adminId = randomUUID(),
    managerId = randomUUID(),
    qualityId = randomUUID(),
    outsiderId = randomUUID(),
    qualityMembershipId = randomUUID();
  const otherTenantId = randomUUID(),
    otherUserId = randomUUID();
  await db.insert(tenants).values([
    { id: tenantId, slug, name: slug },
    { id: otherTenantId, slug: `${slug}-other`, name: `${slug}-other` },
  ]);
  await db.insert(sites).values({ id: siteId, tenantId, code: "PPAP", name: slug });
  await db.insert(users).values([
    { id: adminId, email: `${slug}.admin@test.local`, displayName: "Admin", passwordHash },
    { id: managerId, email: `${slug}.manager@test.local`, displayName: "Manager", passwordHash },
    { id: qualityId, email: `${slug}.quality@test.local`, displayName: "Quality", passwordHash },
    { id: outsiderId, email: `${slug}.outsider@test.local`, displayName: "Outsider", passwordHash },
    { id: otherUserId, email: `${slug}.other@test.local`, displayName: "Other", passwordHash },
  ]);
  await db.insert(memberships).values([
    { id: randomUUID(), tenantId, siteId: null, role: "admin_client", userId: adminId },
    { id: randomUUID(), tenantId, siteId, role: "project_manager", userId: managerId },
    { id: qualityMembershipId, tenantId, siteId, role: "quality_engineer", userId: qualityId },
    { id: randomUUID(), tenantId, siteId, role: "methods", userId: outsiderId },
    {
      id: randomUUID(),
      tenantId: otherTenantId,
      siteId: null,
      role: "quality_engineer",
      userId: otherUserId,
    },
  ]);
  const admin: Actor = { tenantId, siteId: null, role: "admin_client", userId: adminId };
  const manager: Actor = { tenantId, siteId, role: "project_manager", userId: managerId };
  const quality: Actor = { tenantId, siteId, role: "quality_engineer", userId: qualityId };
  const outsider: Actor = { tenantId, siteId, role: "methods", userId: outsiderId };
  const otherTenant: Actor = {
    tenantId: otherTenantId,
    siteId: null,
    role: "quality_engineer",
    userId: otherUserId,
  };

  await ensureReferenceCatalog(db, tenantId);
  await ensureApqpDemoTemplate(db, tenantId);
  const template = (await listApqpTemplates(db, manager))[0];
  if (!template) throw new Error("missing APQP template");
  const project = await createProjectFromTemplate(db, manager, {
    code: "PPAP-01",
    name: slug,
    siteId,
    templateId: template.id,
    teamMembershipIds: [qualityMembershipId],
  });

  const productId = randomUUID(),
    revisionId = randomUUID(),
    draftRevisionId = randomUUID(),
    characteristicId = randomUUID();
  await db.insert(products).values({ id: productId, tenantId, code: "PPAP-PRODUCT", name: slug });
  await db.insert(productRevisions).values([
    {
      id: revisionId,
      tenantId,
      siteId,
      productId,
      projectId: project.id,
      revision: "A",
      status: "draft",
    },
    {
      id: draftRevisionId,
      tenantId,
      siteId,
      productId,
      projectId: project.id,
      revision: "B",
      status: "draft",
    },
  ]);
  const [characteristicClass] = await db
    .select()
    .from(characteristicClasses)
    .where(eq(characteristicClasses.tenantId, tenantId))
    .limit(1);
  if (!characteristicClass) throw new Error("missing characteristic class");
  await db.insert(characteristics).values({
    id: characteristicId,
    tenantId,
    productRevisionId: revisionId,
    classId: characteristicClass.id,
    code: "PPAP-CC-01",
    name: "Caractéristique PPAP démo",
    unit: "mm",
  });
  // Approve revision A through the append-only workflow events required by the guard.
  await db.insert(productRevisionWorkflowEvents).values([
    {
      id: randomUUID(),
      tenantId,
      productRevisionId: revisionId,
      actorUserId: qualityId,
      actorRole: "quality_engineer",
      action: "submitted",
      fromStatus: "draft",
      toStatus: "in_review",
      comment: "Soumission démo",
    },
    {
      id: randomUUID(),
      tenantId,
      productRevisionId: revisionId,
      actorUserId: adminId,
      actorRole: "admin_client",
      action: "approved",
      fromStatus: "in_review",
      toStatus: "approved",
      comment: "Approbation démo",
      signatureIntent: "DÉMO — non normative",
    },
  ]);
  await db
    .update(productRevisions)
    .set({ status: "in_review" })
    .where(eq(productRevisions.id, revisionId));
  await db
    .update(productRevisions)
    .set({ status: "approved" })
    .where(eq(productRevisions.id, revisionId));

  const [deliverable] = await db
    .select()
    .from(projectDeliverables)
    .where(
      and(
        eq(projectDeliverables.tenantId, tenantId),
        eq(projectDeliverables.projectId, project.id),
        eq(projectDeliverables.code, "P1-D1"),
      ),
    )
    .limit(1);
  if (!deliverable) throw new Error("missing APQP deliverable");
  await db
    .update(projectDeliverables)
    .set({ status: "complete", updatedAt: new Date() })
    .where(eq(projectDeliverables.id, deliverable.id));

  const [firstPhase] = await db
    .select()
    .from(projectPhases)
    .where(and(eq(projectPhases.tenantId, tenantId), eq(projectPhases.projectId, project.id)))
    .orderBy(projectPhases.sequence)
    .limit(1);
  if (!firstPhase) throw new Error("missing APQP phase");
  const gateReviewId = randomUUID();
  await db.insert(projectGateReviews).values({
    id: gateReviewId,
    tenantId,
    projectId: project.id,
    phaseId: firstPhase.id,
    decision: "go",
    comment: "Revue de démonstration",
    checklistSnapshot: [],
    actorUserId: qualityId,
    actorRole: "quality_engineer",
    signatureIntent: "DÉMO — non normative",
    reviewedAt: new Date("2026-12-10T10:00:00.000Z"),
  });

  const dfmeaId = randomUUID(),
    pfmeaId = randomUUID();
  await db.insert(fmeas).values([
    {
      id: dfmeaId,
      tenantId,
      projectId: project.id,
      productRevisionId: revisionId,
      type: "dfmea",
      code: "DFMEA-PPAP",
      name: "DFMEA démo",
      version: 1,
      status: "approved",
      createdByUserId: qualityId,
    },
    {
      id: pfmeaId,
      tenantId,
      projectId: project.id,
      productRevisionId: revisionId,
      type: "pfmea",
      code: "PFMEA-PPAP",
      name: "PFMEA démo",
      version: 1,
      status: "approved",
      createdByUserId: qualityId,
    },
  ]);

  const phaseProfile = await createPlanPhaseProfile(db, admin, {
    name: "Phases PPAP démo",
    version: 1,
    phases: [
      { code: "prototype", exitCriteria: ["Critère démo 1"] },
      { code: "prelaunch", exitCriteria: ["Critère démo 2"] },
      { code: "production", exitCriteria: ["Critère démo 3"] },
      { code: "safe_launch", exitCriteria: ["Critère démo 4"] },
    ],
  });
  const [phaseRule] = await db
    .select()
    .from(controlPlanPhaseRules)
    .where(
      and(
        eq(controlPlanPhaseRules.tenantId, tenantId),
        eq(controlPlanPhaseRules.profileId, phaseProfile.id),
        eq(controlPlanPhaseRules.sequence, 1),
      ),
    )
    .limit(1);
  if (!phaseRule) throw new Error("missing plan phase rule");
  const planId = randomUUID(),
    controlPlanRevisionId = randomUUID();
  await db.insert(controlPlans).values({
    id: planId,
    tenantId,
    projectId: project.id,
    code: "PDS-PPAP",
    name: "Plan démo",
    createdByUserId: qualityId,
  });
  await db.insert(controlPlanRevisions).values({
    id: controlPlanRevisionId,
    tenantId,
    planId,
    sourceFmeaId: pfmeaId,
    phaseRuleId: phaseRule.id,
    version: 1,
    status: "draft",
    createdByUserId: qualityId,
  });

  const instrumentId = randomUUID(),
    ruleSetId = randomUUID(),
    msaStudyId = randomUUID(),
    spcStudyId = randomUUID();
  await db.insert(msaInstruments).values({
    id: instrumentId,
    tenantId,
    siteId,
    code: "MSA-PPAP",
    name: "Instrument démo",
    resolution: 0.01,
    unit: "mm",
    status: "active",
    createdByUserId: qualityId,
  });
  await db.insert(msaRuleSets).values({
    id: ruleSetId,
    tenantId,
    code: "MSA-RULE-PPAP",
    version: 1,
    provenance: "Politique synthétique réservée au scénario de recette",
    validated: true,
    ndcFactor: 1,
    maxPercentRr: 50,
    minKappa: 0.8,
    allowDerogation: false,
    createdByUserId: qualityId,
  });
  await db.insert(msaStudies).values({
    id: msaStudyId,
    tenantId,
    instrumentId,
    characteristicId,
    ruleSetId,
    kind: "anova",
    inputs: { demo: true },
    result: { demo: true },
    acceptable: true,
    createdByUserId: adminId,
  });
  await db.insert(msaStudyReviews).values({
    studyId: msaStudyId,
    tenantId,
    decision: "approved",
    reviewerId: qualityId,
    comment: "Revue fictive",
  });
  await db.insert(spcCapabilityStudies).values({
    id: spcStudyId,
    tenantId,
    characteristicId,
    instrumentId,
    ruleSetId: null,
    inputs: { demo: true },
    result: { demo: true },
    createdByUserId: qualityId,
  });

  const attachmentSelectors: string[] = [];
  for (const element of demoElements()) {
    if (element.sourceKind === "attachment" && element.sourceSelector) {
      attachmentSelectors.push(element.sourceSelector);
    }
  }
  let firstAttachmentId = "";
  await db.insert(attachments).values(
    attachmentSelectors.map((logicalName, index) => {
      const id = randomUUID();
      if (index === 0) firstAttachmentId = id;
      return {
        id,
        tenantId,
        projectId: project.id,
        productRevisionId: revisionId,
        kind: "other" as const,
        originalName: `${logicalName}.pdf`,
        logicalName,
        storageKey: `${slug}/${logicalName}`,
        mimeType: "application/pdf",
        sizeBytes: 1024,
        sha256: `demo-${index}`,
        version: 1,
        uploadedByUserId: qualityId,
      };
    }),
  );

  const elementCodes = demoElements().map((element) => element.code);
  const profile = await createPpapProfile(db, quality, {
    code: "DEMO-PPAP-18",
    name: "Profil PPAP démo",
    version: 1,
    elements: demoElements(),
    levels: [
      { level: 1, label: "Niveau 1 démo", requiredElementCodes: ["design_records", "psw"] },
      {
        level: 2,
        label: "Niveau 2 démo",
        requiredElementCodes: ["design_records", "pfmea", "psw"],
      },
      {
        level: 3,
        label: "Niveau 3 démo",
        requiredElementCodes: ["design_records", "pfmea", "msa_studies", "psw"],
      },
      {
        level: 4,
        label: "Niveau 4 démo",
        requiredElementCodes: ["design_records", "pfmea", "control_plan", "psw"],
      },
      { level: 5, label: "Niveau 5 démo", requiredElementCodes: elementCodes },
    ],
  });

  return {
    tenantId,
    projectId: project.id,
    revisionId,
    draftRevisionId,
    profileId: profile.profileId,
    pfmeaId,
    dfmeaId,
    msaStudyId,
    spcStudyId,
    controlPlanRevisionId,
    deliverableId: deliverable.id,
    gateReviewId,
    attachmentId: firstAttachmentId,
    admin,
    manager,
    quality,
    outsider,
    otherTenant,
  };
}

beforeAll(async () => {
  const test = await createTestDatabase();
  db = test.db;
  close = () => test.client.close();
  passwordHash = await hashPassword("Demo1234!");
}, 30_000);

afterAll(async () => {
  await close();
});

describe("incrément 15 — PPAP-01 à PPAP-03, CA-08 (backend)", () => {
  it("assemble les 18 éléments avec statut et provenance réelle sans copie", async () => {
    const f = await fixture("ppap-assembly");
    const { id } = await createPpapSubmission(db, f.quality, {
      projectId: f.projectId,
      productRevisionId: f.revisionId,
      profileId: f.profileId,
      level: 3,
      code: "PPAP-SUB-ASM",
    });
    const result = await getPpapSubmission(db, f.quality, id);
    expect(result.submission.status).toBe("ready");
    expect(result.profile.demo).toBe(true);
    expect(result.normative).toBe(false);
    expect(result.items).toHaveLength(18);
    expect(result.summary).toMatchObject({
      total: 18,
      required: 4,
      available: 15,
      draft: 3,
      missing: 0,
      rejected: 0,
      ready: true,
    });

    const byCode = new Map(result.items.map((item) => [item.requirementCode, item]));
    expect(byCode.get("design_records")).toMatchObject({
      status: "available",
      sourceKind: "product_revision",
      sourceEntityId: f.revisionId,
    });
    expect(byCode.get("pfmea")).toMatchObject({
      status: "available",
      sourceKind: "fmea_pfmea",
      sourceEntityId: f.pfmeaId,
    });
    expect(byCode.get("design_fmea")).toMatchObject({
      status: "available",
      sourceKind: "fmea_dfmea",
      sourceEntityId: f.dfmeaId,
    });
    expect(byCode.get("msa_studies")).toMatchObject({
      status: "available",
      sourceKind: "msa_study",
      sourceEntityId: f.msaStudyId,
    });
    expect(byCode.get("control_plan")).toMatchObject({
      status: "draft",
      sourceKind: "control_plan",
      sourceEntityId: f.controlPlanRevisionId,
    });
    expect(byCode.get("initial_process_studies")).toMatchObject({
      status: "draft",
      sourceKind: "spc_capability",
      sourceEntityId: f.spcStudyId,
    });
    expect(byCode.get("process_flow_diagram")).toMatchObject({
      status: "available",
      sourceKind: "apqp_deliverable",
      sourceEntityId: f.deliverableId,
    });
    expect(byCode.get("customer_engineering_approval")).toMatchObject({
      status: "available",
      sourceKind: "apqp_gate_review",
      sourceEntityId: f.gateReviewId,
    });
    expect(byCode.get("engineering_change_documents")).toMatchObject({
      status: "available",
      sourceKind: "attachment",
      sourceEntityId: f.attachmentId,
    });
    expect(byCode.get("psw")).toMatchObject({ status: "draft", sourceKind: "psw" });

    const designRecords = byCode.get("design_records");
    if (!designRecords) throw new Error("missing design records item");
    expect(Object.hasOwn(designRecords, "characteristicId")).toBe(false);
    expect(designRecords.sourceLabel).toContain("PPAP-PRODUCT");
    expect(designRecords.sourceEntityId).not.toBe(`${f.revisionId.toString()}-copy`);

    const [audit] = await db
      .select()
      .from(auditEvents)
      .where(
        and(
          eq(auditEvents.tenantId, f.tenantId),
          eq(auditEvents.action, "ppap.submission.created"),
          eq(auditEvents.entityId, id),
        ),
      )
      .limit(1);
    expect(audit?.metadata).toMatchObject({ elements: 18, demo: true });
    const submissions = await listPpapSubmissions(db, f.quality, f.projectId);
    expect(submissions.map((row) => row.id)).toEqual([id]);
  }, 30_000);

  it("applique le niveau configuré, bloque un PSW incomplet et fige la signature", async () => {
    const f = await fixture("ppap-sign");
    const blocked = await createPpapSubmission(db, f.quality, {
      projectId: f.projectId,
      productRevisionId: f.revisionId,
      profileId: f.profileId,
      level: 4,
      code: "PPAP-SUB-BLOCKED",
    });
    const blockedDetail = await getPpapSubmission(db, f.admin, blocked.id);
    expect(blockedDetail.submission.status).toBe("draft");
    await expect(exportSignedPpap(db, f.quality, blocked.id, "pdf", "fr")).rejects.toMatchObject({
      code: "ppap_export_requires_signature",
    });
    await expect(
      signPpapPsw(db, f.quality, {
        submissionId: blocked.id,
        statement: "DÉMO",
        signatureIntent: "DÉMO",
        confirmed: true,
      }),
    ).rejects.toThrow("ppap_required_items_incomplete");

    const [approvedStudy] = await db
      .select()
      .from(msaStudies)
      .where(eq(msaStudies.id, f.msaStudyId));
    if (!approvedStudy) throw new Error("Missing MSA fixture");
    const pendingId = randomUUID();
    await db
      .insert(msaStudies)
      .values({ ...approvedStudy, id: pendingId, createdAt: new Date(Date.now() + 1000) });
    const awaitingReview = await createPpapSubmission(db, f.quality, {
      projectId: f.projectId,
      productRevisionId: f.revisionId,
      profileId: f.profileId,
      level: 3,
      code: "PPAP-PENDING-MSA",
    });
    const pending = await getPpapSubmission(db, f.quality, awaitingReview.id);
    expect(pending.items.find((item) => item.sourceEntityId === pendingId)).toMatchObject({
      required: true,
      status: "draft",
    });
    await expect(
      signPpapPsw(db, f.quality, {
        submissionId: awaitingReview.id,
        statement: "DÉMO",
        signatureIntent: "DÉMO",
        confirmed: true,
      }),
    ).rejects.toMatchObject({ code: "ppap_required_items_incomplete" });

    const ready = await createPpapSubmission(db, f.quality, {
      projectId: f.projectId,
      productRevisionId: f.revisionId,
      profileId: f.profileId,
      level: 1,
      code: "PPAP-SUB-SIGNED",
    });
    const readyDetail = await getPpapSubmission(db, f.quality, ready.id);
    expect(readyDetail.submission.status).toBe("ready");
    const signed = await signPpapPsw(db, f.quality, {
      submissionId: ready.id,
      statement: "PSW applicatif de démonstration",
      signatureIntent: "DÉMO — non normative, sans valeur juridique",
      confirmed: true,
    });
    expect(signed.submission.status).toBe("psw_signed");
    expect(signed.psw).toMatchObject({
      submissionId: ready.id,
      productRevisionId: f.revisionId,
      level: 1,
      signedByUserId: f.quality.userId,
      signedByRole: "quality_engineer",
      demo: true,
    });
    expect(signed.normative).toBe(false);
    expect(signed.industrialAdmissibility).toBe("not_assessed");
    const pswItem = signed.items.find((item) => item.requirementCode === "psw");
    expect(pswItem).toMatchObject({ status: "available", sourceEntityId: signed.psw?.id });
    await expect(exportSignedPpap(db, f.otherTenant, ready.id, "xlsx", "en")).rejects.toMatchObject(
      {
        status: 404,
      },
    );
    const dossierPdf = await exportSignedPpap(db, f.quality, ready.id, "pdf", "fr");
    expect((await PDFDocument.load(dossierPdf)).getTitle()).toBe("QualiChain · Dossier PPAP signé");
    const dossierWorkbook = await exportSignedPpap(db, f.quality, ready.id, "xlsx", "en");
    const { rows } = await readIndustrialSpreadsheet("ppap.xlsx", dossierWorkbook);
    expect(
      rows.some(
        ({ values }) => values[1] === "Evidence identifier" && values[2] === signed.psw?.id,
      ),
    ).toBe(true);
    expect(
      rows.some(({ values }) => values[0] === "Application PSW" && values[2] === f.quality.userId),
    ).toBe(true);
    expect(
      await db
        .select({ id: auditEvents.id })
        .from(auditEvents)
        .where(
          and(eq(auditEvents.entityId, ready.id), eq(auditEvents.action, "ppap.dossier.exported")),
        ),
    ).toHaveLength(2);
    await expect(
      signPpapPsw(db, f.quality, {
        submissionId: ready.id,
        statement: "DÉMO",
        signatureIntent: "DÉMO",
        confirmed: true,
      }),
    ).rejects.toThrow("ppap_psw_already_signed");
    await expect(assemblePpapSubmission(db, f.quality, ready.id)).rejects.toThrow(
      "ppap_submission_signed_immutable",
    );
    let frozenError: unknown = null;
    try {
      await db
        .update(ppapSubmissionItems)
        .set({ note: "tentative" })
        .where(
          and(
            eq(ppapSubmissionItems.tenantId, f.tenantId),
            eq(ppapSubmissionItems.submissionId, ready.id),
          ),
        );
    } catch (error) {
      frozenError = error;
    }
    expect(errorChain(frozenError)).toContain("ppap_submission_signed_immutable");
    await expect(
      signPpapPsw(db, f.manager, {
        submissionId: blocked.id,
        statement: "DÉMO",
        signatureIntent: "DÉMO",
        confirmed: true,
      }),
    ).rejects.toThrow("forbidden");
  }, 30_000);

  it("borne la configuration et les dossiers au tenant, à la permission et à la révision approuvée", async () => {
    const f = await fixture("ppap-scope");
    await expect(
      createPpapProfile(db, f.outsider, {
        code: "FORBIDDEN",
        name: "Interdit",
        version: 1,
        elements: demoElements(),
        levels: [{ level: 1, label: "Niveau 1", requiredElementCodes: ["design_records"] }],
      }),
    ).rejects.toThrow("forbidden");

    await expect(
      createPpapSubmission(db, f.quality, {
        projectId: f.projectId,
        productRevisionId: f.draftRevisionId,
        profileId: f.profileId,
        level: 1,
        code: "PPAP-DRAFT-REV",
      }),
    ).rejects.toThrow("ppap_product_revision_approved_required");

    await expect(
      createPpapSubmission(db, f.quality, {
        projectId: f.projectId,
        productRevisionId: f.revisionId,
        profileId: f.profileId,
        level: 6,
        code: "PPAP-NO-LEVEL",
      }),
    ).rejects.toThrow("ppap_level_not_configured");

    const created = await createPpapSubmission(db, f.quality, {
      projectId: f.projectId,
      productRevisionId: f.revisionId,
      profileId: f.profileId,
      level: 2,
      code: "PPAP-SCOPE",
    });
    await expect(getPpapSubmission(db, f.otherTenant, created.id)).rejects.toThrow(
      "invalid_ppap_submission",
    );
    const detail = await getPpapSubmission(db, f.admin, created.id);
    expect(detail.revision).toMatchObject({
      id: f.revisionId,
      revision: "A",
      status: "approved",
      productCode: "PPAP-PRODUCT",
    });
    expect(detail.submission.demo).toBe(true);
    expect(detail.notice).toContain("non normatifs");
  }, 30_000);

  it("uses an explicitly attached approved revision and scope-specific sources", async () => {
    const f = await fixture("ppap-shared-revision");
    const template = (await listApqpTemplates(db, f.admin))[0];
    if (!template) throw new Error("Missing project template");
    const siteId = randomUUID();
    await db
      .insert(sites)
      .values({ id: siteId, tenantId: f.tenantId, code: "SECOND", name: "Second site" });
    const project = await createProjectFromTemplate(db, f.admin, {
      code: "DESTINATION",
      name: "Project reusing a revision",
      siteId,
      templateId: template.id,
      teamMembershipIds: [],
    });
    const admin = { ...f.admin, organizationPermissions: ["reference:reuse"] } satisfies Actor;
    const input = {
      projectId: project.id,
      productRevisionId: f.revisionId,
      profileId: f.profileId,
      level: 1,
      code: "PPAP-ATTACHED",
    };
    await expect(createPpapSubmission(db, admin, input)).rejects.toMatchObject({
      code: "invalid_ppap_product_revision",
    });
    await attachIndustrialRevision(db, admin, {
      siteId,
      projectId: project.id,
      revisionId: f.revisionId,
    });
    await expect(createPpapSubmission(db, f.admin, input)).rejects.toMatchObject({
      code: "invalid_ppap_product_revision",
    });
    await expect(createPpapSubmission(db, f.otherTenant, input)).rejects.toMatchObject({
      status: 404,
    });

    const created = await createPpapSubmission(db, admin, input);
    const detail = await getPpapSubmission(db, f.admin, created.id);
    expect(detail.revision).toMatchObject({ id: f.revisionId, revision: "A" });
    expect(detail.items.find((item) => item.sourceKind === "fmea_pfmea")?.status).toBe("missing");
    expect(detail.items.find((item) => item.sourceKind === "control_plan")?.status).toBe("missing");
    expect(detail.items.find((item) => item.sourceKind === "msa_study")?.status).toBe("missing");
    expect(detail.items.find((item) => item.sourceKind === "spc_capability")?.status).toBe(
      "missing",
    );
    expect(await listPpapSubmissions(db, f.admin, project.id)).toMatchObject([
      { id: created.id, productCode: "PPAP-PRODUCT", revision: "A" },
    ]);
    await assemblePpapSubmission(db, f.admin, created.id);
    await signPpapPsw(db, f.admin, {
      submissionId: created.id,
      statement: "Fictitious file reviewed",
      signatureIntent: "Record test decision",
      confirmed: true,
    });
    const signed = await getPpapSubmission(db, f.admin, created.id);
    expect(signed.submission.status).toBe("psw_signed");
    expect(signed.psw?.productRevisionId).toBe(f.revisionId);
  });

  it("installe le catalogue DÉMO de 18 éléments sans matrice normative, de façon idempotente", async () => {
    const tenantId = randomUUID(),
      userId = randomUUID();
    await db.insert(tenants).values({ id: tenantId, slug: "ppap-catalog", name: "ppap-catalog" });
    await db.insert(users).values({
      id: userId,
      email: "ppap.catalog@test.local",
      displayName: "Catalog",
      passwordHash,
    });

    const first = await ensurePpapDemoCatalog(db, tenantId, userId);
    expect(first.created).toBe(19);
    const second = await ensurePpapDemoCatalog(db, tenantId, userId);
    expect(second).toMatchObject({ profileId: first.profileId, created: 0 });

    const elements = await db
      .select()
      .from(ppapElementRequirements)
      .where(eq(ppapElementRequirements.profileId, first.profileId));
    expect(elements).toHaveLength(18);
    expect(elements.every((element) => element.demo)).toBe(true);
    const levels = await db
      .select()
      .from(ppapLevelRules)
      .where(eq(ppapLevelRules.profileId, first.profileId));
    expect(levels).toHaveLength(0);
    const [profile] = await db
      .select()
      .from(ppapClientProfiles)
      .where(eq(ppapClientProfiles.id, first.profileId));
    expect(profile?.provenance).toContain("non normatifs");
  }, 30_000);

  it("rend visibles les éléments manquants et refuse un PSW tant qu'ils manquent", async () => {
    const f = await fixture("ppap-missing");
    const profile = await createPpapProfile(db, f.quality, {
      code: "DEMO-MISSING-CHECK",
      name: "Profil avec élément manuel",
      version: 1,
      elements: [
        {
          code: "manual_evidence",
          label: "Preuve manuelle non reliée",
          sequence: 1,
          sourceKind: "manual",
        },
        { code: "psw", label: "PSW applicatif", sequence: 2, sourceKind: "psw" },
      ],
      levels: [
        {
          level: 1,
          label: "Niveau 1 démo",
          requiredElementCodes: ["manual_evidence", "psw"],
        },
      ],
    });
    const created = await createPpapSubmission(db, f.quality, {
      projectId: f.projectId,
      productRevisionId: f.revisionId,
      profileId: profile.profileId,
      level: 1,
      code: "PPAP-MISSING",
    });
    const detail = await getPpapSubmission(db, f.quality, created.id);
    expect(detail.submission.status).toBe("draft");
    expect(detail.summary).toMatchObject({ total: 2, required: 2, missing: 1, ready: false });
    const missingItem = detail.items.find((item) => item.requirementCode === "manual_evidence");
    expect(missingItem?.status).toBe("missing");
    expect(missingItem?.sourceEntityId).toBeNull();
    expect(missingItem?.note).toContain("Sélectionnez un justificatif");

    await expect(
      signPpapPsw(db, f.quality, {
        submissionId: created.id,
        statement: "DÉMO",
        signatureIntent: "DÉMO",
        confirmed: true,
      }),
    ).rejects.toThrow("ppap_required_items_incomplete");
    const afterAttempt = await getPpapSubmission(db, f.quality, created.id);
    expect(afterAttempt.psw).toBeNull();
    if (!missingItem) throw new Error("Missing manual evidence fixture");
    const [file] = await db.select().from(attachments).where(eq(attachments.id, f.attachmentId));
    if (!file) throw new Error("Missing attachment fixture");
    const foreignRevisionFile = randomUUID();
    await db.insert(attachments).values({
      ...file,
      id: foreignRevisionFile,
      productRevisionId: f.draftRevisionId,
      storageKey: "other-revision-file",
    });
    const input = {
      submissionId: created.id,
      itemId: missingItem.id,
      attachmentId: file.id,
      reason: "Vérification fictive",
    };
    expect(
      (await listPpapManualAttachments(db, f.quality, created.id)).map((row) => row.id),
    ).not.toContain(foreignRevisionFile);
    await expect(
      setPpapManualAttachment(db, f.quality, { ...input, attachmentId: foreignRevisionFile }),
    ).rejects.toMatchObject({ code: "ppap_invalid_manual_attachment" });
    await expect(setPpapManualAttachment(db, f.otherTenant, input)).rejects.toMatchObject({
      status: 404,
    });
    await setPpapManualAttachment(db, f.quality, input);
    await assemblePpapSubmission(db, f.quality, created.id);
    expect(
      (await getPpapSubmission(db, f.quality, created.id)).items.find(
        (item) => item.id === missingItem.id,
      ),
    ).toMatchObject({ status: "available", sourceEntityId: file.id, sourceVersion: "v1" });
    await setPpapManualAttachment(db, f.quality, { ...input, attachmentId: null });
    expect((await getPpapSubmission(db, f.quality, created.id)).submission.status).toBe("draft");
    const testDir = await mkdtemp(path.join(tmpdir(), "qualichain-ppap-"));
    vi.stubEnv("ATTACHMENT_STORAGE_DIR", testDir);
    const document = Buffer.from("Résultats fictifs de la révision A.");
    const attachedId = randomUUID();
    const stored = await saveAttachmentBytes(f.tenantId, attachedId, document);
    try {
      await db.insert(attachments).values({
        ...file,
        ...stored,
        id: attachedId,
        logicalName: "recette.txt",
        originalName: "recette.txt",
        mimeType: "text/plain",
        sizeBytes: document.length,
      });
      await setPpapManualAttachment(db, f.quality, { ...input, attachmentId: attachedId });
      await signPpapPsw(db, f.quality, {
        submissionId: created.id,
        statement: "DÉMO",
        signatureIntent: "DÉMO",
        confirmed: true,
      });
      await expect(archiveSignedPpap(db, f.otherTenant, created.id, "fr")).rejects.toMatchObject({
        status: 404,
      });
      const archive = await JSZip.loadAsync(
        await archiveSignedPpap(db, f.quality, created.id, "fr"),
      );
      const email = "external@example.test";
      const invite = {
        email,
        submissionId: created.id,
        reason: "Test share",
        days: 1,
        locale: "fr" as const,
      };
      await expect(inviteClient(db, f.otherTenant, invite)).rejects.toThrow();
      const grant = await inviteClient(db, f.quality, invite);
      const token = mailer.mock.calls.at(-1)?.[0].message;
      await expect(openClient(db, "unknown@example.test", token)).rejects.toThrow();
      const session = await openClient(db, email, token);
      await expect(openClient(db, email, token)).rejects.toThrow();
      expect((await downloadClient(db, session)).subarray(0, 2).toString()).toBe("PK");
      await decideClient(db, session, "changes_requested", "Proof incomplete");
      await expect(decideClient(db, session, "acknowledged", "duplicate")).rejects.toThrow();
      expect((await readClient(db, session)).decision).toBe("changes_requested");
      await revokeClient(db, f.quality, created.id, grant, "Closed");
      await expect(readClient(db, session)).rejects.toThrow();
      await expect(downloadClient(db, session)).rejects.toThrow();
      const trail = await db
        .select()
        .from(auditEvents)
        .where(and(eq(auditEvents.tenantId, f.tenantId), eq(auditEvents.entityId, grant)));
      expect(trail.map((record) => record.action).sort()).toEqual(
        ["changes_requested", "downloaded", "issued", "opened", "revoked"].map(
          (event) => `ppap.external.${event}`,
        ),
      );
      expect(trail.find((record) => record.action === "ppap.external.revoked")).toMatchObject({
        actorUserId: f.quality.userId,
        metadata: { submissionId: created.id, reason: "Closed" },
      });
      expect(JSON.stringify(trail)).not.toContain(token);
      expect(JSON.stringify(trail)).not.toContain(session);
      const other = await inviteClient(db, f.quality, invite);
      const session2 = await openClient(db, email, mailer.mock.calls.at(-1)?.[0].message);
      await closeClient(db, session2);
      await closeClient(db, session2);
      await expect(downloadClient(db, session2)).rejects.toThrow();
      await expect(decideClient(db, session2, "acknowledged", "Too late")).rejects.toThrow();
      expect(
        await db
          .select()
          .from(auditEvents)
          .where(
            and(eq(auditEvents.entityId, other), eq(auditEvents.action, "ppap.external.closed")),
          ),
      ).toHaveLength(1);
      const entry = `pieces/${attachedId}-recette.txt`;
      expect(await archive.file(entry)?.async("nodebuffer")).toEqual(document);
      expect(await archive.file("manifest.json")?.async("string")).toContain(stored.sha256);
      expect(await archive.file("manifest.json")?.async("string")).toContain("not_assessed");
      expect(archive.file("dossier.pdf")).not.toBeNull();
      expect(archive.file("dossier.xlsx")).not.toBeNull();
    } finally {
      await removeAttachmentBytes(f.tenantId, stored.storageKey);
      vi.unstubAllEnvs();
    }
    await expect(
      setPpapManualAttachment(db, f.quality, { ...input, attachmentId: null }),
    ).rejects.toMatchObject({ code: "ppap_submission_signed_immutable" });
  }, 30_000);
});
