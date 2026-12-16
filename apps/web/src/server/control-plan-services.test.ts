import { randomUUID } from "node:crypto";
import { hashPassword } from "@qualichain/auth";
import { ensureApqpDemoTemplate } from "@qualichain/db/apqp-template";
import type { Database } from "@qualichain/db/client";
import {
  auditEvents,
  characteristicClasses,
  characteristics,
  controlPlanLines,
  controlPlanTransitions,
  industrialLocations,
  memberships,
  productRevisions,
  products,
  sites,
  tenants,
  users,
} from "@qualichain/db/schema";
import { createTestDatabase } from "@qualichain/db/test-utils";
import { and, eq } from "drizzle-orm";
import { PDFDocument } from "pdf-lib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createProjectFromTemplate, listApqpTemplates } from "./apqp-services";
import { exportControlPlan } from "./control-plan-export";
import {
  advanceControlPlanPhase,
  analyzeControlPlanImpact,
  createControlPlanFromPfmea,
  createPlanPhaseProfile,
  getControlPlanRevision,
  getMobilePlanContract,
  listControlPlanIssues,
  listPfmeaControls,
  listPlanExitCriteria,
  planReviewState,
  prepareDraftControlPlanPackage,
  proposeControlPlanUpdate,
  publishControlPlanRevision,
  recordPlanExitCriterion,
  reviewPlan,
  updateControlPlanLine,
  verifyControlPlanLine,
} from "./control-plan-services";
import {
  addFmeaCause,
  addFmeaFailureChain,
  addFmeaFailureMode,
  addFmeaFunction,
  addFmeaStructureNode,
  createFmea,
  createFmeaRatingProfile,
  getFmeaRouting,
  listFmeaStructure,
  setPfmeaControl,
} from "./fmea-services";
import { createFmeaProposal, reviewFmeaProposal, transitionFmea } from "./fmea-workflow";
import {
  createIndustrialRouting,
  getIndustrialRouting,
  saveIndustrialRoutingOperation,
  sealIndustrialRouting,
} from "./industrial-routing";
import { readIndustrialSpreadsheet } from "./industrial-spreadsheet";
import { addCalibration, createInstrument, createMsaRuleSet, recordMsaStudy } from "./msa-services";
import { reviewMsaStudy } from "./msa-study-services";
import { ensureReferenceCatalog } from "./reference-services";
import type { Actor } from "./services";
import { ingestMeasurement, recordCapabilityStudy } from "./spc-services";

