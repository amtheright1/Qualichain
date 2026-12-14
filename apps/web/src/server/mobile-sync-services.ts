import { createHash, randomUUID } from "node:crypto";
import {
  characteristicClasses,
  characteristics,
  controlPlanLines,
  controlPlanPhaseRules,
  controlPlanRevisions,
  controlPlans,
  mobileSyncMutations,
  mobileWorkPackages,
  msaInstruments,
  productRevisions,
  projects,
  spcRuleSets,
} from "@qualichain/db/schema";
import type { Permission } from "@qualichain/domain";
import { and, asc, eq } from "drizzle-orm";
import { assertProjectModulePermission } from "./apqp-services";
import {
  type Actor,
  assertPermission,
  type DbExecutor,
  isUniqueViolation,
  recordAudit,
  ServiceError,
} from "./services";
import { ingestMeasurement, measurementProject } from "./spc-services";

export const MOBILE_BATCH_LIMIT = 100;
// DÉMO — non normatif : ce paquet n'est pas une publication PDS-05 et ne vaut aucune conformité.
export const MOBILE_PACKAGE_NOTICE =
  "DÉMO — paquet non normatif ; publication PDS-05 non ouverte et porte MSA évaluée à l'ingestion.";

export type MobileMeasurementPayload = {
  characteristicId: string;
  instrumentId: string;
  value: number;
  unit: string;
  precision: number;
  lot: string;
  measuredAt: string | Date;
  source?: "manual" | "offline_sync" | "mobile" | "api";
  deviceId?: string;
  controlPlanRevisionId?: string;
  controlPlanLineId?: string;
  metadata?: Record<string, unknown>;
};

export type MobileMeasurementMutation = {
  clientMutationId: string;
  kind: "measurement";
  measurement: MobileMeasurementPayload;
};

export type MobileSyncStatus = "synced" | "duplicate" | "conflict" | "rejected";

export type MobileSyncResult = {
  clientMutationId: string;
  status: MobileSyncStatus;
  entityId?: string;
  errorCode?: string;
};

export type MobileWorkPackage = {
  id: string;
  etag: string;
  version: number;
  generatedAt: string;
  validUntil: string | null;
  projectId: string;
  siteId: string;
  planRevisionId: string | null;
  planRevisionVersion: number | null;
  phaseCode: string | null;
  workstationId: string | null;
  demo: true;
  publishable: false;
  notices: string[];
  characteristics: Array<{
    id: string;
    code: string;
    name: string;
    unit: string | null;
    lowerLimit: number | null;
    upperLimit: number | null;
    classCode: string | null;
  }>;
  instruments: Array<{
    id: string;
    code: string;
    name: string;
    unit: string;
    resolution: number;
    status: string;
  }>;
  ruleSets: Array<{
    id: string;
    code: string;
    version: number;
    chartKind: string;
    validated: boolean;
  }>;
  lines: Array<{
    id: string;
    characteristicId: string | null;
    instrumentId: string | null;
    measurementMethod: string | null;
    sample: string | null;
    frequency: string | null;
    reactionPlan: string | null;
    sourceControlText: string;
  }>;
};

const PACKAGE_PERMISSIONS: Permission[] = ["mobile:use", "control_plan:read", "quality:read"];

function asDate(value: string | Date): Date {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) throw new ServiceError("mobile_invalid_date", 400);
  return date;
}

/**
 * Same identity the server deduplicates on: a reused key only replays when the
 * measurement identity is unchanged, otherwise it is an explicit conflict.
 */
function measurementFingerprint(measurement: MobileMeasurementPayload): string {
  let measuredAt: string;
  try {
    measuredAt = asDate(measurement.measuredAt).toISOString();
  } catch {
    measuredAt = String(measurement.measuredAt);
  }
  return createHash("sha256")
    .update(
      JSON.stringify({
        characteristicId: measurement.characteristicId,
        instrumentId: measurement.instrumentId,
        value: measurement.value,
        unit: measurement.unit,
        precision: measurement.precision,
        lot: measurement.lot,
        measuredAt,
      }),
    )
    .digest("hex");
}

export async function accessibleMobileProject(db: DbExecutor, actor: Actor, projectId: string) {
  for (const permission of PACKAGE_PERMISSIONS) {
    try {
      return await assertProjectModulePermission(db, actor, projectId, permission, true);
    } catch (error) {
      if (!(error instanceof ServiceError)) throw error;
      if (error.status === 404) throw new ServiceError("mobile_project_not_found", 404);
      if (error.status !== 403) throw error;
    }
  }
  throw new ServiceError("forbidden", 403);
}

