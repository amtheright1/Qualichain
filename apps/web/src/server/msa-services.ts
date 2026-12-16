import { randomUUID } from "node:crypto";
import {
  msaCalibrations,
  msaDerogations,
  msaInstruments,
  msaRuleSets,
  msaStudies,
  msaStudyReviews,
  sites,
} from "@qualichain/db/schema";
import {
  type AttributeTrial,
  calculateAttributeAgreement,
  calculateBias,
  calculateLinearity,
  calculateStability,
  calculateVariableRr,
  type VariableObservation,
} from "@qualichain/quality";
import { and, desc, eq, inArray, lte } from "drizzle-orm";
import { assertProjectModulePermission } from "./apqp-services";
import { evidenceProject, scopedCharacteristic } from "./evidence-project";
import {
  type Actor,
  actorHasPermission,
  assertPermission,
  type DbExecutor,
  recordAudit,
  ServiceError,
} from "./services";

const required = (value: string) => {
  if (!value?.trim()) throw new ServiceError("msa_required", 400);
  return value.trim();
};
const validDate = (value: string) => {
  if (
    !/^\d{4}-\d\d-\d\d$/.test(value) ||
    Number.isNaN(Date.parse(`${value}T00:00:00Z`)) ||
    new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) !== value
  )
    throw new ServiceError("msa_invalid_date", 400);
  return value;
};
const day = (date: Date) => {
  if (Number.isNaN(date.getTime())) throw new ServiceError("msa_invalid_date", 400);
  return date.toISOString().slice(0, 10);
};
export async function accessibleInstrument(
  db: DbExecutor,
  actor: Actor,
  instrumentId: string,
  characteristicId?: string,
  write = false,
  projectId?: string,
) {
  if (!characteristicId) assertPermission(actor, write ? "msa:manage" : "msa:read");
  const [instrument] = await db
    .select()
    .from(msaInstruments)
    .where(and(eq(msaInstruments.id, instrumentId), eq(msaInstruments.tenantId, actor.tenantId)))
    .limit(1);
  if (!instrument || (actor.siteId && instrument.siteId !== actor.siteId))
    throw new ServiceError("msa_instrument_not_found", 404);
  if (characteristicId)
    await assertCharacteristicScope(
      db,
      actor,
      characteristicId,
      instrument.siteId,
      write,
      projectId,
    );
  return instrument;
}
async function assertCharacteristicScope(
  db: DbExecutor,
  actor: Actor,
  characteristicId: string,
  instrumentSiteId: string,
  write = false,
  projectId?: string,
) {
  const found = await scopedCharacteristic(
    db,
    actor,
    characteristicId,
    write ? "msa:manage" : "msa:read",
    projectId,
  );
  if (found.siteId !== instrumentSiteId)
    throw new ServiceError("msa_characteristic_not_found", 404);
  return found;
}
export async function listInstruments(db: DbExecutor, actor: Actor, at: Date, projectId?: string) {
  const project = projectId
    ? await assertProjectModulePermission(db, actor, projectId, "msa:read")
    : null;
  if (!project) assertPermission(actor, "msa:read");
  if (project && !project.siteId) return [];
  const siteId = project?.siteId ?? actor.siteId;
  const today = day(at);
  const rows = await db
    .select()
    .from(msaInstruments)
    .where(eq(msaInstruments.tenantId, actor.tenantId));
  return Promise.all(
    rows
      .filter((row) => !siteId || row.siteId === siteId)
      .map(async (row) => {
        const calibrations = await db
          .select()
          .from(msaCalibrations)
          .where(
            and(
              eq(msaCalibrations.tenantId, actor.tenantId),
              eq(msaCalibrations.instrumentId, row.id),
              lte(msaCalibrations.performedAt, today),
            ),
          )
          .orderBy(desc(msaCalibrations.performedAt), desc(msaCalibrations.recordedAt));
        const latest = calibrations[0];
        return {
          ...row,
          calibrationDueAt: latest?.dueAt ?? null,
          calibrationStatus: !latest
            ? ("missing" as const)
            : !latest.passed
              ? ("failed" as const)
              : latest.dueAt <= today
                ? ("expired" as const)
                : ("current" as const),
        };
      }),
  );
}
export async function createInstrument(
  db: DbExecutor,
  actor: Actor,
  input: {
    siteId: string;
    code: string;
    name: string;
    resolution: number;
    unit: string;
  },
) {
  if (!actorHasPermission(actor, "msa:manage")) assertPermission(actor, "msa:equipment");
  if (actor.siteId && actor.siteId !== input.siteId) throw new ServiceError("forbidden", 403);
  const [site] = await db
    .select({ id: sites.id })
    .from(sites)
    .where(and(eq(sites.id, input.siteId), eq(sites.tenantId, actor.tenantId)))
    .limit(1);
  if (!site) throw new ServiceError("msa_site_not_found", 404);
  if (!Number.isFinite(input.resolution) || input.resolution <= 0)
    throw new ServiceError("msa_invalid_resolution", 400);
  const id = randomUUID();
  await db.transaction(async (tx) => {
    await tx.insert(msaInstruments).values({
      id,
      tenantId: actor.tenantId,
      siteId: site.id,
      code: required(input.code),
      name: required(input.name),
      resolution: input.resolution,
      unit: required(input.unit),
      createdByUserId: actor.userId,
    });
    await recordAudit(tx, {
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      action: "msa.instrument.created",
      entityType: "msa_instrument",
      entityId: id,
      metadata: { code: input.code, siteId: site.id },
    });
  });
  return { id };
}
export async function withdrawInstrument(
  db: DbExecutor,
  actor: Actor,
  instrumentId: string,
  reason: string,
) {
  if (!actorHasPermission(actor, "msa:manage")) assertPermission(actor, "msa:equipment");
  await accessibleInstrument(db, actor, instrumentId);
  await db.transaction(async (tx) => {
    const [updated] = await tx
      .update(msaInstruments)
      .set({ status: "withdrawn" })
      .where(
        and(
          eq(msaInstruments.tenantId, actor.tenantId),
          eq(msaInstruments.id, instrumentId),
          eq(msaInstruments.status, "active"),
        ),
      )
      .returning({ id: msaInstruments.id });
    if (!updated) throw new ServiceError("msa_instrument_withdrawn", 409);
    await recordAudit(tx, {
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      action: "msa.instrument.withdrawn",
      entityType: "msa_instrument",
      entityId: instrumentId,
      metadata: { reason: required(reason) },
    });
  });
}
export async function addCalibration(
  db: DbExecutor,
  actor: Actor,
  input: {
    instrumentId: string;
    performedAt: string;
    dueAt: string;
    passed: boolean;
    certificate: string;
  },
) {
  if (!actorHasPermission(actor, "msa:manage")) assertPermission(actor, "msa:calibrate");
  const instrument = await accessibleInstrument(db, actor, input.instrumentId);
  const performedAt = validDate(input.performedAt),
    dueAt = validDate(input.dueAt);
  if (instrument.status !== "active" || dueAt <= performedAt || typeof input.passed !== "boolean")
    throw new ServiceError("msa_invalid_calibration", 400);
  const id = randomUUID();
  await db.transaction(async (tx) => {
    await tx.insert(msaCalibrations).values({
      id,
      tenantId: actor.tenantId,
      instrumentId: instrument.id,
      performedAt,
      dueAt,
      passed: input.passed,
      certificate: required(input.certificate),
      recordedByUserId: actor.userId,
    });
    await recordAudit(tx, {
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      action: "msa.calibration.recorded",
      entityType: "msa_calibration",
      entityId: id,
      metadata: { instrumentId: instrument.id, performedAt, dueAt, passed: input.passed },
    });
  });
  return { id };
}
export async function createMsaRuleSet(
  db: DbExecutor,
  actor: Actor,
  input: {
    code: string;
    version: number;
    provenance?: string;
    validated: boolean;
    ndcFactor: number;
    maxPercentRr?: number;
    minKappa?: number;
    allowDerogation?: boolean;
  },
) {
  assertPermission(actor, "msa:derogate");
  if (
    !Number.isInteger(input.version) ||
    input.version < 1 ||
    !Number.isFinite(input.ndcFactor) ||
    input.ndcFactor <= 0 ||
    (input.validated &&
      (!input.provenance?.trim() ||
        input.provenance.toUpperCase().includes("DEMO") ||
        input.provenance.toUpperCase().includes("DÉMO") ||
        input.maxPercentRr == null ||
        input.minKappa == null)) ||
    (input.maxPercentRr != null &&
      (!Number.isFinite(input.maxPercentRr) ||
        input.maxPercentRr < 0 ||
        input.maxPercentRr > 100)) ||
    (input.minKappa != null &&
      (!Number.isFinite(input.minKappa) || input.minKappa < -1 || input.minKappa > 1)) ||
    (input.allowDerogation && !input.validated)
  )
    throw new ServiceError("msa_invalid_rule_set", 400);
  const id = randomUUID();
  await db.transaction(async (tx) => {
    await tx.insert(msaRuleSets).values({
      id,
      tenantId: actor.tenantId,
      code: required(input.code),
      version: input.version,
      provenance: required(input.provenance ?? "DÉMO — non normatives"),
      validated: input.validated,
      ndcFactor: input.ndcFactor,
      maxPercentRr: input.maxPercentRr,
      minKappa: input.minKappa,
      allowDerogation: input.allowDerogation ?? false,
      createdByUserId: actor.userId,
    });
    await recordAudit(tx, {
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      action: "msa.rule_set.created",
      entityType: "msa_rule_set",
      entityId: id,
      metadata: {
        code: input.code,
        version: input.version,
        validated: input.validated,
        provenance: input.provenance ?? "DÉMO — non normatives",
      },
    });
  });
  return { id };
}
export async function recordMsaStudy(
  db: DbExecutor,
  actor: Actor,
  input: {
    instrumentId: string;
    characteristicId?: string;
    projectId?: string;
    ruleSetId: string;
    kind: "anova" | "average_range" | "attribute" | "bias" | "linearity" | "stability";
    observations: unknown;
    rangeConstants?: { repeatability: number; reproducibility: number; partVariation: number };
  },
) {
  const instrument = await accessibleInstrument(
    db,
    actor,
    input.instrumentId,
    input.characteristicId,
    true,
    input.projectId,
  );
  if (instrument.status !== "active") throw new ServiceError("msa_instrument_withdrawn", 409);
  const [rules] = await db
    .select()
    .from(msaRuleSets)
    .where(and(eq(msaRuleSets.id, input.ruleSetId), eq(msaRuleSets.tenantId, actor.tenantId)))
    .limit(1);
  if (!rules) throw new ServiceError("msa_rule_set_not_found", 404);
  let projectId: string | null = null;
  if (input.characteristicId) {
    const characteristic = await assertCharacteristicScope(
      db,
      actor,
      input.characteristicId,
      instrument.siteId,
      true,
      input.projectId,
    );
    projectId = characteristic.projectId;
    if (characteristic.unit && characteristic.unit !== instrument.unit)
      throw new ServiceError("msa_unit_mismatch", 400);
  }
  const isAttribute = input.kind === "attribute";
  const isRepeatability = input.kind === "anova" || input.kind === "average_range";
  const isMsa04 = !isAttribute && !isRepeatability;
  // MSA-04 needs a canonical characteristic even for exploratory studies.
  if ((isMsa04 || rules.validated) && !input.characteristicId)
    throw new ServiceError("msa_characteristic_required", 400);
  let result:
    | ReturnType<typeof calculateAttributeAgreement>
    | ReturnType<typeof calculateVariableRr>
    | ReturnType<typeof calculateBias>
    | ReturnType<typeof calculateLinearity>
    | ReturnType<typeof calculateStability>;
  try {
    if (isAttribute) result = calculateAttributeAgreement(input.observations as AttributeTrial[]);
    else if (isRepeatability)
      result = calculateVariableRr({
        method: input.kind as "anova" | "average_range",
        ndcFactor: rules.ndcFactor,
        observations: input.observations as VariableObservation[],
        rangeConstants: input.rangeConstants,
      });
    else if (input.kind === "bias")
      result = calculateBias(input.observations as { reference: number; measurements: number[] });
    else if (input.kind === "linearity")
      result = calculateLinearity(
        input.observations as {
          references: { reference: number; measurements: number[] }[];
        },
      );
    else
      result = calculateStability(
        input.observations as { series: { at: string; measurements: number[] }[] },
      );
  } catch {
    throw new ServiceError("msa_invalid_study", 400);
  }
  const metric = isAttribute ? "kappa" : isRepeatability ? "percentRr" : "conclusion";
  const value = result[metric as keyof typeof result];
  // No bias/linearity/stability threshold is configured in this increment.
  const acceptable =
    isMsa04 || !rules.validated || value == null
      ? null
      : isAttribute
        ? Number(value) >= (rules.minKappa ?? Infinity)
        : Number(value) <= (rules.maxPercentRr ?? -Infinity);
  const id = randomUUID();
  await db.transaction(async (tx) => {
    await tx.insert(msaStudies).values({
      projectId,
      id,
      tenantId: actor.tenantId,
      instrumentId: instrument.id,
      characteristicId: input.characteristicId ?? null,
      ruleSetId: rules.id,
      kind: input.kind,
      inputs: {
        observations: input.observations,
        rangeConstants: input.rangeConstants ?? null,
      },
      result,
      acceptable,
      createdByUserId: actor.userId,
    });
    await recordAudit(tx, {
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      action: "msa.study.recorded",
      entityType: "msa_study",
      entityId: id,
      metadata: {
        projectId,
        instrumentId: instrument.id,
        characteristicId: input.characteristicId ?? null,
        ruleSetId: rules.id,
        ruleVersion: rules.version,
        kind: input.kind,
        acceptable,
      },
    });
  });
  return { id, result, acceptable, ruleVersion: rules.version };
}