let db: Database, close: () => Promise<void>, passwordHash: string;
type Fixture = {
  admin: Actor;
  manager: Actor;
  quality: Actor;
  reviewer: Actor;
  outsider: Actor;
  projectId: string;
  fmeaId: string;
  chainId: string;
  characteristicId: string;
  tenantId: string;
  routingOperationId: string;
};
async function fixture(slug: string): Promise<Fixture> {
  const tenantId = randomUUID(),
    siteId = randomUUID(),
    adminId = randomUUID(),
    managerId = randomUUID(),
    qualityId = randomUUID(),
    reviewerId = randomUUID(),
    otherMembership = randomUUID(),
    outsiderId = randomUUID(),
    qualityMembershipId = randomUUID();
  await db.insert(tenants).values({ id: tenantId, slug, name: slug });
  await db.insert(sites).values({ id: siteId, tenantId, code: "PDS", name: slug });
  await db.insert(users).values([
    { id: adminId, email: `${slug}.admin@test.local`, displayName: "Admin", passwordHash },
    { id: managerId, email: `${slug}.manager@test.local`, displayName: "Manager", passwordHash },
    { id: reviewerId, email: `${slug}.reviewer@test.local`, displayName: "Reviewer", passwordHash },
    { id: qualityId, email: `${slug}.quality@test.local`, displayName: "Quality", passwordHash },
    { id: outsiderId, email: `${slug}.outsider@test.local`, displayName: "Outsider", passwordHash },
  ]);
  await db.insert(memberships).values([
    { id: randomUUID(), tenantId, siteId: null, role: "admin_client", userId: adminId },
    { id: randomUUID(), tenantId, siteId, role: "project_manager", userId: managerId },
    { id: otherMembership, tenantId, siteId, role: "quality_engineer", userId: reviewerId },
    { id: qualityMembershipId, tenantId, siteId, role: "quality_engineer", userId: qualityId },
    { id: randomUUID(), tenantId, siteId, role: "methods", userId: outsiderId },
  ]);
  const admin: Actor = { tenantId, siteId: null, role: "admin_client", userId: adminId },
    manager: Actor = { tenantId, siteId, role: "project_manager", userId: managerId },
    quality: Actor = { tenantId, siteId, role: "quality_engineer", userId: qualityId },
    outsider: Actor = { tenantId, siteId, role: "methods", userId: outsiderId };
  await ensureReferenceCatalog(db, tenantId);
  await ensureApqpDemoTemplate(db, tenantId);
  const template = (await listApqpTemplates(db, manager))[0];
  if (!template) throw new Error("missing APQP template");
  const project = await createProjectFromTemplate(db, manager, {
    code: "PDS-01",
    name: slug,
    siteId,
    templateId: template.id,
    teamMembershipIds: [qualityMembershipId, otherMembership],
  });
  const productId = randomUUID(),
    revisionId = randomUUID(),
    characteristicId = randomUUID();
  await db.insert(products).values({ id: productId, tenantId, code: "PRODUCT", name: slug });
  await db.insert(productRevisions).values({
    id: revisionId,
    tenantId,
    siteId,
    productId,
    projectId: project.id,
    revision: "A",
    status: "draft",
  });
  const [characteristicClass] = await db
    .select()
    .from(characteristicClasses)
    .where(eq(characteristicClasses.tenantId, tenantId))
    .limit(1);
  if (!characteristicClass) throw new Error("missing class");
  await db.insert(characteristics).values({
    id: characteristicId,
    tenantId,
    productRevisionId: revisionId,
    classId: characteristicClass.id,
    code: "CC-01",
    name: "Stable characteristic",
    lowerLimit: 9,
    upperLimit: 11,
  });
  const referenceAdmin = {
    ...admin,
    organizationPermissions: ["reference:define"],
  } satisfies Actor;
  const routingVersionId = await createIndustrialRouting(db, referenceAdmin, {
    productId,
    productRevisionId: revisionId,
    siteId,
    code: "ROUTE",
    name: "Test route",
    reason: "Fixture",
  });
  await saveIndustrialRoutingOperation(db, referenceAdmin, {
    routingVersionId,
    expectedLock: 0,
    sequence: 10,
    code: "OP-10",
    name: "Inspect",
  });
  await sealIndustrialRouting(db, referenceAdmin, { routingVersionId, expectedLock: 1 });
  const operation = (await getIndustrialRouting(db, referenceAdmin, routingVersionId))
    ?.operations[0];
  if (!operation) throw new Error("Missing sealed operation");
  const profile = await createFmeaRatingProfile(db, admin, {
    code: "PDS-RATING",
    name: "Client supplied empty scale",
    version: 1,
    scaleMin: 1,
    scaleMax: 10,
    scales: [],
    apRules: [],
  });
  const document = await createFmea(db, manager, {
    code: "PFMEA-PDS",
    name: "Source PFMEA",
    projectId: project.id,
    productRevisionId: revisionId,
    routingVersionId,
    type: "pfmea",
    description: null,
    ratingProfileId: profile.id,
  });
  const [node] = await listFmeaStructure(db, manager, document.id);
  if (!node) throw new Error("Missing generated routing node");
  expect(node.routingOperationId).toBe(operation.id);
  expect((await getFmeaRouting(db, manager, document.id))?.operations[0]?.id).toBe(operation.id);
  const workItem = await addFmeaStructureNode(db, manager, {
    fmeaId: document.id,
    name: "Work item",
    parentId: node.id,
  });
  const fn = await addFmeaFunction(db, manager, {
    fmeaId: document.id,
    structureNodeId: workItem.id,
    functionText: "Function",
  });
  const chain = await addFmeaFailureChain(db, manager, {
    fmeaId: document.id,
    functionId: fn.id,
    effect: "Effect",
    severity: 3,
  });
  const mode = await addFmeaFailureMode(db, manager, {
    fmeaId: document.id,
    chainId: chain.id,
    text: "Mode",
  });
  const cause = await addFmeaCause(db, manager, {
    fmeaId: document.id,
    modeId: mode.id,
    text: "Cause",
    characteristicId,
    occurrence: 2,
    detection: 4,
  });
  await setPfmeaControl(db, manager, {
    fmeaId: document.id,
    sourceKind: "mode",
    sourceId: mode.id,
    controlKind: "prevention",
    text: "Mode preventive control",
  });
  await setPfmeaControl(db, manager, {
    fmeaId: document.id,
    sourceKind: "cause",
    sourceId: cause.id,
    controlKind: "detection",
    text: "Cause detection control",
  });
  return {
    routingOperationId: operation.id,
    admin,
    manager,
    quality,
    reviewer: { ...quality, userId: reviewerId },
    outsider,
    projectId: project.id,
    fmeaId: document.id,
    chainId: chain.id,
    characteristicId,
    tenantId,
  };
}
function phases() {
  return [
    { code: "prelaunch" as const, exitCriteria: ["Human check: prototype evidence"] },
    { code: "prototype" as const, exitCriteria: ["Human check: process evidence"] },
    { code: "safe_launch" as const, exitCriteria: ["Human check: launch evidence"] },
    { code: "production" as const, exitCriteria: ["Human check: production evidence"] },
  ];
}
async function approve(f: Fixture) {
  await transitionFmea(db, f.manager, {
    fmeaId: f.fmeaId,
    action: "submitted",
    comment: "Submit for quality review",
  });
  await transitionFmea(db, f.quality, {
    fmeaId: f.fmeaId,
    action: "approved",
    comment: "Reviewed",
    confirmed: true,
  });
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

describe("incrément 8 — PDS-01 à PDS-05, TRA-02/03 (backend)", () => {
  it("génère uniquement depuis une PFMEA approuvée ; conserve provenance et caractéristique sans copie", async () => {
    const f = await fixture("pds-source");
    const profile = await createPlanPhaseProfile(db, f.admin, {
      name: "Client phases",
      version: 1,
      phases: phases(),
    });
    await expect(
      createControlPlanFromPfmea(db, f.manager, {
        fmeaId: f.fmeaId,
        profileId: profile.id,
        code: "CP-01",
        name: "Control plan",
      }),
    ).rejects.toThrow("control_plan_approved_pfmea_required");
    await approve(f);
    const controls = await listPfmeaControls(db, f.quality, f.fmeaId);
    expect(controls).toHaveLength(2);
    const plan = await createControlPlanFromPfmea(db, f.manager, {
      fmeaId: f.fmeaId,
      profileId: profile.id,
      code: "CP-01",
      name: "Control plan",
    });
    const result = await getControlPlanRevision(db, f.quality, plan.revisionId);
    expect(result.phase?.phaseCode).toBe("prelaunch");
    expect(result.lines).toHaveLength(2);
    const firstLine = result.lines[0];
    const causeControl = controls.find((control) => control.sourceKind === "cause");
    if (!firstLine || !causeControl) throw new Error("missing generated controls");
    expect(result.lines.find((line) => line.sourceKind === "cause")).toMatchObject({
      characteristicId: f.characteristicId,
      routingOperationId: f.routingOperationId,
      sourceControlText: "Cause detection control",
    });
    expect(result.lines.find((line) => line.sourceKind === "mode")?.routingOperationId).toBe(
      f.routingOperationId,
    );
    await expect(
      setPfmeaControl(db, f.manager, {
        fmeaId: f.fmeaId,
        sourceKind: "cause",
        sourceId: causeControl.sourceEntityId,
        controlKind: "detection",
        text: "Unapproved change",
      }),
    ).rejects.toThrow("fmea_immutable");
    const issues = await listControlPlanIssues(db, f.quality, plan.revisionId);
    expect(issues.filter((issue) => issue.code === "missing_required_field")).toHaveLength(10);
    expect(issues.some((issue) => issue.code === "missing_pfmea_control")).toBe(false);
    await expect(
      updateControlPlanLine(db, f.outsider, {
        revisionId: plan.revisionId,
        lineId: firstLine.id,
        measurementMethod: "X",
        measurementMeans: "Y",
        sample: "1",
        frequency: "Daily",
        reactionPlan: "Stop",
      }),
    ).rejects.toThrow("project_access_denied");
    await expect(
      updateControlPlanLine(db, f.manager, {
        revisionId: plan.revisionId,
        lineId: firstLine.id,
        measurementMethod: "Method",
        measurementMeans: " ",
        sample: "1",
        frequency: "Daily",
        reactionPlan: "Stop",
      }),
    ).rejects.toThrow("control_plan_means_required");
    for (const line of result.lines)
      await updateControlPlanLine(db, f.manager, {
        revisionId: plan.revisionId,
        lineId: line.id,
        measurementMethod: "Visual",
        measurementMeans: "Gauge",
        sample: "Customer-defined sample",
        frequency: "Customer-defined frequency",
        reactionPlan: "Stop and notify",
      });
    const remaining = await listControlPlanIssues(db, f.quality, plan.revisionId);
    expect(remaining.some((issue) => issue.code === "missing_required_field")).toBe(false);
    expect(remaining.some((issue) => issue.code === "instrument_msa_unverified")).toBe(true);
    const line = result.lines.find((row) => row.characteristicId === f.characteristicId);
    const siteId = f.quality.siteId;
    if (!line || !siteId) throw new Error("Missing measurement fixture");
    const otherSite = randomUUID();
    await db
      .insert(sites)
      .values({ id: otherSite, tenantId: f.tenantId, code: "OTHER", name: "Other" });
    const station = randomUUID();
    const foreignStation = randomUUID();
    await db.insert(industrialLocations).values([
      {
        id: station,
        siteId,
        tenantId: f.tenantId,
        kind: "station",
        code: "CHECK",
        name: "Test station",
      },
      {
        id: foreignStation,
        siteId: otherSite,
        tenantId: f.tenantId,
        kind: "station",
        code: "CHECK",
        name: "Other site",
      },
    ]);
    const instrument = await createInstrument(db, f.admin, {
      code: "GAUGE",
      name: "Test gauge",
      siteId,
      resolution: 0.01,
      unit: "mm",
    });
    const input = {
      revisionId: plan.revisionId,
      lineId: line.id,
      instrumentId: instrument.id,
      workstationId: station,
    };
    await expect(verifyControlPlanLine(db, f.outsider, input)).rejects.toMatchObject({
      status: 403,
    });
    await expect(
      verifyControlPlanLine(db, f.admin, { ...input, workstationId: foreignStation }),
    ).rejects.toMatchObject({ code: "control_plan_workstation_invalid" });
    await expect(verifyControlPlanLine(db, f.admin, input)).rejects.toMatchObject({
      code: "control_plan_measurement_evidence_invalid",
    });
    const date = (days: number) =>
      new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
    const calibration = await addCalibration(db, f.admin, {
      instrumentId: instrument.id,
      performedAt: date(-2),
      dueAt: date(30),
      passed: true,
      certificate: "Fixture",
    });
    const rules = await createMsaRuleSet(db, f.admin, {
      code: "FIXTURE",
      version: 1,
      provenance: "Synthetic policy for test",
      validated: true,
      ndcFactor: 1.41,
      maxPercentRr: 50,
      minKappa: 0.9,
    });
    const study = await recordMsaStudy(db, f.admin, {
      instrumentId: instrument.id,
      characteristicId: f.characteristicId,
      ruleSetId: rules.id,
      kind: "attribute",
      observations: [
        { part: "A", appraiser: "X", trial: 1, reference: "OK", result: "OK" },
        { part: "B", appraiser: "X", trial: 1, reference: "KO", result: "KO" },
      ],
    });
    await verifyControlPlanLine(db, f.admin, input);
    const detail = await getControlPlanRevision(db, f.quality, plan.revisionId);
    expect(detail.lines.find((row) => row.id === line.id)).toMatchObject({
      workstationId: station,
      instrumentId: instrument.id,
      calibrationId: calibration.id,
      msaStudyId: study.id,
    });
    expect(
      (await listControlPlanIssues(db, f.quality, plan.revisionId))
        .filter((issue) => issue.lineId === line.id)
        .map((issue) => issue.code),
    ).not.toContain("instrument_msa_unverified");
    const baseTime = Date.now() + 60_000;
    for (const [index, value] of [9.9, 10, 10.2, 10.1].entries()) {
      await ingestMeasurement(db, f.quality, {
        characteristicId: f.characteristicId,
        instrumentId: instrument.id,
        value,
        unit: "mm",
        lot: "FIXTURE",
        precision: 0.01,
        measuredAt: new Date(baseTime + index * 1000),
        clientMutationId: `pds-capability-${index}`,
      });
    }
    const capability = await recordCapabilityStudy(db, f.quality, {
      characteristicId: f.characteristicId,
      instrumentId: instrument.id,
      d2: 1.128,
    });
    const packageDraft = await prepareDraftControlPlanPackage(
      db,
      f.quality,
      plan.revisionId,
      station,
    );
    const workbook = await exportControlPlan(db, f.quality, plan.revisionId, "xlsx", "fr");
    const workbookRows = (await readIndustrialSpreadsheet("pds.xlsx", workbook)).rows;
    expect(workbookRows.some(({ values }) => values[1] === "MSA" && values[2] === study.id)).toBe(
      true,
    );
    expect(
      workbookRows.some(({ values }) => values[1] === "Étalonnage" && values[2] === calibration.id),
    ).toBe(true);
    const pdf = await exportControlPlan(db, f.quality, plan.revisionId, "pdf", "en");
    expect((await PDFDocument.load(pdf)).getTitle()).toBe("QualiChain · Control plan");
    await expect(
      exportControlPlan(db, f.outsider, plan.revisionId, "pdf", "en"),
    ).rejects.toMatchObject({ status: 403 });
    expect(packageDraft).toMatchObject({
      draft: true,
      publishable: false,
      workstation: { id: station },
      controls: [
        {
          lineId: line.id,
          operationId: f.routingOperationId,
          specification: { id: f.characteristicId, lowerSpec: 9, upperSpec: 11 },
          capability: { studyId: capability.id, exploratory: true },
        },
      ],
    });
    await expect(
      prepareDraftControlPlanPackage(db, f.quality, plan.revisionId, foreignStation),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      prepareDraftControlPlanPackage(db, f.outsider, plan.revisionId, station),
    ).rejects.toMatchObject({ status: 403 });
    const revisionId = plan.revisionId;
    const review = async (actor: Actor, decision: string) => {
      const state = await planReviewState(db, actor, revisionId);
      return reviewPlan(db, actor, {
        revisionId,
        decision,
        sequence: state.history.length,
        comment: "Synthetic review",
        digest: state.digest,
      });
    };
    await expect(review(f.manager, "submitted")).rejects.toMatchObject({ status: 409 });
    await reviewMsaStudy(db, f.quality, {
      id: study.id,
      decision: "approved",
      comment: "Synthetic",
      confirmed: true,
    });
    for (const row of result.lines)
      if (!row.characteristicId)
        await verifyControlPlanLine(db, f.admin, {
          revisionId,
          lineId: row.id,
          workstationId: station,
        });
    for (const criterion of await listPlanExitCriteria(db, f.manager, revisionId))
      await recordPlanExitCriterion(db, f.manager, {
        revisionId,
        criterionId: criterion.id,
        met: true,
        comment: "Verified",
      });
    await review(f.quality, "submitted");
    await expect(review(f.quality, "accepted")).rejects.toMatchObject({ status: 403 });
    await review(f.reviewer, "rejected");
    await review(f.quality, "submitted");
    await expect(review(f.reviewer, "accepted")).resolves.toEqual({
      decision: "accepted",
      publishable: false,
    });
    expect((await planReviewState(db, f.reviewer, revisionId)).current).toBe("accepted");
    await addCalibration(db, f.admin, {
      instrumentId: instrument.id,
      performedAt: date(-1),
      dueAt: date(31),
      passed: false,
      certificate: "Fixture failure",
    });
    expect(await listControlPlanIssues(db, f.quality, plan.revisionId)).toContainEqual({
      code: "instrument_msa_unverified",
      lineId: line.id,
    });
    expect((await planReviewState(db, f.quality, revisionId)).current).toBeNull();
    const contract = await getMobilePlanContract(db, f.quality, plan.revisionId);
    expect(contract).toMatchObject({ publishable: false, workstationId: null, etag: null });
    await expect(publishControlPlanRevision(db, f.manager, plan.revisionId)).rejects.toThrow(
      "control_plan_publish_blocked_dependencies",
    );
    const audit = await db
      .select()
      .from(auditEvents)
      .where(
        and(eq(auditEvents.tenantId, f.tenantId), eq(auditEvents.action, "control_plan.generated")),
      );
    expect(audit).toHaveLength(1);
  });

  it("exige des critères client, des décisions traçables, sans saut ni écrasement d'une ancienne phase", async () => {
    const f = await fixture("pds-phases");
    await expect(
      createPlanPhaseProfile(db, f.manager, {
        name: "Invalid",
        version: 1,
        phases: phases(),
      }),
    ).rejects.toThrow("forbidden");
    await expect(
      createPlanPhaseProfile(db, f.admin, {
        name: "Invalid",
        version: 1,
        phases: phases().map((phase) => ({
          ...phase,
          exitCriteria: [],
        })),
      }),
    ).rejects.toThrow("control_plan_invalid_phase_profile");
    const profile = await createPlanPhaseProfile(db, f.admin, {
      name: "Custom order",
      version: 1,
      phases: phases(),
    });
    await approve(f);
    const { revisionId } = await createControlPlanFromPfmea(db, f.manager, {
      fmeaId: f.fmeaId,
      profileId: profile.id,
      code: "CP-02",
      name: "Phase plan",
    });
    await expect(
      advanceControlPlanPhase(db, f.manager, {
        revisionId,
        comment: "Try skipping criteria",
      }),
    ).rejects.toThrow("control_plan_exit_criteria_unmet");
    const { lines } = await getControlPlanRevision(db, f.manager, revisionId);
    const [criterion] = await listPlanExitCriteria(db, f.manager, revisionId);
    if (!criterion) throw new Error("missing criterion");
    await recordPlanExitCriterion(db, f.manager, {
      revisionId,
      criterionId: criterion.id,
      met: true,
      comment: "Evidence reviewed",
    });
    await expect(
      advanceControlPlanPhase(db, f.manager, {
        revisionId,
        comment: "Incomplete lines",
      }),
    ).rejects.toThrow("control_plan_coherence_unresolved");
    for (const line of lines)
      await updateControlPlanLine(db, f.manager, {
        revisionId,
        lineId: line.id,
        measurementMethod: "Visual",
        measurementMeans: "Gauge",
        sample: "Client sample",
        frequency: "Client frequency",
        reactionPlan: "Stop",
      });
    await recordPlanExitCriterion(db, f.manager, {
      revisionId,
      criterionId: criterion.id,
      met: false,
      comment: "Evidence withdrawn",
    });
    await expect(
      advanceControlPlanPhase(db, f.manager, {
        revisionId,
        comment: "Withdrawn",
      }),
    ).rejects.toThrow("control_plan_exit_criteria_unmet");
    await recordPlanExitCriterion(db, f.manager, {
      revisionId,
      criterionId: criterion.id,
      met: true,
      comment: "Evidence restored",
    });
    const next = await advanceControlPlanPhase(db, f.manager, {
      revisionId,
      comment: "Validated by project team",
    });
    expect((await getControlPlanRevision(db, f.manager, next.revisionId)).phase?.phaseCode).toBe(
      "prototype",
    );
    expect((await getControlPlanRevision(db, f.manager, revisionId)).revision.status).toBe(
      "superseded",
    );
    const oldLine = lines[0];
    if (!oldLine) throw new Error("missing old control-plan line");
    await expect(
      updateControlPlanLine(db, f.manager, {
        revisionId,
        lineId: oldLine.id,
        measurementMethod: "X",
        measurementMeans: "Y",
        sample: "1",
        frequency: "2",
        reactionPlan: "Stop",
      }),
    ).rejects.toThrow("control_plan_revision_immutable");
    await expect(
      db
        .update(controlPlanLines)
        .set({ sample: "Silent edit" })
        .where(eq(controlPlanLines.id, oldLine.id)),
    ).rejects.toThrow();
    expect(
      await db
        .select()
        .from(controlPlanTransitions)
        .where(eq(controlPlanTransitions.fromRevisionId, revisionId)),
    ).toHaveLength(1);
  });

  it("montre l'impact d'une nouvelle PFMEA approuvée et propose une nouvelle révision brouillon sans auto-publication", async () => {
    const f = await fixture("pds-impact");
    const other = await fixture("pds-other");
    const profile = await createPlanPhaseProfile(db, f.admin, {
      name: "Versioned",
      version: 1,
      phases: phases(),
    });
    await approve(f);
    const initial = await createControlPlanFromPfmea(db, f.manager, {
      fmeaId: f.fmeaId,
      profileId: profile.id,
      code: "CP-03",
      name: "Impact plan",
    });
    const proposal = await createFmeaProposal(db, f.manager, {
      fmeaId: f.fmeaId,
      chainId: f.chainId,
      kind: "nonconformity",
      externalReference: "NC-PDS",
      description: "New effect discovered",
      proposedEffect: "New effect",
      rationale: "Human decision",
    });
    const accepted = await reviewFmeaProposal(db, f.quality, {
      proposalId: proposal.proposalId,
      decision: "accepted",
      comment: "Review NC and create draft",
    });
    if (!accepted.newFmeaId) throw new Error("missing draft PFMEA");
    await transitionFmea(db, f.manager, {
      fmeaId: accepted.newFmeaId,
      action: "submitted",
      comment: "Submit PFMEA revision",
    });
    await transitionFmea(db, f.quality, {
      fmeaId: accepted.newFmeaId,
      action: "approved",
      comment: "Approve PFMEA revision",
      confirmed: true,
    });
    expect(await analyzeControlPlanImpact(db, f.quality, accepted.newFmeaId)).toContainEqual(
      expect.objectContaining({
        planId: initial.id,
        revisionId: initial.revisionId,
        impacted: true,
        proposedAction: "create_draft_revision",
      }),
    );
    await expect(
      proposeControlPlanUpdate(db, other.manager, {
        revisionId: initial.revisionId,
        newFmeaId: accepted.newFmeaId,
        comment: "Cross tenant",
      }),
    ).rejects.toThrow();
    const updated = await proposeControlPlanUpdate(db, f.manager, {
      revisionId: initial.revisionId,
      newFmeaId: accepted.newFmeaId,
      comment: "Human-validated source update",
    });
    const draft = await getControlPlanRevision(db, f.quality, updated.revisionId);
    expect(draft.revision).toMatchObject({
      sourceFmeaId: accepted.newFmeaId,
      version: 2,
      status: "draft",
    });
    expect(draft.lines).toHaveLength(2);
    expect(draft.lines.find((line) => line.sourceKind === "cause")?.characteristicId).toBe(
      f.characteristicId,
    );
    expect(draft.lines.every((line) => line.measurementMeans === null)).toBe(true);
    expect((await getControlPlanRevision(db, f.quality, initial.revisionId)).revision.status).toBe(
      "superseded",
    );
  });
});