/**
 * SPC-06-style contract for the field app: a bounded, versioned snapshot of the
 * project data a workstation may cache. It is explicitly demo-only because the
 * PDS publication gate (PDS-05) is still closed.
 */
export async function generateMobileWorkPackage(
  db: DbExecutor,
  actor: Actor,
  input: {
    projectId: string;
    planRevisionId?: string;
    workstationId?: string;
    validUntil?: string | Date;
  },
): Promise<MobileWorkPackage> {
  const project = await accessibleMobileProject(db, actor, input.projectId);
  const projectSiteId = project.siteId;
  if (!projectSiteId) throw new ServiceError("mobile_site_required", 400);

  let revision: typeof controlPlanRevisions.$inferSelect | null = null;
  if (input.planRevisionId) {
    const [found] = await db
      .select({ revision: controlPlanRevisions })
      .from(controlPlanRevisions)
      .innerJoin(controlPlans, eq(controlPlanRevisions.planId, controlPlans.id))
      .where(
        and(
          eq(controlPlanRevisions.tenantId, actor.tenantId),
          eq(controlPlans.tenantId, actor.tenantId),
          eq(controlPlanRevisions.id, input.planRevisionId),
          eq(controlPlans.projectId, project.id),
        ),
      )
      .limit(1);
    if (!found) throw new ServiceError("mobile_plan_revision_not_found", 404);
    revision = found.revision;
  }

  const characteristicRows = await db
    .select({
      id: characteristics.id,
      code: characteristics.code,
      name: characteristics.name,
      unit: characteristics.unit,
      lowerLimit: characteristics.lowerLimit,
      upperLimit: characteristics.upperLimit,
      classCode: characteristicClasses.code,
    })
    .from(characteristics)
    .innerJoin(productRevisions, eq(characteristics.productRevisionId, productRevisions.id))
    .innerJoin(projects, eq(productRevisions.projectId, projects.id))
    .leftJoin(characteristicClasses, eq(characteristics.classId, characteristicClasses.id))
    .where(
      and(
        eq(characteristics.tenantId, actor.tenantId),
        eq(productRevisions.tenantId, actor.tenantId),
        eq(projects.tenantId, actor.tenantId),
        eq(projects.id, project.id),
      ),
    )
    .orderBy(asc(characteristics.code));
  const characteristicMap = new Map<string, MobileWorkPackage["characteristics"][number]>();
  for (const row of characteristicRows) {
    if (!characteristicMap.has(row.id)) characteristicMap.set(row.id, row);
  }

  const instruments = await db
    .select({
      id: msaInstruments.id,
      code: msaInstruments.code,
      name: msaInstruments.name,
      unit: msaInstruments.unit,
      resolution: msaInstruments.resolution,
      status: msaInstruments.status,
    })
    .from(msaInstruments)
    .where(
      and(eq(msaInstruments.tenantId, actor.tenantId), eq(msaInstruments.siteId, projectSiteId)),
    )
    .orderBy(asc(msaInstruments.code));

  const ruleSets = await db
    .select({
      id: spcRuleSets.id,
      code: spcRuleSets.code,
      version: spcRuleSets.version,
      chartKind: spcRuleSets.chartKind,
      validated: spcRuleSets.validated,
    })
    .from(spcRuleSets)
    .where(eq(spcRuleSets.tenantId, actor.tenantId))
    .orderBy(asc(spcRuleSets.chartKind), asc(spcRuleSets.code), asc(spcRuleSets.version));

  const lineRows = revision
    ? await db
        .select({
          id: controlPlanLines.id,
          characteristicId: controlPlanLines.characteristicId,
          instrumentId: controlPlanLines.instrumentId,
          measurementMethod: controlPlanLines.measurementMethod,
          sample: controlPlanLines.sample,
          frequency: controlPlanLines.frequency,
          reactionPlan: controlPlanLines.reactionPlan,
          sourceControlText: controlPlanLines.sourceControlText,
        })
        .from(controlPlanLines)
        .where(
          and(
            eq(controlPlanLines.tenantId, actor.tenantId),
            eq(controlPlanLines.revisionId, revision.id),
          ),
        )
        .orderBy(asc(controlPlanLines.createdAt))
    : [];

  let phaseCode: string | null = null;
  if (revision) {
    const [phase] = await db
      .select({ phaseCode: controlPlanPhaseRules.phaseCode })
      .from(controlPlanPhaseRules)
      .where(
        and(
          eq(controlPlanPhaseRules.tenantId, actor.tenantId),
          eq(controlPlanPhaseRules.id, revision.phaseRuleId),
        ),
      )
      .limit(1);
    phaseCode = phase?.phaseCode ?? null;
  }

  const content = {
    projectId: project.id,
    siteId: projectSiteId,
    planRevisionId: revision?.id ?? null,
    planRevisionVersion: revision?.version ?? null,
    phaseCode,
    workstationId: input.workstationId?.trim() || null,
    demo: true as const,
    publishable: false as const,
    notices: [MOBILE_PACKAGE_NOTICE],
    characteristics: [...characteristicMap.values()],
    instruments,
    ruleSets,
    lines: lineRows,
  };
  const etag = createHash("sha256").update(JSON.stringify(content)).digest("hex");
  const [existing] = await db
    .select()
    .from(mobileWorkPackages)
    .where(and(eq(mobileWorkPackages.tenantId, actor.tenantId), eq(mobileWorkPackages.etag, etag)))
    .limit(1);
  if (existing) {
    return {
      id: existing.id,
      ...(existing.payload as Omit<MobileWorkPackage, "id">),
    } as MobileWorkPackage;
  }
  const prior = await db
    .select({ id: mobileWorkPackages.id })
    .from(mobileWorkPackages)
    .where(
      and(
        eq(mobileWorkPackages.tenantId, actor.tenantId),
        eq(mobileWorkPackages.projectId, project.id),
      ),
    );
  const generatedAt = new Date();
  const validUntil = input.validUntil ? asDate(input.validUntil) : null;
  const id = randomUUID();
  const payload: Omit<MobileWorkPackage, "id"> = {
    ...content,
    etag,
    version: prior.length + 1,
    generatedAt: generatedAt.toISOString(),
    validUntil: validUntil?.toISOString() ?? null,
  };
  await db.transaction(async (tx) => {
    await tx.insert(mobileWorkPackages).values({
      id,
      tenantId: actor.tenantId,
      projectId: project.id,
      siteId: projectSiteId,
      planRevisionId: revision?.id ?? null,
      version: payload.version,
      etag,
      payload,
      generatedByUserId: actor.userId,
      generatedAt,
      validUntil,
    });
    await recordAudit(tx, {
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      action: "mobile.work_package.generated",
      entityType: "mobile_work_package",
      entityId: id,
      metadata: {
        projectId: project.id,
        etag,
        version: payload.version,
        planRevisionId: revision?.id ?? null,
        publishable: false,
      },
    });
  });
  return { id, ...payload };
}

