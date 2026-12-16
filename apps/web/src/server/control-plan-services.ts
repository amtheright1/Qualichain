import { createHash, randomUUID } from "node:crypto";
import {
  characteristicClasses,
  characteristics,
  controlPlanCriterionChecks,
  controlPlanExitCriteria,
  controlPlanLines,
  controlPlanPhaseProfiles,
  controlPlanPhaseRules,
  controlPlanRevisions,
  controlPlans,
  controlPlanTransitions,
  fmeaCauses,
  fmeaFailureChains,
  fmeaFailureModes,
  fmeaFunctions,
  fmeaStructureNodes,
  fmeas,
  fmeaWorkflowEvents,
  industrialLocations,
  industrialRoutingOperations,
  msaInstruments,
  msaStudyReviews,
  planReviews,
  spcCapabilityStudies,
} from "@qualichain/db/schema";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { assertProjectModulePermission, canUseProjectModule } from "./apqp-services";
import { checkRule, pinRule } from "./customer-rules";
import { applicableRevision, evidenceProject } from "./evidence-project";
import { accessibleFmea } from "./fmea-workflow";
import { assessInstrumentForSpc } from "./msa-services";
import {
  type Actor,
  assertPermission,
  type DbExecutor,
  recordAudit,
  ServiceError,
} from "./services";

export const PLAN_PHASE_CODES = ["prototype", "prelaunch", "production", "safe_launch"] as const;
export type PlanPhase = (typeof PLAN_PHASE_CODES)[number];
export type SourceControl = {
  sourceKind: "mode" | "cause";
  sourceEntityId: string;
  controlKind: "prevention" | "detection";
  sourceControlText: string;
  characteristicId: string | null;
  processStepId: string | null;
  routingOperationId: string | null;
};
export type PlanIssue = {
  code:
    | "revision_not_applicable"
    | "specification_mismatch"
    | "missing_pfmea_control"
    | "source_text_changed"
    | "routing_operation_changed"
    | "missing_required_field"
    | "instrument_msa_unverified"
    | "workstation_unverified"
    | "ppk_unavailable";
  lineId?: string;
  sourceKind?: "mode" | "cause";
  sourceEntityId?: string;
  controlKind?: "prevention" | "detection";
  field?: string;
};
export type MobilePlanContract = {
  planRevisionId: string;
  workstationId: string | null;
  version: number;
  etag: string | null;
  publishable: false;
  issues: PlanIssue[];
};

function text(value: string | null | undefined, field: string): string {
  const trimmed = value?.trim();
  if (!trimmed) throw new ServiceError(`control_plan_${field}_required`, 400);
  return trimmed;
}

export async function createPlanPhaseProfile(
  db: DbExecutor,
  actor: Actor,
  input: {
    requirementId?: string;
    name: string;
    version: number;
    phases: { code: PlanPhase; exitCriteria: string[] }[];
  },
) {
  assertPermission(actor, "control_plan:manage");
  const binding = await pinRule(db, actor, "control_plan", input.requirementId);
  if (actor.role !== "admin_client") throw new ServiceError("forbidden", 403);
  if (
    !Number.isInteger(input.version) ||
    input.version < 1 ||
    input.phases.length !== 4 ||
    new Set(input.phases.map((p) => p.code)).size !== 4 ||
    input.phases.some(
      (phase) =>
        !PLAN_PHASE_CODES.includes(phase.code) ||
        !phase.exitCriteria.length ||
        phase.exitCriteria.some((criterion) => !criterion.trim()) ||
        new Set(phase.exitCriteria.map((criterion) => criterion.trim())).size !==
          phase.exitCriteria.length,
    )
  )
    throw new ServiceError("control_plan_invalid_phase_profile", 400);
  const name = text(input.name, "name"),
    id = randomUUID();
  await db.transaction(async (tx) => {
    await tx.insert(controlPlanPhaseProfiles).values({
      ...binding,
      id,
      tenantId: actor.tenantId,
      name,
      version: input.version,
      createdByUserId: actor.userId,
    });
    for (const [index, phase] of input.phases.entries()) {
      const ruleId = randomUUID();
      await tx.insert(controlPlanPhaseRules).values({
        id: ruleId,
        tenantId: actor.tenantId,
        profileId: id,
        phaseCode: phase.code,
        sequence: index + 1,
      });
      await tx.insert(controlPlanExitCriteria).values(
        phase.exitCriteria.map((criterion) => ({
          id: randomUUID(),
          tenantId: actor.tenantId,
          phaseRuleId: ruleId,
          description: criterion.trim(),
        })),
      );
    }
    await recordAudit(tx, {
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      action: "control_plan.phase_profile.created",
      entityType: "control_plan_phase_profile",
      entityId: id,
      metadata: {
        ...binding,
        name,
        version: input.version,
        phases: input.phases.map((phase) => phase.code),
      },
    });
  });
  return { id };
}

export async function listPlanPhaseProfiles(db: DbExecutor, actor: Actor, projectId?: string) {
  if (projectId) await assertProjectModulePermission(db, actor, projectId, "control_plan:read");
  else assertPermission(actor, "control_plan:read");
  const profiles = await db
    .select()
    .from(controlPlanPhaseProfiles)
    .where(eq(controlPlanPhaseProfiles.tenantId, actor.tenantId));
  return Promise.all(
    profiles.map(async (profile) => ({
      ...profile,
      phases: await db
        .select()
        .from(controlPlanPhaseRules)
        .where(
          and(
            eq(controlPlanPhaseRules.tenantId, actor.tenantId),
            eq(controlPlanPhaseRules.profileId, profile.id),
          ),
        )
        .orderBy(asc(controlPlanPhaseRules.sequence)),
    })),
  );
}

async function approvedPfmea(db: DbExecutor, actor: Actor, fmeaId: string) {
  const fmea = await accessibleFmea(db, actor, fmeaId);
  if (fmea.type !== "pfmea" || fmea.status !== "approved")
    throw new ServiceError("control_plan_approved_pfmea_required", 409);
  const [approval] = await db
    .select({ id: fmeaWorkflowEvents.id })
    .from(fmeaWorkflowEvents)
    .where(
      and(
        eq(fmeaWorkflowEvents.tenantId, actor.tenantId),
        eq(fmeaWorkflowEvents.fmeaId, fmeaId),
        eq(fmeaWorkflowEvents.action, "approved"),
      ),
    )
    .limit(1);
  if (!approval) throw new ServiceError("control_plan_approved_pfmea_required", 409);
  return fmea;
}

