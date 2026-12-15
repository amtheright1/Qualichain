import { randomUUID } from "node:crypto";
import {
  characteristicClasses,
  characteristicProcessLinks,
  characteristics,
  controlPlanLines,
  controlPlanRevisions,
  controlPlans,
  faiCharacteristics,
  faiRecords,
  fmeaCauses,
  fmeas,
  industrialDocumentLinks,
  industrialDocumentVersions,
  industrialImpactDecisions,
  industrialOperationUses,
  industrialProcessSpecificationVersions,
  industrialRoutingOperations,
  mobileWorkPackages,
  msaInstruments,
  msaStudies,
  ppapSubmissions,
  productRevisionContexts,
  productRevisions,
  spcAttributeSubgroups,
  spcCapabilityStudies,
  spcMeasurements,
} from "@qualichain/db/schema";
import { industrialImpactDecisionSchema } from "@qualichain/validation";
import { and, count, eq, inArray, or, sql } from "drizzle-orm";
import { assertProjectManage, canManageApqpProject, listApqpProjects } from "./apqp-services";
import { listPfmeaControls } from "./control-plan-services";
import { evidenceProject } from "./evidence-project";
import { assertOrganizationReferencePermission } from "./industrial-reference";
import { saveIndustrialTask } from "./industrial-work";
import { accessibleMobileProject } from "./mobile-sync-services";
import { assessInstrumentForSpc } from "./msa-services";
import { type Actor, type DbExecutor, recordAudit, ServiceError } from "./services";

type Issue = {
  code:
    | "special_without_operation"
    | "missing_pfmea_control"
    | "instrument_not_linked"
    | "capability_missing"
    | "proof_changed"
    | "instrument_scope"
    | "instrument_withdrawn"
    | "calibration_invalid"
    | "msa_unverified";
  projectId?: string;
  sourceId: string;
};
const tolerances = [
  "nominalValue",
  "lowerLimit",
  "upperLimit",
  "unit",
  "specificationMode",
  "acceptanceCriterion",
  "documentVersionId",
  "customerRequirementId",
  "classId",
  "customerSymbolId",
  "sourceReference",
  "name",
  "description",
] as const;