async function resolvePackage(
  db: DbExecutor,
  actor: Actor,
  input: { packageId?: string; packageEtag?: string },
) {
  if (input.packageId) {
    const [row] = await db
      .select()
      .from(mobileWorkPackages)
      .where(
        and(
          eq(mobileWorkPackages.tenantId, actor.tenantId),
          eq(mobileWorkPackages.id, input.packageId),
        ),
      )
      .limit(1);
    if (!row) throw new ServiceError("mobile_work_package_not_found", 404);
    return row;
  }
  if (input.packageEtag) {
    const [row] = await db
      .select()
      .from(mobileWorkPackages)
      .where(
        and(
          eq(mobileWorkPackages.tenantId, actor.tenantId),
          eq(mobileWorkPackages.etag, input.packageEtag),
        ),
      )
      .limit(1);
    if (!row) throw new ServiceError("mobile_work_package_not_found", 404);
    return row;
  }
  return null;
}

async function writeMutation(
  db: DbExecutor,
  values: {
    tenantId: string;
    packageId: string | null;
    deviceId: string | null;
    kind: "measurement";
    clientMutationId: string;
    payloadHash: string;
    status: MobileSyncStatus;
    entityId: string | null;
    errorCode: string | null;
    actorUserId: string;
  },
) {
  const id = randomUUID();
  try {
    await db.insert(mobileSyncMutations).values({ id, ...values });
    return { id, ...values };
  } catch (error) {
    if (isUniqueViolation(error)) {
      const [row] = await db
        .select()
        .from(mobileSyncMutations)
        .where(
          and(
            eq(mobileSyncMutations.tenantId, values.tenantId),
            eq(mobileSyncMutations.clientMutationId, values.clientMutationId),
          ),
        )
        .limit(1);
      if (row) return row;
    }
    throw error;
  }
}

/**
 * Idempotent batch ingestion for the field app. Replays return the stored
 * outcome; a reused key with different content is a conflict, never an overwrite.
 */