export async function listPfmeaControls(
  db: DbExecutor,
  actor: Actor,
  fmeaId: string,
): Promise<SourceControl[]> {
  await approvedPfmea(db, actor, fmeaId);
  const [modes, causes, nodes] = await Promise.all([
    db
      .select({
        mode: fmeaFailureModes,
        structureNodeId: fmeaFunctions.structureNodeId,
      })
      .from(fmeaFailureModes)
      .leftJoin(
        fmeaFailureChains,
        and(
          eq(fmeaFailureChains.id, fmeaFailureModes.failureChainId),
          eq(fmeaFailureChains.tenantId, actor.tenantId),
          eq(fmeaFailureChains.fmeaId, fmeaId),
        ),
      )
      .leftJoin(
        fmeaFunctions,
        and(
          eq(fmeaFunctions.id, fmeaFailureChains.functionId),
          eq(fmeaFunctions.tenantId, actor.tenantId),
          eq(fmeaFunctions.fmeaId, fmeaId),
        ),
      )
      .where(
        and(eq(fmeaFailureModes.tenantId, actor.tenantId), eq(fmeaFailureModes.fmeaId, fmeaId)),
      ),
    db
      .select()
      .from(fmeaCauses)
      .where(and(eq(fmeaCauses.tenantId, actor.tenantId), eq(fmeaCauses.fmeaId, fmeaId))),
    db
      .select({
        id: fmeaStructureNodes.id,
        parentId: fmeaStructureNodes.parentId,
        routingOperationId: fmeaStructureNodes.routingOperationId,
        processStepId: fmeaStructureNodes.processStepId,
      })
      .from(fmeaStructureNodes)
      .where(
        and(eq(fmeaStructureNodes.tenantId, actor.tenantId), eq(fmeaStructureNodes.fmeaId, fmeaId)),
      ),
  ]);
  const nodesById = new Map(nodes.map((node) => [node.id, node]));
  const operationsByMode = new Map(
    modes.map(({ mode, structureNodeId }) => {
      const visited = new Set<string>();
      let id = structureNodeId;
      while (id && !visited.has(id)) {
        visited.add(id);
        const node = nodesById.get(id);
        if (node?.routingOperationId) return [mode.id, node] as const;
        id = node?.parentId ?? null;
      }
      return [mode.id, null] as const;
    }),
  );
  const result: SourceControl[] = [];
  for (const row of [
    ...modes.map(({ mode }) => ({
      sourceKind: "mode" as const,
      id: mode.id,
      prevention: mode.preventionControl,
      detection: mode.detectionControl,
      characteristicId: null,
      processStepId: operationsByMode.get(mode.id)?.processStepId ?? null,
      routingOperationId: operationsByMode.get(mode.id)?.routingOperationId ?? null,
    })),
    ...causes.map((cause) => ({
      sourceKind: "cause" as const,
      id: cause.id,
      prevention: cause.preventionControl,
      detection: cause.detectionControl,
      characteristicId: cause.characteristicId,
      processStepId:
        operationsByMode.get(cause.failureModeId)?.processStepId ?? cause.processStepId,
      routingOperationId: operationsByMode.get(cause.failureModeId)?.routingOperationId ?? null,
    })),
  ]) {
    for (const controlKind of ["prevention", "detection"] as const) {
      const value = row[controlKind]?.trim();
      if (value)
        result.push({
          sourceKind: row.sourceKind,
          sourceEntityId: row.id,
          controlKind,
          sourceControlText: value,
          characteristicId: row.characteristicId,
          processStepId: row.processStepId,
          routingOperationId: row.routingOperationId,
        });
    }
  }
  return result;
}

async function planRevisionAccess(db: DbExecutor, actor: Actor, revisionId: string, write = false) {
  const [found] = await db
    .select({ revision: controlPlanRevisions, plan: controlPlans })
    .from(controlPlanRevisions)
    .innerJoin(controlPlans, eq(controlPlanRevisions.planId, controlPlans.id))
    .where(
      and(
        eq(controlPlanRevisions.id, revisionId),
        eq(controlPlanRevisions.tenantId, actor.tenantId),
        eq(controlPlans.tenantId, actor.tenantId),
      ),
    )
    .limit(1);
  if (!found) throw new ServiceError("invalid_control_plan_revision", 404);
  const project = await assertProjectModulePermission(
    db,
    actor,
    found.plan.projectId,
    write ? "control_plan:manage" : "control_plan:read",
  );
  await accessibleFmea(db, actor, found.revision.sourceFmeaId);
  if (write && found.revision.status !== "draft")
    throw new ServiceError("control_plan_revision_immutable", 409);
  return { ...found, project };
}

async function insertSourceLines(
  tx: DbExecutor,
  actor: Actor,
  revisionId: string,
  controls: SourceControl[],
) {
  await tx.insert(controlPlanLines).values(
    controls.map((control) => ({
      id: randomUUID(),
      tenantId: actor.tenantId,
      revisionId,
      ...control,
    })),
  );
}