export async function analyzeIndustrialSpecification(
  db: DbExecutor,
  actor: Actor,
  specificationId: string,
  at = new Date(),
) {
  assertOrganizationReferencePermission(actor, "reference:history");
  assertOrganizationReferencePermission(actor, "reference:read");
  const [selected] = await db
    .select()
    .from(characteristics)
    .where(
      and(eq(characteristics.tenantId, actor.tenantId), eq(characteristics.id, specificationId)),
    );
  if (!selected) return null;
  const [prior] = selected.previousSpecificationId
    ? await db
        .select()
        .from(characteristics)
        .where(
          and(
            eq(characteristics.tenantId, actor.tenantId),
            eq(characteristics.identityId, selected.identityId),
            eq(characteristics.id, selected.previousSpecificationId),
          ),
        )
    : [];
  const source = prior ?? selected;
  const tenant = actor.tenantId;
  const [
    apqpProjects,
    fmeaProjects,
    pdsProjects,
    msaProjects,
    spcProjects,
    ppapProjects,
    mobileProjects,
  ] = await Promise.all([
    listApqpProjects(db, actor),
    listApqpProjects(db, actor, "fmea:read"),
    listApqpProjects(db, actor, "control_plan:read"),
    listApqpProjects(db, actor, "msa:read"),
    listApqpProjects(db, actor, "quality:read"),
    listApqpProjects(db, actor, "ppap:read"),
    listApqpProjects(db, actor, "mobile:use"),
  ]);
  const mobileCandidates = [
    ...new Set([...mobileProjects, ...pdsProjects, ...spcProjects].map((project) => project.id)),
  ];
  const mobileProjectIds = (
    await Promise.all(
      mobileCandidates.map((id) =>
        accessibleMobileProject(db, actor, id)
          .then(() => id)
          .catch((error: unknown) => {
            if (error instanceof ServiceError && [403, 404].includes(error.status)) return null;
            throw error;
          }),
      ),
    )
  ).filter((id): id is string => id !== null);
  const [apqp, routing, documents, fmea, pds, msa, spc, ppap, mobile, legacyOperations, classRows] =
    await Promise.all([
      db
        .select({ projectId: productRevisionContexts.projectId })
        .from(productRevisionContexts)
        .where(
          and(
            eq(productRevisionContexts.tenantId, tenant),
            eq(productRevisionContexts.productRevisionId, source.productRevisionId),
            inArray(
              productRevisionContexts.projectId,
              apqpProjects.map((project) => project.id),
            ),
          ),
        ),
      db
        .select({
          id: industrialRoutingOperations.id,
          name: industrialRoutingOperations.name,
          versionId: industrialOperationUses.routingVersionId,
          instrumentId: industrialOperationUses.instrumentId,
        })
        .from(industrialOperationUses)
        .innerJoin(
          industrialRoutingOperations,
          and(
            eq(industrialRoutingOperations.tenantId, tenant),
            eq(industrialRoutingOperations.id, industrialOperationUses.operationId),
          ),
        )
        .where(
          and(
            eq(industrialOperationUses.tenantId, tenant),
            eq(industrialOperationUses.specificationId, source.id),
          ),
        ),
      db
        .selectDistinct({
          documentId: industrialDocumentVersions.documentId,
          versionId: industrialDocumentVersions.id,
          version: industrialDocumentVersions.version,
        })
        .from(industrialDocumentVersions)
        .leftJoin(
          industrialDocumentLinks,
          and(
            eq(industrialDocumentLinks.tenantId, tenant),
            eq(industrialDocumentLinks.versionId, industrialDocumentVersions.id),
            eq(industrialDocumentLinks.specificationId, source.id),
          ),
        )
        .where(
          and(
            eq(industrialDocumentVersions.tenantId, tenant),
            or(
              source.documentVersionId
                ? eq(industrialDocumentVersions.id, source.documentVersionId)
                : undefined,
              eq(industrialDocumentLinks.specificationId, source.id),
            ),
          ),
        ),
      db
        .select({
          id: fmeas.id,
          code: fmeas.code,
          projectId: fmeas.projectId,
          type: fmeas.type,
          status: fmeas.status,
          causeId: fmeaCauses.id,
        })
        .from(fmeaCauses)
        .innerJoin(fmeas, and(eq(fmeas.tenantId, tenant), eq(fmeas.id, fmeaCauses.fmeaId)))
        .where(
          and(
            eq(fmeaCauses.tenantId, tenant),
            eq(fmeaCauses.characteristicId, source.id),
            inArray(
              fmeas.projectId,
              fmeaProjects.map((project) => project.id),
            ),
          ),
        ),
      db
        .select({
          id: controlPlanLines.id,
          revisionId: controlPlanRevisions.id,
          sourceFmeaId: controlPlanRevisions.sourceFmeaId,
          projectId: controlPlans.projectId,
          instrumentId: controlPlanLines.instrumentId,
          studyId: controlPlanLines.msaStudyId,
          calibrationId: controlPlanLines.calibrationId,
          sourceKind: controlPlanLines.sourceKind,
          sourceEntityId: controlPlanLines.sourceEntityId,
          controlKind: controlPlanLines.controlKind,
          status: controlPlanRevisions.status,
        })
        .from(controlPlanLines)
        .innerJoin(
          controlPlanRevisions,
          and(
            eq(controlPlanRevisions.tenantId, tenant),
            eq(controlPlanRevisions.id, controlPlanLines.revisionId),
          ),
        )
        .innerJoin(
          controlPlans,
          and(eq(controlPlans.tenantId, tenant), eq(controlPlans.id, controlPlanRevisions.planId)),
        )
        .where(
          and(
            eq(controlPlanLines.tenantId, tenant),
            eq(controlPlanLines.characteristicId, source.id),
            inArray(
              controlPlans.projectId,
              pdsProjects.map((project) => project.id),
            ),
          ),
        ),
      db
        .select({
          id: msaStudies.id,
          instrumentId: msaInstruments.id,
          code: msaInstruments.code,
          projectId: evidenceProject(msaStudies),
        })
        .from(msaStudies)
        .innerJoin(
          msaInstruments,
          and(eq(msaInstruments.tenantId, tenant), eq(msaInstruments.id, msaStudies.instrumentId)),
        )
        .innerJoin(
          productRevisions,
          and(
            eq(productRevisions.tenantId, tenant),
            eq(productRevisions.id, source.productRevisionId),
          ),
        )
        .where(
          and(
            eq(msaStudies.tenantId, tenant),
            eq(msaStudies.characteristicId, source.id),
            inArray(
              evidenceProject(msaStudies),
              msaProjects.map((project) => project.id),
            ),
          ),
        ),
      db
        .select({ projectId: spcMeasurements.projectId, count: count() })
        .from(spcMeasurements)
        .where(
          and(
            eq(spcMeasurements.tenantId, tenant),
            eq(spcMeasurements.characteristicId, source.id),
            inArray(
              spcMeasurements.projectId,
              spcProjects.map((project) => project.id),
            ),
          ),
        )
        .groupBy(spcMeasurements.projectId),
      db
        .select({
          id: ppapSubmissions.id,
          code: ppapSubmissions.code,
          projectId: ppapSubmissions.projectId,
          faiId: faiRecords.id,
        })
        .from(ppapSubmissions)
        .leftJoin(
          faiRecords,
          and(eq(faiRecords.tenantId, tenant), eq(faiRecords.submissionId, ppapSubmissions.id)),
        )
        .leftJoin(
          faiCharacteristics,
          and(
            eq(faiCharacteristics.tenantId, tenant),
            eq(faiCharacteristics.recordId, faiRecords.id),
            eq(faiCharacteristics.characteristicId, source.id),
          ),
        )
        .where(
          and(
            eq(ppapSubmissions.tenantId, tenant),
            inArray(
              ppapSubmissions.projectId,
              ppapProjects.map((project) => project.id),
            ),
            or(
              eq(ppapSubmissions.productRevisionId, source.productRevisionId),
              eq(faiCharacteristics.characteristicId, source.id),
            ),
          ),
        ),
      db
        .select({
          id: mobileWorkPackages.id,
          projectId: mobileWorkPackages.projectId,
          version: mobileWorkPackages.version,
        })
        .from(mobileWorkPackages)
        .where(
          and(
            eq(mobileWorkPackages.tenantId, tenant),
            inArray(mobileWorkPackages.projectId, mobileProjectIds),
            or(
              sql`(${mobileWorkPackages.payload}->'lines') @> ${JSON.stringify([{ characteristicId: source.id }])}::jsonb`,
              sql`(${mobileWorkPackages.payload}->'characteristics') @> ${JSON.stringify([{ id: source.id }])}::jsonb`,
            ),
          ),
        ),
      db
        .select({ id: characteristicProcessLinks.id })
        .from(characteristicProcessLinks)
        .where(
          and(
            eq(characteristicProcessLinks.tenantId, tenant),
            eq(characteristicProcessLinks.characteristicId, source.id),
          ),
        ),
      db
        .select({ code: characteristicClasses.code })
        .from(characteristicClasses)
        .where(
          and(
            eq(characteristicClasses.tenantId, tenant),
            eq(characteristicClasses.id, source.classId),
          ),
        ),
    ]);
  const capabilities = await db
    .select({
      id: spcCapabilityStudies.id,
      projectId: evidenceProject(spcCapabilityStudies),
      instrumentId: spcCapabilityStudies.instrumentId,
      inputs: spcCapabilityStudies.inputs,
      result: spcCapabilityStudies.result,
    })
    .from(spcCapabilityStudies)
    .where(
      and(
        eq(spcCapabilityStudies.tenantId, tenant),
        eq(spcCapabilityStudies.characteristicId, source.id),
        inArray(
          evidenceProject(spcCapabilityStudies),
          spcProjects.map((p) => p.id),
        ),
      ),
    );
  const counts = await db
    .select({ projectId: spcAttributeSubgroups.projectId, count: count() })
    .from(spcAttributeSubgroups)
    .where(
      and(
        eq(spcAttributeSubgroups.tenantId, tenant),
        eq(spcAttributeSubgroups.characteristicId, source.id),
        inArray(
          spcAttributeSubgroups.projectId,
          spcProjects.map((p) => p.id),
        ),
      ),
    )
    .groupBy(spcAttributeSubgroups.projectId);
  const processVersions = await db
    .select({
      id: industrialProcessSpecificationVersions.id,
      version: industrialProcessSpecificationVersions.version,
      name: industrialProcessSpecificationVersions.name,
    })
    .from(industrialProcessSpecificationVersions)
    .where(
      and(
        eq(industrialProcessSpecificationVersions.tenantId, tenant),
        eq(industrialProcessSpecificationVersions.sourceSpecificationId, source.id),
      ),
    );
  const issues: Issue[] = [];
  if (
    classRows.some((row) => ["CC", "SC", "KC"].includes(row.code)) &&
    !routing.length &&
    !legacyOperations.length
  )
    issues.push({ code: "special_without_operation", sourceId: source.id });
  const pdsIds = new Set(pdsProjects.map((project) => project.id));
  const approvedPfmeas = new Map(
    fmea
      .filter(
        (item) => item.type === "pfmea" && item.status === "approved" && pdsIds.has(item.projectId),
      )
      .map((item) => [item.id, item.projectId]),
  );
  for (const [id, projectId] of approvedPfmeas) {
    const controls = await listPfmeaControls(db, actor, id).catch((error: unknown) => {
      if (error instanceof ServiceError && error.code === "control_plan_approved_pfmea_required")
        return [];
      throw error;
    });
    for (const control of controls) {
      if (
        control.characteristicId === source.id &&
        !pds.some(
          (line) =>
            line.sourceFmeaId === id &&
            line.status !== "superseded" &&
            line.sourceKind === control.sourceKind &&
            line.sourceEntityId === control.sourceEntityId &&
            line.controlKind === control.controlKind,
        )
      ) {
        issues.push({ code: "missing_pfmea_control", sourceId: control.sourceEntityId, projectId });
      }
    }
  }
  const msaIds = new Set(msaProjects.map((project) => project.id));
  const validations = new Map<string, Awaited<ReturnType<typeof assessInstrumentForSpc>> | null>();
  for (const line of pds.filter((item) => item.status !== "superseded")) {
    if (!line.instrumentId) {
      issues.push({ code: "instrument_not_linked", sourceId: line.id, projectId: line.projectId });
      continue;
    }
    if (
      classRows.some((c) => ["CC", "SC", "KC"].includes(c.code)) &&
      spcProjects.some((p) => p.id === line.projectId) &&
      !capabilities.some((c) => {
        const inputs = c.inputs as { lowerSpec?: number; upperSpec?: number } | null;
        const result = c.result as { capability?: { ppk?: number } } | null;
        return (
          c.projectId === line.projectId &&
          c.instrumentId === line.instrumentId &&
          inputs?.lowerSpec === source.lowerLimit &&
          inputs?.upperSpec === source.upperLimit &&
          Number.isFinite(result?.capability?.ppk)
        );
      })
    )
      issues.push({ code: "capability_missing", sourceId: line.id, projectId: line.projectId });
    if (!msaIds.has(line.projectId)) continue;
    const scopeKey = `${line.projectId}/${line.instrumentId}`;
    if (!validations.has(scopeKey)) {
      const verified = await assessInstrumentForSpc(db, actor, {
        instrumentId: line.instrumentId,
        characteristicId: source.id,
        projectId: line.projectId,
        at,
      }).catch((error: unknown) => {
        if (error instanceof ServiceError && [403, 404].includes(error.status)) return null;
        throw error;
      });
      validations.set(scopeKey, verified);
    }
    const verified = validations.get(scopeKey);
    if (
      verified?.allowed &&
      (verified.derogationId ||
        verified.studyId !== line.studyId ||
        verified.calibrationId !== line.calibrationId)
    )
      issues.push({ code: "proof_changed", sourceId: line.id, projectId: line.projectId });
    if (!verified)
      issues.push({ code: "instrument_scope", sourceId: line.id, projectId: line.projectId });
    else if (!verified.allowed)
      for (const code of [
        "instrument_withdrawn",
        "calibration_invalid",
        "msa_unverified",
      ] as const) {
        if (verified.reasons.includes(code))
          issues.push({ code, sourceId: line.id, projectId: line.projectId });
      }
  }
  const linked = new Set(
    [
      ...apqp,
      ...fmea,
      ...pds,
      ...msa,
      ...spc,
      ...counts,
      ...capabilities,
      ...ppap,
      ...mobile,
    ].flatMap((use) => (use.projectId ? [use.projectId] : [])),
  );
  const impacted = apqpProjects.filter((project) => linked.has(project.id));
  const projects = await Promise.all(
    impacted.map(async (project) => ({
      ...project,
      canManage: await canManageApqpProject(db, actor, project),
    })),
  );
  const decisions =
    prior && impacted.length
      ? await db
          .select()
          .from(industrialImpactDecisions)
          .where(
            and(
              eq(industrialImpactDecisions.tenantId, tenant),
              eq(industrialImpactDecisions.successorId, selected.id),
              inArray(
                industrialImpactDecisions.projectId,
                impacted.map((project) => project.id),
              ),
            ),
          )
      : [];
  const changes = prior
    ? tolerances
        .filter((field) => prior[field] !== selected[field])
        .map((field) => ({ field, previous: prior[field], next: selected[field] }))
    : [];
  return {
    selected,
    source,
    prior,
    changes,
    capabilities,
    counts,
    processVersions,
    apqp,
    routing,
    documents,
    fmea,
    pds,
    msa,
    spc,
    ppap,
    mobile,
    issues,
    projects,
    decisions,
  };
}