export async function syncMobileMutations(
  db: DbExecutor,
  actor: Actor,
  input: {
    packageId?: string;
    packageEtag?: string;
    deviceId?: string;
    mutations: MobileMeasurementMutation[];
  },
) {
  const deviceId = input.deviceId?.trim() || null;
  const pkg = await resolvePackage(db, actor, input);
  if (pkg) await assertProjectModulePermission(db, actor, pkg.projectId, "quality:write");
  else assertPermission(actor, "quality:write");
  const batch = input.mutations.slice(0, MOBILE_BATCH_LIMIT);
  const seen = new Set<string>();
  const results: MobileSyncResult[] = [];
  for (const mutation of batch) {
    const key = String(mutation.clientMutationId ?? "").trim();
    if (!key) {
      results.push({
        clientMutationId: key,
        status: "rejected",
        errorCode: "mobile_mutation_id_required",
      });
      continue;
    }
    if (seen.has(key)) {
      results.push({
        clientMutationId: key,
        status: "rejected",
        errorCode: "mobile_duplicate_key_in_batch",
      });
      continue;
    }
    seen.add(key);
    if (mutation.kind !== "measurement") {
      results.push({
        clientMutationId: key,
        status: "rejected",
        errorCode: "mobile_unsupported_kind",
      });
      continue;
    }
    try {
      const project = await measurementProject(db, actor, mutation.measurement.characteristicId);
      if (pkg && project.id !== pkg.projectId) throw new ServiceError("project_access_denied", 403);
    } catch (error) {
      if (!(error instanceof ServiceError)) throw error;
      results.push({ clientMutationId: key, status: "rejected", errorCode: error.code });
      continue;
    }
    const payloadHash = measurementFingerprint(mutation.measurement);
    const [existing] = await db
      .select()
      .from(mobileSyncMutations)
      .where(
        and(
          eq(mobileSyncMutations.tenantId, actor.tenantId),
          eq(mobileSyncMutations.clientMutationId, key),
        ),
      )
      .limit(1);
    if (existing) {
      if (existing.payloadHash !== payloadHash) {
        results.push({
          clientMutationId: key,
          status: "conflict",
          errorCode: "mobile_payload_mismatch",
        });
      } else {
        results.push({
          clientMutationId: key,
          status: existing.status,
          entityId: existing.entityId ?? undefined,
          errorCode: existing.errorCode ?? undefined,
        });
      }
      continue;
    }
    let status: MobileSyncStatus;
    let entityId: string | null = null;
    let errorCode: string | null = null;
    try {
      const outcome = await ingestMeasurement(db, actor, {
        ...mutation.measurement,
        source: mutation.measurement.source ?? "offline_sync",
        deviceId: mutation.measurement.deviceId ?? deviceId ?? undefined,
        clientMutationId: key,
      });
      status = outcome.duplicate ? "duplicate" : "synced";
      entityId = outcome.id;
    } catch (error) {
      if (!(error instanceof ServiceError)) throw error;
      status = error.code === "spc_idempotency_conflict" ? "conflict" : "rejected";
      errorCode = error.code;
    }
    const recorded = await writeMutation(db, {
      tenantId: actor.tenantId,
      packageId: pkg?.id ?? null,
      deviceId: mutation.measurement.deviceId?.trim() || deviceId,
      kind: "measurement",
      clientMutationId: key,
      payloadHash,
      status,
      entityId,
      errorCode,
      actorUserId: actor.userId,
    });
    if (recorded.payloadHash !== payloadHash) {
      results.push({
        clientMutationId: key,
        status: "conflict",
        errorCode: "mobile_payload_mismatch",
      });
      continue;
    }
    results.push({
      clientMutationId: key,
      status: recorded.status,
      entityId: recorded.entityId ?? undefined,
      errorCode: recorded.errorCode ?? undefined,
    });
  }
  const summary = results.reduce(
    (counters, result) => {
      counters[result.status] += 1;
      return counters;
    },
    { synced: 0, duplicate: 0, conflict: 0, rejected: 0 },
  );
  await recordAudit(db, {
    tenantId: actor.tenantId,
    actorUserId: actor.userId,
    action: "mobile.sync.batch",
    entityType: "mobile_work_package",
    entityId: pkg?.id ?? null,
    metadata: {
      packageId: pkg?.id ?? null,
      etag: pkg?.etag ?? input.packageEtag ?? null,
      deviceId,
      received: batch.length,
      truncated: input.mutations.length > batch.length,
      summary,
    },
  });
  return {
    packageId: pkg?.id ?? null,
    packageEtag: pkg?.etag ?? null,
    results,
    summary,
    truncated: input.mutations.length > batch.length,
  };
}