export async function createControlPlanFromPfmea(
  db: DbExecutor,
  actor: Actor,
  input: {
    fmeaId: string;
    profileId: string;
    code: string;
    name: string;
  },
) {
  const source = await approvedPfmea(db, actor, input.fmeaId);
  await assertProjectModulePermission(db, actor, source.projectId, "control_plan:manage");
  const [first] = await db
    .select()
    .from(controlPlanPhaseRules)
    .where(
      and(
        eq(controlPlanPhaseRules.tenantId, actor.tenantId),
        eq(controlPlanPhaseRules.profileId, input.profileId),
        eq(controlPlanPhaseRules.sequence, 1),
      ),
    )
    .limit(1);
  const [profile] = await db
    .select({
      id: controlPlanPhaseProfiles.id,
      requirementId: controlPlanPhaseProfiles.requirementId,
    })
    .from(controlPlanPhaseProfiles)
    .where(
      and(
        eq(controlPlanPhaseProfiles.tenantId, actor.tenantId),
        eq(controlPlanPhaseProfiles.id, input.profileId),
      ),
    )
    .limit(1);
  if (!first || !profile) throw new ServiceError("invalid_control_plan_phase_profile", 400);
  await checkRule(db, actor, profile.requirementId, source.productRevisionId);
  const controls = await listPfmeaControls(db, actor, source.id);
  if (!controls.length) throw new ServiceError("control_plan_no_pfmea_controls", 400);
  const id = randomUUID(),
    revisionId = randomUUID();
  await db.transaction(async (tx) => {
    await tx.insert(controlPlans).values({
      id,
      tenantId: actor.tenantId,
      projectId: source.projectId,
      code: text(input.code, "code"),
      name: text(input.name, "name"),
      createdByUserId: actor.userId,
    });
    await tx.insert(controlPlanRevisions).values({
      id: revisionId,
      tenantId: actor.tenantId,
      planId: id,
      sourceFmeaId: source.id,
      phaseRuleId: first.id,
      version: 1,
      createdByUserId: actor.userId,
    });
    await insertSourceLines(tx, actor, revisionId, controls);
    await recordAudit(tx, {
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      action: "control_plan.generated",
      entityType: "control_plan_revision",
      entityId: revisionId,
      metadata: {
        planId: id,
        sourceFmeaId: source.id,
        phase: first.phaseCode,
        controlCount: controls.length,
      },
    });
  });
  return { id, revisionId };
}

export async function getControlPlanRevision(db: DbExecutor, actor: Actor, revisionId: string) {
  const found = await planRevisionAccess(db, actor, revisionId);
  const [phase] = await db
    .select()
    .from(controlPlanPhaseRules)
    .where(
      and(
        eq(controlPlanPhaseRules.tenantId, actor.tenantId),
        eq(controlPlanPhaseRules.id, found.revision.phaseRuleId),
      ),
    )
    .limit(1);
  const lines = await db
    .select()
    .from(controlPlanLines)
    .where(
      and(
        eq(controlPlanLines.tenantId, actor.tenantId),
        eq(controlPlanLines.revisionId, revisionId),
      ),
    );
  return { ...found, phase, lines };
}

export async function updateControlPlanLine(
  db: DbExecutor,
  actor: Actor,
  input: {
    revisionId: string;
    lineId: string;
    measurementMethod: string;
    measurementMeans: string;
    sample: string;
    frequency: string;
    reactionPlan: string;
  },
) {
  await planRevisionAccess(db, actor, input.revisionId, true);
  const values = {
    measurementMethod: text(input.measurementMethod, "method"),
    measurementMeans: text(input.measurementMeans, "means"),
    sample: text(input.sample, "sample"),
    frequency: text(input.frequency, "frequency"),
    reactionPlan: text(input.reactionPlan, "reaction"),
  };
  await db.transaction(async (tx) => {
    const [updated] = await tx
      .update(controlPlanLines)
      .set(values)
      .where(
        and(
          eq(controlPlanLines.id, input.lineId),
          eq(controlPlanLines.tenantId, actor.tenantId),
          eq(controlPlanLines.revisionId, input.revisionId),
        ),
      )
      .returning({ id: controlPlanLines.id });
    if (!updated) throw new ServiceError("invalid_control_plan_line", 404);
    await recordAudit(tx, {
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      action: "control_plan.line.updated",
      entityType: "control_plan_line",
      entityId: input.lineId,
      metadata: { revisionId: input.revisionId, ...values },
    });
  });
}

async function planWorkstations(db: DbExecutor, actor: Actor, siteId: string | null) {
  if (!siteId) return [];
  return db
    .select({
      id: industrialLocations.id,
      code: industrialLocations.code,
      name: industrialLocations.name,
    })
    .from(industrialLocations)
    .where(
      and(
        eq(industrialLocations.tenantId, actor.tenantId),
        eq(industrialLocations.siteId, siteId),
        eq(industrialLocations.kind, "station"),
        eq(industrialLocations.archived, false),
      ),
    )
    .orderBy(asc(industrialLocations.code))
    .for("share");
}

export async function listControlPlanVerificationOptions(
  db: DbExecutor,
  actor: Actor,
  revisionId: string,
) {
  const { project } = await planRevisionAccess(db, actor, revisionId, true);
  if (project.status !== "active" || !project.siteId) return { instruments: [], workstations: [] };
  if (!(await canUseProjectModule(db, actor, project.id, "msa:read")))
    return { instruments: [], workstations: [] };
  const [instruments, workstations] = await Promise.all([
    db
      .select({ id: msaInstruments.id, code: msaInstruments.code, name: msaInstruments.name })
      .from(msaInstruments)
      .where(
        and(
          eq(msaInstruments.tenantId, actor.tenantId),
          eq(msaInstruments.siteId, project.siteId),
          eq(msaInstruments.status, "active"),
        ),
      )
      .orderBy(asc(msaInstruments.code)),
    planWorkstations(db, actor, project.siteId),
  ]);
  return { instruments, workstations };
}

async function verifyPlanInstrument(
  db: DbExecutor,
  actor: Actor,
  projectId: string,
  siteId: string,
  instrumentId: string,
  characteristicId: string,
  at: Date,
) {
  const [instrument] = await db
    .select({ id: msaInstruments.id })
    .from(msaInstruments)
    .where(
      and(
        eq(msaInstruments.id, instrumentId),
        eq(msaInstruments.tenantId, actor.tenantId),
        eq(msaInstruments.siteId, siteId),
      ),
    );
  if (!instrument) return null;
  try {
    const evidence = await assessInstrumentForSpc(db, actor, {
      projectId,
      instrumentId,
      characteristicId,
      at,
    });
    if (!evidence.allowed || evidence.derogationId || !evidence.studyId || !evidence.calibrationId)
      return null;
    return { msaStudyId: evidence.studyId, calibrationId: evidence.calibrationId };
  } catch (error) {
    if (error instanceof ServiceError && [403, 404].includes(error.status)) return null;
    throw error;
  }
}