export async function decideIndustrialImpact(
  db: DbExecutor,
  actor: Actor,
  raw: Record<string, unknown>,
) {
  const input = industrialImpactDecisionSchema.parse(raw);
  return db.transaction(async (tx) => {
    await assertProjectManage(tx, actor, input.projectId);
    const impact = await analyzeIndustrialSpecification(tx, actor, input.successorId);
    if (
      !impact?.prior ||
      !impact.changes.length ||
      !impact.projects.some((project) => project.id === input.projectId) ||
      impact.decisions.some((decision) => decision.projectId === input.projectId)
    )
      throw new ServiceError("industrial_impact_conflict", 409);
    const task =
      input.decision === "assigned"
        ? await saveIndustrialTask(tx, actor, {
            projectId: input.projectId,
            title: `${impact.selected.code} · V${impact.source.specificationVersion} → V${impact.selected.specificationVersion}`,
            description: input.impactReason,
            assigneeId: raw.assigneeId,
            approverId: raw.approverId,
            dueOn: raw.dueOn,
          })
        : null;
    const id = randomUUID();
    const [decision] = await tx
      .insert(industrialImpactDecisions)
      .values({
        id,
        tenantId: actor.tenantId,
        projectId: input.projectId,
        identityId: impact.selected.identityId,
        previousId: impact.source.id,
        successorId: input.successorId,
        decision: input.decision,
        reason: input.impactReason,
        taskId: task?.id,
        decidedBy: actor.userId,
      })
      .onConflictDoNothing()
      .returning();
    if (!decision) throw new ServiceError("industrial_impact_conflict", 409);
    await recordAudit(tx, {
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      action: `reference.impact_${input.decision}`,
      entityType: "industrial_impact",
      entityId: id,
      metadata: {
        previousId: impact.source.id,
        successorId: input.successorId,
        projectId: input.projectId,
        taskId: task?.id,
      },
    });
    return decision;
  });
}