/** The future SPC ingestion path must call this server-side gate; it does not persist measurements. */
export async function assessInstrumentForSpc(
  db: DbExecutor,
  actor: Actor,
  input: {
    instrumentId: string;
    characteristicId?: string;
    projectId?: string;
    at: Date;
  },
) {
  const instrument = await accessibleInstrument(
    db,
    actor,
    input.instrumentId,
    input.characteristicId,
    false,
    input.projectId,
  );
  const scope = input.characteristicId
    ? await scopedCharacteristic(db, actor, input.characteristicId, "msa:read", input.projectId)
    : null;
  const today = day(input.at),
    reasons: string[] = [];
  if (instrument.status !== "active") reasons.push("instrument_withdrawn");
  const [calibration] = await db
    .select()
    .from(msaCalibrations)
    .where(
      and(
        eq(msaCalibrations.tenantId, actor.tenantId),
        eq(msaCalibrations.instrumentId, instrument.id),
        lte(msaCalibrations.performedAt, today),
        lte(msaCalibrations.recordedAt, input.at),
      ),
    )
    .orderBy(desc(msaCalibrations.performedAt), desc(msaCalibrations.recordedAt))
    .limit(1);
  if (!calibration?.passed || calibration.dueAt <= today) reasons.push("calibration_invalid");
  const studies = await db
    .select({ study: msaStudies, rules: msaRuleSets, review: msaStudyReviews })
    .from(msaStudies)
    .innerJoin(msaRuleSets, eq(msaStudies.ruleSetId, msaRuleSets.id))
    .leftJoin(
      msaStudyReviews,
      and(
        eq(msaStudyReviews.tenantId, actor.tenantId),
        eq(msaStudyReviews.studyId, msaStudies.id),
        lte(msaStudyReviews.decidedAt, input.at),
      ),
    )
    .where(
      and(
        eq(msaStudies.tenantId, actor.tenantId),
        eq(msaRuleSets.tenantId, actor.tenantId),
        eq(msaStudies.instrumentId, instrument.id),
        scope ? eq(evidenceProject(msaStudies), scope.projectId) : undefined,
        inArray(msaStudies.kind, ["anova", "average_range", "attribute"]),
        lte(msaStudies.createdAt, input.at),
      ),
    )
    .orderBy(desc(msaStudies.createdAt), desc(msaStudies.id));
  const latest = studies.find(
    ({ study }) => study.characteristicId === (input.characteristicId ?? null),
  );
  if (
    !latest?.rules.validated ||
    latest.study.acceptable !== true ||
    latest.review?.decision === "rejected" ||
    !input.characteristicId
  )
    reasons.push("msa_unverified");
  const [derogation] = await db
    .select({ grant: msaDerogations, rules: msaRuleSets })
    .from(msaDerogations)
    .innerJoin(msaRuleSets, eq(msaDerogations.ruleSetId, msaRuleSets.id))
    .where(
      and(
        eq(msaDerogations.tenantId, actor.tenantId),
        eq(msaRuleSets.tenantId, actor.tenantId),
        eq(msaDerogations.instrumentId, instrument.id),
        lte(msaDerogations.grantedAt, input.at),
      ),
    )
    .orderBy(desc(msaDerogations.grantedAt))
    .limit(1);
  const exception =
    reasons.length > 0 &&
    !reasons.includes("instrument_withdrawn") &&
    latest?.review?.decision !== "rejected" &&
    !!derogation &&
    derogation.grant.expiresAt > input.at &&
    derogation.rules.validated &&
    derogation.rules.allowDerogation;
  return {
    allowed: reasons.length === 0 || exception,
    reasons,
    derogationId: exception ? derogation.grant.id : null,
    calibrationId: calibration?.id ?? null,
    studyId: latest?.study.id ?? null,
  };
}
export async function grantInstrumentDerogation(
  db: DbExecutor,
  actor: Actor,
  input: {
    instrumentId: string;
    ruleSetId?: string;
    reason: string;
    expiresAt: Date;
  },
) {
  assertPermission(actor, "msa:derogate");
  const instrument = await accessibleInstrument(db, actor, input.instrumentId);
  if (
    instrument.status !== "active" ||
    !input.ruleSetId ||
    Number.isNaN(input.expiresAt.getTime()) ||
    input.expiresAt <= new Date()
  )
    throw new ServiceError("msa_derogation_unavailable", 409);
  const [rules] = await db
    .select()
    .from(msaRuleSets)
    .where(and(eq(msaRuleSets.tenantId, actor.tenantId), eq(msaRuleSets.id, input.ruleSetId)))
    .limit(1);
  if (!rules?.validated || !rules.allowDerogation)
    throw new ServiceError("msa_derogation_unavailable", 409);
  const id = randomUUID(),
    reason = required(input.reason);
  await db.transaction(async (tx) => {
    await tx.insert(msaDerogations).values({
      id,
      tenantId: actor.tenantId,
      instrumentId: instrument.id,
      ruleSetId: rules.id,
      reason,
      expiresAt: input.expiresAt,
      grantedByUserId: actor.userId,
    });
    await recordAudit(tx, {
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      action: "msa.derogation.granted",
      entityType: "msa_derogation",
      entityId: id,
      metadata: {
        instrumentId: instrument.id,
        ruleSetId: rules.id,
        reason,
        expiresAt: input.expiresAt.toISOString(),
      },
    });
  });
  return { id };
}