export async function verifyControlPlanLine(
  db: DbExecutor,
  actor: Actor,
  input: { revisionId: string; lineId: string; instrumentId?: string; workstationId: string },
) {
  await db.transaction(async (tx) => {
    const { project, revision } = await planRevisionAccess(tx, actor, input.revisionId, true);
    const [locked] = await tx
      .select({ status: controlPlanRevisions.status })
      .from(controlPlanRevisions)
      .where(
        and(
          eq(controlPlanRevisions.id, revision.id),
          eq(controlPlanRevisions.tenantId, actor.tenantId),
        ),
      )
      .for("update");
    if (locked?.status !== "draft" || project.status !== "active" || !project.siteId)
      throw new ServiceError("control_plan_revision_immutable", 409);
    await assertProjectModulePermission(tx, actor, project.id, "msa:read");
    const filter = and(
      eq(controlPlanLines.id, input.lineId),
      eq(controlPlanLines.tenantId, actor.tenantId),
      eq(controlPlanLines.revisionId, revision.id),
    );
    const [line] = await tx.select().from(controlPlanLines).where(filter);
    if (!line) throw new ServiceError("invalid_control_plan_line", 404);
    const workstations = await planWorkstations(tx, actor, project.siteId);
    if (!workstations.some((station) => station.id === input.workstationId))
      throw new ServiceError("control_plan_workstation_invalid", 400);
    if (line.routingOperationId) {
      const [operation] = await tx
        .select({ workstationId: industrialRoutingOperations.workstationId })
        .from(industrialRoutingOperations)
        .where(
          and(
            eq(industrialRoutingOperations.id, line.routingOperationId),
            eq(industrialRoutingOperations.tenantId, actor.tenantId),
            eq(industrialRoutingOperations.siteId, project.siteId),
          ),
        );
      if (
        !operation ||
        (operation.workstationId && operation.workstationId !== input.workstationId)
      )
        throw new ServiceError("control_plan_workstation_invalid", 400);
    }
    const at = new Date();
    const evidence =
      line.characteristicId && input.instrumentId
        ? await verifyPlanInstrument(
            tx,
            actor,
            project.id,
            project.siteId,
            input.instrumentId,
            line.characteristicId,
            at,
          )
        : null;
    if (
      !evidence &&
      (line.characteristicId || line.controlKind !== "prevention" || input.instrumentId)
    )
      throw new ServiceError("control_plan_measurement_evidence_invalid", 409);
    const values = {
      instrumentId: input.instrumentId ?? null,
      workstationId: input.workstationId,
      ...evidence,
    };
    await tx.update(controlPlanLines).set(values).where(filter);
    await recordAudit(tx, {
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      action: "control_plan.line.verified",
      entityType: "control_plan_line",
      entityId: line.id,
      metadata: { revisionId: revision.id, ...values, verifiedAt: at.toISOString() },
    });
  });
}

export async function listControlPlanIssues(
  db: DbExecutor,
  actor: Actor,
  revisionId: string,
): Promise<PlanIssue[]> {
  const { revision, lines, project } = await getControlPlanRevision(db, actor, revisionId);
  const controls = await listPfmeaControls(db, actor, revision.sourceFmeaId);
  const issues: PlanIssue[] = [];
  const sourceFmea = await accessibleFmea(db, actor, revision.sourceFmeaId);
  if (
    sourceFmea.productRevisionId &&
    !(await applicableRevision(db, actor, project, sourceFmea.productRevisionId))
  )
    issues.push({ code: "revision_not_applicable" });
  const characteristicIds = [...new Set(lines.flatMap((line) => line.characteristicId ?? []))];
  const special = await db
    .select({
      id: characteristics.id,
      lowerSpec: characteristics.lowerLimit,
      upperSpec: characteristics.upperLimit,
    })
    .from(characteristics)
    .innerJoin(characteristicClasses, eq(characteristics.classId, characteristicClasses.id))
    .where(
      and(
        eq(characteristics.tenantId, actor.tenantId),
        eq(characteristicClasses.tenantId, actor.tenantId),
        inArray(characteristics.id, characteristicIds),
        inArray(characteristicClasses.code, ["CC", "SC", "KC"]),
      ),
    );
  const specialIds = new Set(special.map((row) => row.id));
  const capability = await findControlPlanCapability(db, actor, project, lines, special);
  for (const source of controls) {
    const line = lines.find(
      (item) =>
        item.sourceKind === source.sourceKind &&
        item.sourceEntityId === source.sourceEntityId &&
        item.controlKind === source.controlKind,
    );
    if (!line) issues.push({ code: "missing_pfmea_control", ...source });
    else if (
      line.characteristicId !== source.characteristicId ||
      line.processStepId !== source.processStepId
    )
      issues.push({ code: "specification_mismatch", lineId: line.id, ...source });
    else if (line.sourceControlText !== source.sourceControlText)
      issues.push({ code: "source_text_changed", lineId: line.id, ...source });
    else if (line.routingOperationId !== source.routingOperationId)
      issues.push({ code: "routing_operation_changed", lineId: line.id, ...source });
  }
  const at = new Date();
  const workstations = new Set(
    (await planWorkstations(db, actor, project.siteId)).map((row) => row.id),
  );
  for (const line of lines) {
    for (const field of [
      "measurementMethod",
      "measurementMeans",
      "sample",
      "frequency",
      "reactionPlan",
    ] as const) {
      if (!line[field]?.trim())
        issues.push({ code: "missing_required_field", lineId: line.id, field });
    }
    const evidence =
      project.siteId &&
      line.instrumentId &&
      line.characteristicId &&
      (await verifyPlanInstrument(
        db,
        actor,
        project.id,
        project.siteId,
        line.instrumentId,
        line.characteristicId,
        at,
      ));
    if (
      (line.characteristicId || line.controlKind !== "prevention") &&
      (!evidence ||
        evidence.msaStudyId !== line.msaStudyId ||
        evidence.calibrationId !== line.calibrationId)
    )
      issues.push({ code: "instrument_msa_unverified", lineId: line.id });
    if (!line.workstationId || !workstations.has(line.workstationId))
      issues.push({ code: "workstation_unverified", lineId: line.id });
    if (line.characteristicId && specialIds.has(line.characteristicId) && !capability.has(line.id))
      issues.push({ code: "ppk_unavailable", lineId: line.id });
  }
  return issues;
}

type ControlLine = typeof controlPlanLines.$inferSelect;
type CapabilitySpec = { id: string; lowerSpec: number | null; upperSpec: number | null };

async function findControlPlanCapability(
  db: DbExecutor,
  actor: Actor,
  project: { id: string; siteId: string | null },
  lines: ControlLine[],
  specs: CapabilitySpec[],
) {
  const evidence = new Map<string, { studyId: string; ppk: number; exploratory: true }>();
  if (
    !project.siteId ||
    !specs.length ||
    !(await canUseProjectModule(db, actor, project.id, "quality:read"))
  )
    return evidence;
  const rows = await db
    .select({
      id: spcCapabilityStudies.id,
      characteristicId: spcCapabilityStudies.characteristicId,
      instrumentId: spcCapabilityStudies.instrumentId,
      inputs: spcCapabilityStudies.inputs,
      result: spcCapabilityStudies.result,
    })
    .from(spcCapabilityStudies)
    .innerJoin(
      msaInstruments,
      and(
        eq(msaInstruments.id, spcCapabilityStudies.instrumentId),
        eq(msaInstruments.tenantId, actor.tenantId),
        eq(msaInstruments.siteId, project.siteId),
      ),
    )
    .where(
      and(
        eq(spcCapabilityStudies.tenantId, actor.tenantId),
        eq(evidenceProject(spcCapabilityStudies), project.id),
        inArray(
          spcCapabilityStudies.characteristicId,
          specs.map((spec) => spec.id),
        ),
        inArray(spcCapabilityStudies.instrumentId, [
          ...new Set(lines.flatMap((line) => line.instrumentId ?? [])),
        ]),
      ),
    )
    .orderBy(desc(spcCapabilityStudies.createdAt), desc(spcCapabilityStudies.id));
  for (const line of lines) {
    const spec = specs.find((item) => item.id === line.characteristicId);
    if (!spec || !line.instrumentId || (spec.lowerSpec === null && spec.upperSpec === null))
      continue;
    const row = rows.find((study) => {
      if (study.characteristicId !== spec.id || study.instrumentId !== line.instrumentId)
        return false;
      const inputs = study.inputs as { lowerSpec?: unknown; upperSpec?: unknown } | null;
      return inputs?.lowerSpec === spec.lowerSpec && inputs?.upperSpec === spec.upperSpec;
    });
    const result = row?.result as { capability?: { ppk?: unknown } } | null;
    const ppk = result?.capability?.ppk;
    if (row && typeof ppk === "number" && Number.isFinite(ppk))
      evidence.set(line.id, { studyId: row.id, ppk, exploratory: true });
  }
  return evidence;
}

export async function getDraftControlPlanWorkstations(
  db: DbExecutor,
  actor: Actor,
  revisionId: string,
) {
  const detail = await getControlPlanRevision(db, actor, revisionId);
  if (!detail.project.siteId) return { detail, stations: [], assigned: new Map<string, string>() };
  const operations = await db
    .select({
      id: industrialRoutingOperations.id,
      stationId: industrialRoutingOperations.workstationId,
    })
    .from(industrialRoutingOperations)
    .where(
      and(
        eq(industrialRoutingOperations.tenantId, actor.tenantId),
        eq(industrialRoutingOperations.siteId, detail.project.siteId),
        inArray(
          industrialRoutingOperations.id,
          detail.lines.flatMap((line) => line.routingOperationId ?? []),
        ),
      ),
    );
  const routed = new Map(operations.map((operation) => [operation.id, operation.stationId]));
  const assigned = new Map<string, string>();
  for (const line of detail.lines) {
    const stationId =
      line.workstationId ??
      (line.routingOperationId ? routed.get(line.routingOperationId) : undefined);
    if (stationId) assigned.set(line.id, stationId);
  }
  const ids = new Set(assigned.values());
  const stations = (await planWorkstations(db, actor, detail.project.siteId)).filter((row) =>
    ids.has(row.id),
  );
  return { detail, stations, assigned };
}

export async function prepareDraftControlPlanPackage(
  db: DbExecutor,
  actor: Actor,
  revisionId: string,
  stationId: string,
) {
  const { detail, stations, assigned } = await getDraftControlPlanWorkstations(
    db,
    actor,
    revisionId,
  );
  const station = stations.find((item) => item.id === stationId);
  if (!station) throw new ServiceError("control_plan_workstation_invalid", 404);
  const lines = detail.lines.filter((line) => assigned.get(line.id) === station.id);
  const specs = await db
    .select({
      id: characteristics.id,
      code: characteristics.code,
      name: characteristics.name,
      version: characteristics.specificationVersion,
      unit: characteristics.unit,
      nominal: characteristics.nominalValue,
      lowerSpec: characteristics.lowerLimit,
      upperSpec: characteristics.upperLimit,
    })
    .from(characteristics)
    .where(
      and(
        eq(characteristics.tenantId, actor.tenantId),
        inArray(
          characteristics.id,
          lines.flatMap((line) => line.characteristicId ?? []),
        ),
      ),
    );
  const byId = new Map(specs.map((spec) => [spec.id, spec]));
  const [issues, capability] = await Promise.all([
    listControlPlanIssues(db, actor, revisionId),
    findControlPlanCapability(db, actor, detail.project, lines, specs),
  ]);
  const lineIds = new Set(lines.map((line) => line.id));
  return {
    schemaVersion: 1,
    publishable: false,
    draft: true,
    projectId: detail.project.id,
    siteId: detail.project.siteId,
    workstation: station,
    revisionId,
    version: detail.revision.version,
    sourceFmeaId: detail.revision.sourceFmeaId,
    issues: issues.filter((issue) => !issue.lineId || lineIds.has(issue.lineId)),
    controls: lines.map((line) => ({
      lineId: line.id,
      operationId: line.routingOperationId,
      stepId: line.processStepId,
      specification: line.characteristicId ? (byId.get(line.characteristicId) ?? null) : null,
      sourceEntityId: line.sourceEntityId,
      control: line.sourceControlText,
      kind: line.controlKind,
      method: line.measurementMethod,
      means: line.measurementMeans,
      sample: line.sample,
      frequency: line.frequency,
      reactionPlan: line.reactionPlan,
      instrumentId: line.instrumentId,
      studyId: line.msaStudyId,
      calibrationId: line.calibrationId,
      capability: capability.get(line.id) ?? null,
    })),
  };
}

export async function listPlanExitCriteria(db: DbExecutor, actor: Actor, revisionId: string) {
  const { revision } = await planRevisionAccess(db, actor, revisionId);
  return db
    .select()
    .from(controlPlanExitCriteria)
    .where(
      and(
        eq(controlPlanExitCriteria.tenantId, actor.tenantId),
        eq(controlPlanExitCriteria.phaseRuleId, revision.phaseRuleId),
      ),
    );
}

export async function recordPlanExitCriterion(
  db: DbExecutor,
  actor: Actor,
  input: { revisionId: string; criterionId: string; met: boolean; comment: string },
) {
  const { revision } = await planRevisionAccess(db, actor, input.revisionId, true);
  const [criterion] = await db
    .select()
    .from(controlPlanExitCriteria)
    .where(
      and(
        eq(controlPlanExitCriteria.id, input.criterionId),
        eq(controlPlanExitCriteria.tenantId, actor.tenantId),
        eq(controlPlanExitCriteria.phaseRuleId, revision.phaseRuleId),
      ),
    )
    .limit(1);
  if (!criterion) throw new ServiceError("invalid_control_plan_criterion", 400);
  const id = randomUUID(),
    comment = text(input.comment, "comment");
  await db.transaction(async (tx) => {
    await tx.insert(controlPlanCriterionChecks).values({
      id,
      tenantId: actor.tenantId,
      revisionId: revision.id,
      criterionId: criterion.id,
      met: input.met,
      comment,
      actorUserId: actor.userId,
    });
    await recordAudit(tx, {
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      action: "control_plan.criterion.checked",
      entityType: "control_plan_criterion_check",
      entityId: id,
      metadata: { revisionId: revision.id, criterionId: criterion.id, met: input.met, comment },
    });
  });
}

async function clonePlanRevision(
  tx: DbExecutor,
  actor: Actor,
  current: typeof controlPlanRevisions.$inferSelect,
  input: {
    sourceFmeaId: string;
    phaseRuleId: string;
    kind: "phase" | "source_update";
    comment: string;
    controls?: SourceControl[];
  },
) {
  const id = randomUUID(),
    version = current.version + 1;
  const [other] = await tx
    .select({ id: controlPlanRevisions.id })
    .from(controlPlanRevisions)
    .where(
      and(
        eq(controlPlanRevisions.tenantId, actor.tenantId),
        eq(controlPlanRevisions.planId, current.planId),
        eq(controlPlanRevisions.version, version),
      ),
    )
    .limit(1);
  if (other) throw new ServiceError("control_plan_revision_conflict", 409);
  await tx.insert(controlPlanRevisions).values({
    id,
    tenantId: actor.tenantId,
    planId: current.planId,
    version,
    phaseRuleId: input.phaseRuleId,
    sourceFmeaId: input.sourceFmeaId,
    createdByUserId: actor.userId,
  });
  if (input.controls) await insertSourceLines(tx, actor, id, input.controls);
  else {
    const oldLines = await tx
      .select()
      .from(controlPlanLines)
      .where(
        and(
          eq(controlPlanLines.tenantId, actor.tenantId),
          eq(controlPlanLines.revisionId, current.id),
        ),
      );
    await tx.insert(controlPlanLines).values(
      oldLines.map((line) => ({
        ...line,
        id: randomUUID(),
        revisionId: id,
        createdAt: new Date(),
      })),
    );
  }
  const [updated] = await tx
    .update(controlPlanRevisions)
    .set({ status: "superseded" })
    .where(
      and(
        eq(controlPlanRevisions.id, current.id),
        eq(controlPlanRevisions.tenantId, actor.tenantId),
        eq(controlPlanRevisions.status, "draft"),
      ),
    )
    .returning({ id: controlPlanRevisions.id });
  if (!updated) throw new ServiceError("control_plan_revision_conflict", 409);
  await tx.insert(controlPlanTransitions).values({
    id: randomUUID(),
    tenantId: actor.tenantId,
    fromRevisionId: current.id,
    toRevisionId: id,
    actorUserId: actor.userId,
    kind: input.kind,
    comment: input.comment,
  });
  await recordAudit(tx, {
    tenantId: actor.tenantId,
    actorUserId: actor.userId,
    action: input.kind === "phase" ? "control_plan.phase.advanced" : "control_plan.update.proposed",
    entityType: "control_plan_revision",
    entityId: id,
    metadata: {
      previousRevisionId: current.id,
      sourceFmeaId: input.sourceFmeaId,
      phaseRuleId: input.phaseRuleId,
      version,
      comment: input.comment,
    },
  });
  return { revisionId: id };
}

export async function advanceControlPlanPhase(
  db: DbExecutor,
  actor: Actor,
  input: { revisionId: string; comment: string },
) {
  const { revision } = await planRevisionAccess(db, actor, input.revisionId, true);
  const comment = text(input.comment, "comment");
  const [current] = await db
    .select()
    .from(controlPlanPhaseRules)
    .where(
      and(
        eq(controlPlanPhaseRules.tenantId, actor.tenantId),
        eq(controlPlanPhaseRules.id, revision.phaseRuleId),
      ),
    )
    .limit(1);
  if (!current) throw new ServiceError("invalid_control_plan_phase", 409);
  const [next] = await db
    .select()
    .from(controlPlanPhaseRules)
    .where(
      and(
        eq(controlPlanPhaseRules.tenantId, actor.tenantId),
        eq(controlPlanPhaseRules.profileId, current.profileId),
        eq(controlPlanPhaseRules.sequence, current.sequence + 1),
      ),
    )
    .limit(1);
  if (!next) throw new ServiceError("control_plan_last_phase", 409);
  return db.transaction(async (tx) => {
    // No silent phase skips; the previous draft and its lines remain immutable.
    const [fresh] = await tx
      .select()
      .from(controlPlanRevisions)
      .where(
        and(
          eq(controlPlanRevisions.tenantId, actor.tenantId),
          eq(controlPlanRevisions.id, revision.id),
          eq(controlPlanRevisions.status, "draft"),
        ),
      )
      .limit(1)
      .for("update");
    if (!fresh) throw new ServiceError("control_plan_revision_conflict", 409);
    const criteria = await listPlanExitCriteria(tx, actor, fresh.id);
    if (!criteria.length) throw new ServiceError("control_plan_exit_criteria_required", 409);
    const checks = await tx
      .select()
      .from(controlPlanCriterionChecks)
      .where(
        and(
          eq(controlPlanCriterionChecks.tenantId, actor.tenantId),
          eq(controlPlanCriterionChecks.revisionId, fresh.id),
        ),
      )
      .orderBy(asc(controlPlanCriterionChecks.occurredAt), asc(controlPlanCriterionChecks.id));
    if (
      criteria.some(
        (criterion) =>
          checks.filter((check) => check.criterionId === criterion.id).at(-1)?.met !== true,
      )
    )
      throw new ServiceError("control_plan_exit_criteria_unmet", 409);
    const issues = await listControlPlanIssues(tx, actor, fresh.id);
    if (
      issues.some((issue) =>
        [
          "revision_not_applicable",
          "specification_mismatch",
          "missing_pfmea_control",
          "source_text_changed",
          "routing_operation_changed",
          "missing_required_field",
        ].includes(issue.code),
      )
    )
      throw new ServiceError("control_plan_coherence_unresolved", 409);
    return clonePlanRevision(tx, actor, fresh, {
      sourceFmeaId: fresh.sourceFmeaId,
      phaseRuleId: next.id,
      kind: "phase",
      comment,
    });
  });
}

export async function analyzeControlPlanImpact(db: DbExecutor, actor: Actor, newFmeaId: string) {
  const source = await approvedPfmea(db, actor, newFmeaId);
  await assertProjectModulePermission(db, actor, source.projectId, "control_plan:read");
  const familyId = source.parentFmeaId ?? source.id;
  const versions = await db
    .select({ id: fmeas.id })
    .from(fmeas)
    .where(and(eq(fmeas.tenantId, actor.tenantId), eq(fmeas.projectId, source.projectId)));
  const related: string[] = [];
  for (const version of versions) {
    const row = await accessibleFmea(db, actor, version.id);
    if ((row.parentFmeaId ?? row.id) === familyId) related.push(row.id);
  }
  const plans = await db
    .select({ plan: controlPlans, revision: controlPlanRevisions })
    .from(controlPlanRevisions)
    .innerJoin(controlPlans, eq(controlPlanRevisions.planId, controlPlans.id))
    .where(
      and(
        eq(controlPlanRevisions.tenantId, actor.tenantId),
        eq(controlPlans.tenantId, actor.tenantId),
        eq(controlPlans.projectId, source.projectId),
        eq(controlPlanRevisions.status, "draft"),
      ),
    );
  const versionsById = new Map(
    (
      await db
        .select({ id: fmeas.id, version: fmeas.version })
        .from(fmeas)
        .where(and(eq(fmeas.tenantId, actor.tenantId), eq(fmeas.projectId, source.projectId)))
    ).map((row) => [row.id, row.version]),
  );
  return plans
    .filter(({ revision }) => related.includes(revision.sourceFmeaId))
    .map(({ plan, revision }) => {
      const impacted = source.version > (versionsById.get(revision.sourceFmeaId) ?? source.version);
      return {
        planId: plan.id,
        revisionId: revision.id,
        sourceFmeaId: revision.sourceFmeaId,
        impacted,
        proposedAction: impacted ? ("create_draft_revision" as const) : null,
      };
    });
}

export async function proposeControlPlanUpdate(
  db: DbExecutor,
  actor: Actor,
  input: { revisionId: string; newFmeaId: string; comment: string },
) {
  const { revision, plan } = await planRevisionAccess(db, actor, input.revisionId, true);
  const source = await approvedPfmea(db, actor, input.newFmeaId);
  if (source.projectId !== plan.projectId || source.id === revision.sourceFmeaId)
    throw new ServiceError("invalid_control_plan_source", 400);
  const [old] = await db
    .select()
    .from(fmeas)
    .where(and(eq(fmeas.id, revision.sourceFmeaId), eq(fmeas.tenantId, actor.tenantId)))
    .limit(1);
  if (
    !old ||
    (old.parentFmeaId ?? old.id) !== (source.parentFmeaId ?? source.id) ||
    source.version <= old.version
  )
    throw new ServiceError("invalid_control_plan_source", 400);
  const controls = await listPfmeaControls(db, actor, source.id);
  if (!controls.length) throw new ServiceError("control_plan_no_pfmea_controls", 400);
  const comment = text(input.comment, "comment");
  return db.transaction(async (tx) => {
    const [fresh] = await tx
      .select()
      .from(controlPlanRevisions)
      .where(
        and(
          eq(controlPlanRevisions.id, revision.id),
          eq(controlPlanRevisions.tenantId, actor.tenantId),
          eq(controlPlanRevisions.status, "draft"),
        ),
      )
      .limit(1);
    if (!fresh) throw new ServiceError("control_plan_revision_conflict", 409);
    return clonePlanRevision(tx, actor, fresh, {
      sourceFmeaId: source.id,
      phaseRuleId: fresh.phaseRuleId,
      kind: "source_update",
      comment,
      controls,
    });
  });
}

export async function publishControlPlanRevision(
  db: DbExecutor,
  actor: Actor,
  revisionId: string,
): Promise<never> {
  await planRevisionAccess(db, actor, revisionId, true);
  // Publication requires a validated mobile package for the workstation (D-14).
  throw new ServiceError("control_plan_publish_blocked_dependencies", 409);
}

export async function getMobilePlanContract(
  db: DbExecutor,
  actor: Actor,
  revisionId: string,
): Promise<MobilePlanContract> {
  const { revision } = await planRevisionAccess(db, actor, revisionId);
  const issues = await listControlPlanIssues(db, actor, revisionId);
  return {
    planRevisionId: revision.id,
    workstationId: null,
    version: revision.version,
    etag: null,
    publishable: false,
    issues,
  };
}

// An immutable web review covers one exact snapshot. No publication token is issued.
export async function planReviewState(db: DbExecutor, actor: Actor, revisionId: string) {
  const { revision, lines, project, phase } = await getControlPlanRevision(db, actor, revisionId);
  if (!phase) throw new ServiceError("invalid_control_plan_phase", 409);
  const [profile] = await db
    .select({
      id: controlPlanPhaseProfiles.id,
      version: controlPlanPhaseProfiles.version,
      requirementId: controlPlanPhaseProfiles.requirementId,
      classificationIds: controlPlanPhaseProfiles.classificationIds,
    })
    .from(controlPlanPhaseProfiles)
    .where(
      and(
        eq(controlPlanPhaseProfiles.tenantId, actor.tenantId),
        eq(controlPlanPhaseProfiles.id, phase.profileId),
      ),
    );
  if (!profile) throw new ServiceError("invalid_control_plan_phase_profile", 409);
  if (profile.requirementId) {
    const source = await accessibleFmea(db, actor, revision.sourceFmeaId);
    await checkRule(db, actor, profile.requirementId, source.productRevisionId);
  }
  const history = await db
    .select({
      decision: planReviews.decision,
      comment: planReviews.comment,
      sequence: planReviews.sequence,
      actorId: planReviews.actorId,
      digest: planReviews.digest,
      createdAt: planReviews.createdAt,
    })
    .from(planReviews)
    .where(and(eq(planReviews.tenantId, actor.tenantId), eq(planReviews.revisionId, revisionId)))
    .orderBy(asc(planReviews.sequence));
  const criteria = await listPlanExitCriteria(db, actor, revisionId);
  const checks = await db
    .select()
    .from(controlPlanCriterionChecks)
    .where(
      and(
        eq(controlPlanCriterionChecks.tenantId, actor.tenantId),
        eq(controlPlanCriterionChecks.revisionId, revisionId),
      ),
    )
    .orderBy(asc(controlPlanCriterionChecks.occurredAt), asc(controlPlanCriterionChecks.id));
  const issues = await listControlPlanIssues(db, actor, revisionId);
  const studies = lines.flatMap((l) => l.msaStudyId ?? []);
  const reviews = studies.length
    ? await db
        .select()
        .from(msaStudyReviews)
        .where(
          and(
            eq(msaStudyReviews.tenantId, actor.tenantId),
            inArray(msaStudyReviews.studyId, studies),
          ),
        )
        .orderBy(asc(msaStudyReviews.studyId))
    : [];
  const specs = await db
    .select({
      id: characteristics.id,
      lowerSpec: characteristics.lowerLimit,
      upperSpec: characteristics.upperLimit,
    })
    .from(characteristics)
    .where(
      and(
        eq(characteristics.tenantId, actor.tenantId),
        inArray(
          characteristics.id,
          lines.flatMap((l) => l.characteristicId ?? []),
        ),
      ),
    )
    .orderBy(asc(characteristics.id));
  lines.sort((a, b) => a.id.localeCompare(b.id));
  const evidence = await findControlPlanCapability(db, actor, project, lines, specs);
  const snapshot = {
    profile,
    revision,
    lines,
    checks,
    reviews,
    specs,
    capability: lines.map((l) => evidence.get(l.id) ?? null),
    publishable: false,
  };
  const digest = createHash("sha256").update(JSON.stringify(snapshot)).digest("hex");
  const criteriaMet =
    criteria.length > 0 &&
    criteria.every((c) => checks.filter((row) => row.criterionId === c.id).at(-1)?.met);
  const msaApproved = studies.every((id) =>
    reviews.some((r) => r.studyId === id && r.decision === "approved"),
  );
  const ready =
    revision.status === "draft" &&
    project.status === "active" &&
    lines.length > 0 &&
    !issues.length &&
    criteriaMet &&
    msaApproved;
  const last = history.at(-1);
  return {
    history,
    ready,
    criteriaMet,
    msaApproved,
    snapshot,
    digest,
    current: ready && last?.digest === digest ? last.decision : null,
    publishable: false,
  };
}
export async function reviewPlan(
  db: DbExecutor,
  actor: Actor,
  input: {
    revisionId: string;
    decision: string;
    comment: string;
    sequence: number;
    digest: string;
  },
) {
  const { revisionId, decision } = input;
  const comment = text(input.comment, "comment");
  if (!["submitted", "accepted", "rejected"].includes(decision) || comment.length > 2000)
    throw new ServiceError("invalid_control_plan_input", 400);
  return db.transaction(async (tx) => {
    await planRevisionAccess(tx, actor, revisionId, true);
    await tx
      .select({ id: controlPlanRevisions.id })
      .from(controlPlanRevisions)
      .where(
        and(
          eq(controlPlanRevisions.tenantId, actor.tenantId),
          eq(controlPlanRevisions.id, revisionId),
        ),
      )
      .for("update");
    const state = await planReviewState(tx, actor, revisionId);
    const last = state.history.at(-1);
    if (state.history.length !== input.sequence || state.digest !== input.digest)
      throw new ServiceError("control_plan_revision_conflict", 409);
    if (!state.ready) throw new ServiceError("control_plan_coherence_unresolved", 409);
    if (decision === "submitted") {
      if (state.current === "submitted" || state.current === "accepted")
        throw new ServiceError("control_plan_revision_conflict", 409);
    } else if (
      state.current !== "submitted" ||
      last?.actorId === actor.userId ||
      actor.role !== "quality_engineer"
    )
      throw new ServiceError("forbidden", 403);
    const id = randomUUID(),
      sequence = input.sequence + 1;
    await tx.insert(planReviews).values({
      id,
      sequence,
      tenantId: actor.tenantId,
      actorId: actor.userId,
      revisionId,
      decision,
      comment,
      digest: state.digest,
      snapshot: state.snapshot,
    });
    await recordAudit(tx, {
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      action: "control_plan.web_review",
      entityType: "control_plan_revision",
      entityId: revisionId,
      metadata: { decision, sequence, comment, digest: state.digest, publishable: false },
    });
    return { decision, publishable: false };
  });
}
