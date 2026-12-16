import { randomUUID } from "node:crypto";
import {
  characteristics,
  controlPlanLines,
  controlPlanRevisions,
  controlPlans,
  memberships,
  productRevisions,
  projectTeamMembers,
  type SpcChartKind,
  spcAlerts,
  spcAttributeSubgroups,
  spcCapabilityStudies,
  spcEvaluations,
  spcMeasurements,
  spcNotificationOutbox,
  spcReactionSteps,
  spcRuleSets,
  users,
} from "@qualichain/db/schema";
import {
  attributeCountKind,
  calculateAttributeChart,
  calculateCapability,
  calculateHistogram,
  calculateIndividuals,
  calculateNormality,
  calculateXbarR,
  calculateXbarS,
  evaluateSpcRules,
  type IndividualsConstants,
  isAttributeChartKind,
  type SpcRule,
  validXbarSConstants,
  type XbarRConstants,
  type XbarSConstants,
} from "@qualichain/quality";
import { and, asc, desc, eq, gte, inArray, isNull, lt, lte, or, sql } from "drizzle-orm";
import { assertProjectModulePermission, listApqpProjects } from "./apqp-services";
import { checkRule, pinRule } from "./customer-rules";
import { applicableRevision, scopedCharacteristic } from "./evidence-project";
import { accessibleInstrument, assessInstrumentForSpc } from "./msa-services";
import {
  type Actor,
  assertPermission,
  type DbExecutor,
  isUniqueViolation,
  recordAudit,
  ServiceError,
} from "./services";

type MeasurementSource = "manual" | "offline_sync" | "mobile" | "api";
type ReactionKind = "containment" | "investigation" | "corrective" | "verification" | "closure";
const SOURCES: MeasurementSource[] = ["manual", "offline_sync", "mobile", "api"];
const REACTIONS: ReactionKind[] = [
  "containment",
  "investigation",
  "corrective",
  "verification",
  "closure",
];

const required = (value: string | undefined, code: string) => {
  if (!value?.trim()) throw new ServiceError(code, 400);
  return value.trim();
};
const finite = (value: number, code: string) => {
  if (!Number.isFinite(value)) throw new ServiceError(code, 400);
  return value;
};
const asDate = (value: string | Date) => {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) throw new ServiceError("spc_invalid_date", 400);
  return date;
};
const measurementLimit = (value: number | undefined) => Math.min(Math.max(value ?? 200, 2), 1000);

async function accessibleCharacteristic(
  db: DbExecutor,
  actor: Actor,
  characteristicId: string,
  write: boolean | "quality:measure" | "quality:capability" = false,
  target?: string,
) {
  return scopedCharacteristic(
    db,
    actor,
    characteristicId,
    typeof write === "string" ? write : write ? "quality:write" : "quality:read",
    target,
  );
}

export async function measurementProject(db: DbExecutor, actor: Actor, characteristicId: string) {
  const { projectId } = await accessibleCharacteristic(
    db,
    actor,
    characteristicId,
    "quality:measure",
  );
  return { id: projectId };
}

async function verifyPlanLink(
  db: DbExecutor,
  actor: Actor,
  characteristic: { id: string; projectId: string },
  input: { controlPlanRevisionId?: string; controlPlanLineId?: string },
) {
  if (!input.controlPlanLineId && !input.controlPlanRevisionId) return;
  let revisionId = input.controlPlanRevisionId;
  if (input.controlPlanLineId) {
    const [line] = await db
      .select({
        id: controlPlanLines.id,
        revisionId: controlPlanLines.revisionId,
        characteristicId: controlPlanLines.characteristicId,
        projectId: controlPlans.projectId,
      })
      .from(controlPlanLines)
      .innerJoin(controlPlanRevisions, eq(controlPlanLines.revisionId, controlPlanRevisions.id))
      .innerJoin(controlPlans, eq(controlPlanRevisions.planId, controlPlans.id))
      .where(
        and(
          eq(controlPlanLines.tenantId, actor.tenantId),
          eq(controlPlanRevisions.tenantId, actor.tenantId),
          eq(controlPlans.tenantId, actor.tenantId),
          eq(controlPlanLines.id, input.controlPlanLineId),
        ),
      )
      .limit(1);
    if (
      !line ||
      line.characteristicId !== characteristic.id ||
      line.projectId !== characteristic.projectId
    )
      throw new ServiceError("spc_plan_line_mismatch", 400);
    if (revisionId && revisionId !== line.revisionId)
      throw new ServiceError("spc_plan_line_mismatch", 400);
    revisionId = line.revisionId;
  }
  if (revisionId) {
    const [revision] = await db
      .select({ id: controlPlanRevisions.id, projectId: controlPlans.projectId })
      .from(controlPlanRevisions)
      .innerJoin(controlPlans, eq(controlPlanRevisions.planId, controlPlans.id))
      .where(
        and(
          eq(controlPlanRevisions.tenantId, actor.tenantId),
          eq(controlPlans.tenantId, actor.tenantId),
          eq(controlPlanRevisions.id, revisionId),
        ),
      )
      .limit(1);
    if (!revision || revision.projectId !== characteristic.projectId)
      throw new ServiceError("spc_plan_revision_mismatch", 400);
  }
}

async function loadMeasurements(
  db: DbExecutor,
  actor: Actor,
  input: {
    projectId: string;
    characteristicId: string;
    instrumentId: string;
    from?: Date;
    to?: Date;
    limit?: number;
  },
) {
  const conditions = [
    eq(spcMeasurements.tenantId, actor.tenantId),
    eq(spcMeasurements.characteristicId, input.characteristicId),
    eq(spcMeasurements.projectId, input.projectId),
    eq(spcMeasurements.instrumentId, input.instrumentId),
  ];
  if (input.from) conditions.push(gte(spcMeasurements.measuredAt, input.from));
  if (input.to) conditions.push(lte(spcMeasurements.measuredAt, input.to));
  return db
    .select()
    .from(spcMeasurements)
    .where(and(...conditions))
    .orderBy(asc(spcMeasurements.measuredAt), asc(spcMeasurements.recordedAt))
    .limit(measurementLimit(input.limit));
}

export async function createSpcRuleSet(
  db: DbExecutor,
  actor: Actor,
  input: {
    requirementId?: string;
    code: string;
    version: number;
    chartKind: SpcChartKind;
    provenance?: string;
    validated: boolean;
    constants: Record<string, number>;
    rules: SpcRule[];
  },
) {
  assertPermission(actor, "quality:write");
  const binding = await pinRule(db, actor, "spc", input.requirementId);
  const provenance = input.provenance?.trim();
  if (
    (input.chartKind !== "xbar_r" &&
      input.chartKind !== "xbar_s" &&
      input.chartKind !== "individuals" &&
      !isAttributeChartKind(input.chartKind)) ||
    !Number.isInteger(input.version) ||
    input.version < 1 ||
    (input.validated && (!provenance || /DEMO|DÉMO/i.test(provenance))) ||
    !input.constants ||
    typeof input.constants !== "object" ||
    Array.isArray(input.constants) ||
    !Array.isArray(input.rules) ||
    input.rules.length === 0 ||
    input.rules.some((rule) => !rule.id?.trim() || !rule.kind)
  )
    throw new ServiceError("spc_invalid_rule_set", 400);
  const keys = input.chartKind === "xbar_r" ? ["a2", "d2", "d3", "d4"] : ["e2", "d2", "d3", "d4"];
  const invalidConstants = isAttributeChartKind(input.chartKind)
    ? !Number.isFinite(input.constants.sigmaMultiplier) ||
      (input.constants.sigmaMultiplier ?? 0) <= 0
    : input.chartKind === "xbar_s"
      ? !validXbarSConstants(input.constants)
      : keys.some((key) => !Number.isFinite(input.constants[key])) ||
        (input.constants.d2 ?? 0) <= 0 ||
        (input.constants.d3 ?? 0) < 0 ||
        (input.constants.d4 ?? 0) < (input.constants.d3 ?? 0);
  if (invalidConstants) throw new ServiceError("spc_invalid_rule_set", 400);
  try {
    evaluateSpcRules({
      values: [0, 1, 2],
      centerline: 0,
      sigma: 1,
      ucl: 3,
      lcl: -3,
      rules: input.rules,
    });
  } catch {
    throw new ServiceError("spc_invalid_rule_set", 400);
  }
  const id = randomUUID();
  await db.transaction(async (tx) => {
    await tx.insert(spcRuleSets).values({
      ...binding,
      id,
      tenantId: actor.tenantId,
      code: required(input.code, "spc_invalid_rule_set"),
      version: input.version,
      chartKind: input.chartKind,
      provenance: provenance || "DÉMO — non normatives",
      validated: input.validated,
      constants: input.constants,
      rules: input.rules,
      createdByUserId: actor.userId,
    });
    await recordAudit(tx, {
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      action: "spc.rule_set.created",
      entityType: "spc_rule_set",
      entityId: id,
      metadata: {
        ...binding,
        code: input.code,
        version: input.version,
        chartKind: input.chartKind,
        validated: input.validated,
        provenance: provenance || "DÉMO — non normatives",
      },
    });
  });
  return { id };
}

export async function listSpcRuleSets(db: DbExecutor, actor: Actor, projectId?: string) {
  if (projectId) await assertProjectModulePermission(db, actor, projectId, "quality:read");
  else assertPermission(actor, "quality:read");
  return db
    .select()
    .from(spcRuleSets)
    .where(eq(spcRuleSets.tenantId, actor.tenantId))
    .orderBy(asc(spcRuleSets.chartKind), asc(spcRuleSets.code), desc(spcRuleSets.version));
}

export async function ingestMeasurement(
  db: DbExecutor,
  actor: Actor,
  input: {
    characteristicId: string;
    projectId?: string;
    instrumentId: string;
    value: number;
    unit: string;
    precision: number;
    lot: string;
    measuredAt: string | Date;
    source?: MeasurementSource;
    deviceId?: string;
    clientMutationId: string;
    controlPlanRevisionId?: string;
    controlPlanLineId?: string;
    metadata?: Record<string, unknown>;
  },
) {
  const characteristic = await accessibleCharacteristic(
    db,
    actor,
    input.characteristicId,
    "quality:measure",
    input.projectId,
  );
  const instrument = await accessibleInstrument(
    db,
    actor,
    input.instrumentId,
    input.characteristicId,
    false,
    characteristic.projectId,
  );
  if (instrument.siteId !== characteristic.siteId) throw new ServiceError("spc_site_mismatch", 400);
  const unit = required(input.unit, "spc_unit_required");
  if (characteristic.unit && characteristic.unit !== unit)
    throw new ServiceError("spc_unit_mismatch", 400);
  if (instrument.unit !== unit) throw new ServiceError("spc_unit_mismatch", 400);
  const value = finite(input.value, "spc_invalid_value");
  const precision = finite(input.precision, "spc_invalid_precision");
  if (precision <= 0) throw new ServiceError("spc_invalid_precision", 400);
  const lot = required(input.lot, "spc_lot_required");
  const clientMutationId = required(input.clientMutationId, "spc_mutation_required");
  const measuredAt = asDate(input.measuredAt);
  if (
    !(await applicableRevision(
      db,
      actor,
      { id: characteristic.projectId, siteId: characteristic.siteId },
      characteristic.revisionId,
      measuredAt,
    ))
  )
    throw new ServiceError("revision_not_applicable", 409);
  const source = input.source ?? "manual";
  if (!SOURCES.includes(source)) throw new ServiceError("spc_invalid_source", 400);
  await verifyPlanLink(db, actor, characteristic, input);
  const [existing] = await db
    .select()
    .from(spcMeasurements)
    .where(
      and(
        eq(spcMeasurements.tenantId, actor.tenantId),
        eq(spcMeasurements.clientMutationId, clientMutationId),
      ),
    )
    .limit(1);
  if (existing) {
    const same =
      existing.projectId === characteristic.projectId &&
      existing.characteristicId === input.characteristicId &&
      existing.instrumentId === input.instrumentId &&
      existing.value === value &&
      existing.unit === unit &&
      existing.lot === lot &&
      existing.measuredAt.getTime() === measuredAt.getTime();
    if (!same) throw new ServiceError("spc_idempotency_conflict", 409);
    return { id: existing.id, duplicate: true };
  }
  const assessment = await assessInstrumentForSpc(db, actor, {
    instrumentId: input.instrumentId,
    characteristicId: input.characteristicId,
    at: measuredAt,
    projectId: characteristic.projectId,
  });
  if (!assessment.allowed) throw new ServiceError("spc_instrument_invalid", 409);
  const id = randomUUID();
  try {
    await db.transaction(async (tx) => {
      await tx.insert(spcMeasurements).values({
        id,
        tenantId: actor.tenantId,
        siteId: instrument.siteId,
        projectId: characteristic.projectId,
        characteristicId: input.characteristicId,
        instrumentId: input.instrumentId,
        controlPlanRevisionId: input.controlPlanRevisionId ?? null,
        controlPlanLineId: input.controlPlanLineId ?? null,
        lot,
        value,
        unit,
        precision,
        source,
        deviceId: input.deviceId?.trim() || null,
        clientMutationId,
        measuredAt,
        recordedByUserId: actor.userId,
        metadata: input.metadata ?? {},
      });
      await recordAudit(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        action: "spc.measurement.recorded",
        entityType: "spc_measurement",
        entityId: id,
        metadata: {
          characteristicId: input.characteristicId,
          instrumentId: input.instrumentId,
          clientMutationId,
          source,
          value,
          unit,
        },
      });
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      const [row] = await db
        .select()
        .from(spcMeasurements)
        .where(
          and(
            eq(spcMeasurements.tenantId, actor.tenantId),
            eq(spcMeasurements.clientMutationId, clientMutationId),
          ),
        )
        .limit(1);
      if (
        row &&
        row.projectId === characteristic.projectId &&
        row.characteristicId === input.characteristicId &&
        row.instrumentId === input.instrumentId &&
        row.lot === lot &&
        row.value === value &&
        row.unit === unit &&
        row.measuredAt.getTime() === measuredAt.getTime()
      )
        return { id: row.id, duplicate: true };
      throw new ServiceError("spc_idempotency_conflict", 409);
    }
    throw error;
  }
  return { id, duplicate: false };
}

export async function ingestAttributeSubgroup(
  db: DbExecutor,
  actor: Actor,
  input: {
    characteristicId: string;
    instrumentId: string;
    countKind: "nonconforming" | "nonconformities";
    count: number;
    sampleSize: number;
    lot: string;
    clientMutationId: string;
    measuredAt: string | Date;
  },
) {
  const characteristic = await accessibleCharacteristic(
    db,
    actor,
    input.characteristicId,
    "quality:measure",
  );
  const siteId = characteristic.siteId;
  if (!siteId) throw new ServiceError("spc_site_mismatch", 400);
  const { count, sampleSize, countKind } = input;
  const measuredAt = asDate(input.measuredAt);
  const lot = required(input.lot, "spc_lot_required");
  const clientMutationId = required(input.clientMutationId, "spc_mutation_required");
  if (
    !["nonconforming", "nonconformities"].includes(countKind) ||
    !Number.isInteger(count) ||
    count < 0 ||
    count > 2147483647 ||
    !Number.isInteger(sampleSize) ||
    sampleSize < 1 ||
    sampleSize > 2147483647 ||
    (countKind === "nonconforming" && count > sampleSize) ||
    lot.length > 120 ||
    clientMutationId.length > 120
  )
    throw new ServiceError("spc_invalid_attribute_subgroup", 400);
  const match = and(
    eq(spcAttributeSubgroups.tenantId, actor.tenantId),
    eq(spcAttributeSubgroups.clientMutationId, clientMutationId),
  );
  const data = {
    characteristicId: characteristic.id,
    siteId,
    projectId: characteristic.projectId,
    instrumentId: input.instrumentId,
    countKind,
    count,
    sampleSize,
    lot,
    clientMutationId,
    measuredAt,
  };
  function existingResult(row: typeof spcAttributeSubgroups.$inferSelect) {
    if (
      row.characteristicId !== data.characteristicId ||
      row.instrumentId !== data.instrumentId ||
      row.countKind !== countKind ||
      row.count !== count ||
      row.sampleSize !== sampleSize ||
      row.lot !== lot ||
      row.measuredAt.getTime() !== measuredAt.getTime()
    )
      throw new ServiceError("spc_idempotency_conflict", 409);
    return { id: row.id, duplicate: true };
  }
  const [existing] = await db.select().from(spcAttributeSubgroups).where(match);
  if (existing) return existingResult(existing);
  const id = randomUUID();
  return db.transaction(async (tx) => {
    const assessment = await assessInstrumentForSpc(tx, actor, {
      instrumentId: data.instrumentId,
      characteristicId: data.characteristicId,
      at: measuredAt,
    });
    if (!assessment.allowed) throw new ServiceError("spc_instrument_invalid", 409);
    const [written] = await tx
      .insert(spcAttributeSubgroups)
      .values({ ...data, id, tenantId: actor.tenantId, recordedByUserId: actor.userId })
      .onConflictDoNothing({
        target: [spcAttributeSubgroups.tenantId, spcAttributeSubgroups.clientMutationId],
      })
      .returning({ id: spcAttributeSubgroups.id });
    if (!written) {
      const [concurrent] = await tx.select().from(spcAttributeSubgroups).where(match);
      if (!concurrent) throw new ServiceError("spc_idempotency_conflict", 409);
      return existingResult(concurrent);
    }
    await recordAudit(tx, {
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      action: "spc.attribute_subgroup.recorded",
      entityType: "spc_attribute_subgroup",
      entityId: id,
      metadata: {
        ...data,
        measuredAt: measuredAt.toISOString(),
        derogationId: assessment.derogationId,
      },
    });
    return { id, duplicate: false };
  });
}

export async function listAttributeSubgroups(
  db: DbExecutor,
  actor: Actor,
  input: {
    characteristicId: string;
    instrumentId?: string;
    countKind?: typeof spcAttributeSubgroups.$inferSelect.countKind;
    from?: string | Date;
    to?: string | Date;
    limit?: number;
  },
) {
  const characteristic = await accessibleCharacteristic(db, actor, input.characteristicId);
  return db
    .select()
    .from(spcAttributeSubgroups)
    .where(
      and(
        eq(spcAttributeSubgroups.tenantId, actor.tenantId),
        eq(spcAttributeSubgroups.projectId, characteristic.projectId),
        eq(spcAttributeSubgroups.characteristicId, input.characteristicId),
        input.instrumentId ? eq(spcAttributeSubgroups.instrumentId, input.instrumentId) : undefined,
        input.countKind ? eq(spcAttributeSubgroups.countKind, input.countKind) : undefined,
        input.from ? gte(spcAttributeSubgroups.measuredAt, asDate(input.from)) : undefined,
        input.to ? lte(spcAttributeSubgroups.measuredAt, asDate(input.to)) : undefined,
      ),
    )
    .orderBy(
      asc(spcAttributeSubgroups.measuredAt),
      asc(spcAttributeSubgroups.recordedAt),
      asc(spcAttributeSubgroups.id),
    )
    .limit(measurementLimit(input.limit));
}

export async function listMeasurements(
  db: DbExecutor,
  actor: Actor,
  input: {
    characteristicId: string;
    instrumentId?: string;
    from?: string | Date;
    to?: string | Date;
    limit?: number;
  },
) {
  const scope = await accessibleCharacteristic(db, actor, input.characteristicId);
  const conditions = [
    eq(spcMeasurements.projectId, scope.projectId),
    eq(spcMeasurements.tenantId, actor.tenantId),
    eq(spcMeasurements.characteristicId, input.characteristicId),
  ];
  if (input.instrumentId) {
    await accessibleInstrument(db, actor, input.instrumentId, input.characteristicId);
    conditions.push(eq(spcMeasurements.instrumentId, input.instrumentId));
  }
  if (input.from) conditions.push(gte(spcMeasurements.measuredAt, asDate(input.from)));
  if (input.to) conditions.push(lte(spcMeasurements.measuredAt, asDate(input.to)));
  return db
    .select()
    .from(spcMeasurements)
    .where(and(...conditions))
    .orderBy(asc(spcMeasurements.measuredAt), asc(spcMeasurements.recordedAt))
    .limit(measurementLimit(input.limit));
}

export async function evaluateChart(
  db: DbExecutor,
  actor: Actor,
  input: {
    characteristicId: string;
    instrumentId: string;
    ruleSetId: string;
    from?: string | Date;
    to?: string | Date;
    limit?: number;
    subgroupSize?: number;
    createAlerts?: boolean;
    ownerId?: string;
  },
) {
  const characteristic = await accessibleCharacteristic(db, actor, input.characteristicId, true);
  if (
    input.ownerId &&
    !(await alertCandidates(db, actor, characteristic.projectId)).some(
      (p) => p.id === input.ownerId,
    )
  )
    throw new ServiceError("forbidden", 403);
  const instrument = await accessibleInstrument(
    db,
    actor,
    input.instrumentId,
    input.characteristicId,
  );
  if (instrument.siteId !== characteristic.siteId) throw new ServiceError("spc_site_mismatch", 400);
  const [ruleSet] = await db
    .select()
    .from(spcRuleSets)
    .where(and(eq(spcRuleSets.tenantId, actor.tenantId), eq(spcRuleSets.id, input.ruleSetId)))
    .limit(1);
  if (!ruleSet) throw new ServiceError("spc_rule_set_not_found", 404);
  await checkRule(db, actor, ruleSet.requirementId, characteristic.revisionId);
  const attributeKind = isAttributeChartKind(ruleSet.chartKind) ? ruleSet.chartKind : null;
  const bounds = {
    projectId: characteristic.projectId,
    characteristicId: input.characteristicId,
    instrumentId: input.instrumentId,
    from: input.from ? asDate(input.from) : undefined,
    to: input.to ? asDate(input.to) : undefined,
    limit: input.limit,
  };
  const rows = attributeKind ? [] : await loadMeasurements(db, actor, bounds);
  const counts = attributeKind
    ? await listAttributeSubgroups(db, actor, {
        ...bounds,
        countKind: attributeCountKind(attributeKind),
      })
    : [];
  const rawRows = attributeKind ? counts : rows;
  if (rawRows.length < 2) throw new ServiceError("spc_insufficient_measurements", 400);
  let chart:
    | ReturnType<typeof calculateXbarR>
    | ReturnType<typeof calculateXbarS>
    | ReturnType<typeof calculateIndividuals>
    | ReturnType<typeof calculateAttributeChart>;
  let subgroupSize = input.subgroupSize;
  if (attributeKind) {
    if (subgroupSize !== undefined) throw new ServiceError("spc_invalid_attribute_subgroup", 400);
    try {
      chart = calculateAttributeChart({
        kind: attributeKind,
        subgroups: counts,
        sigmaMultiplier: ruleSet.constants.sigmaMultiplier ?? 0,
      });
    } catch {
      throw new ServiceError("spc_invalid_attribute_subgroup", 400);
    }
  } else if (ruleSet.chartKind !== "individuals") {
    let sConstants: XbarSConstants | undefined;
    if (ruleSet.chartKind === "xbar_s") {
      if (
        !validXbarSConstants(ruleSet.constants) ||
        (subgroupSize !== undefined && subgroupSize !== ruleSet.constants.subgroupSize)
      )
        throw new ServiceError("spc_invalid_subgroup", 400);
      sConstants = ruleSet.constants;
      subgroupSize = sConstants.subgroupSize;
    }
    if (!subgroupSize || !Number.isInteger(subgroupSize) || subgroupSize < 2)
      throw new ServiceError("spc_invalid_subgroup", 400);
    if (rows.length < subgroupSize * 2)
      throw new ServiceError("spc_insufficient_measurements", 400);
    const subgroups: number[][] = [];
    for (let index = 0; index + subgroupSize <= rows.length; index += subgroupSize)
      subgroups.push(rows.slice(index, index + subgroupSize).map((row) => row.value));
    try {
      chart = sConstants
        ? calculateXbarS({ subgroups, constants: sConstants })
        : calculateXbarR({ subgroups, constants: ruleSet.constants as XbarRConstants });
    } catch {
      throw new ServiceError("spc_invalid_chart", 400);
    }
  } else {
    try {
      chart = calculateIndividuals({
        values: rows.map((row) => row.value),
        constants: ruleSet.constants as IndividualsConstants,
      });
    } catch {
      throw new ServiceError("spc_invalid_chart", 400);
    }
  }
  type ChartSignal = ReturnType<typeof evaluateSpcRules>["signals"][number] & {
    component: "primary" | "dispersion";
  };
  let signals: ChartSignal[];
  try {
    const evaluation =
      "pooledRate" in chart
        ? evaluateSpcRules({
            values: chart.points.map((point) => point.standardized),
            centerline: 0,
            sigma: 1,
            ucl: chart.constants.sigmaMultiplier,
            lcl: -chart.constants.sigmaMultiplier,
            rules: ruleSet.rules,
          })
        : evaluateSpcRules({
            values: chart.points.map((point) => point.value),
            centerline: chart.centerline,
            sigma: chart.method === "xbar_s" ? chart.meanSigma : chart.sigma,
            ucl: chart.ucl,
            lcl: chart.lcl,
            rules: ruleSet.rules as SpcRule[],
          });
    signals = evaluation.signals.map((signal) => ({ ...signal, component: "primary" }));
    if ("secondary" in chart) {
      const points = chart.points.flatMap((point) => {
        const value =
          "range" in point
            ? point.range
            : "standardDeviation" in point
              ? point.standardDeviation
              : point.movingRange;
        return value == null ? [] : [{ index: point.index, value }];
      });
      const { ucl, lcl, centerline } = chart.secondary;
      if (points.length && ucl != null && lcl != null) {
        const secondary = evaluateSpcRules({
          values: points.map((point) => point.value),
          centerline,
          sigma: 0,
          ucl,
          lcl,
          rules: ruleSet.rules.filter((rule) => rule.kind === "beyond_limits"),
        });
        signals.push(
          ...secondary.signals.map(
            (signal): ChartSignal => ({
              ...signal,
              indices: signal.indices.flatMap((index) => points[index]?.index ?? []),
              component: "dispersion",
            }),
          ),
        );
      }
    }
  } catch {
    throw new ServiceError("spc_invalid_rules", 400);
  }
  const id = randomUUID();
  const alerts: { id: string; signalKey: string }[] = [];
  await db.transaction(async (tx) => {
    await tx.insert(spcEvaluations).values({
      id,
      tenantId: actor.tenantId,
      characteristicId: input.characteristicId,
      instrumentId: input.instrumentId,
      ruleSetId: ruleSet.id,
      chartKind: ruleSet.chartKind,
      inputs: {
        measurementIds: rows.map((row) => row.id),
        ...(attributeKind ? { attributeSubgroupIds: counts.map((row) => row.id) } : {}),
        from: input.from ? asDate(input.from).toISOString() : null,
        to: input.to ? asDate(input.to).toISOString() : null,
        subgroupSize: subgroupSize ?? null,
      },
      result: { chart, signals },
      ruleValidated: ruleSet.validated,
      createdByUserId: actor.userId,
    });
    if (input.createAlerts !== false) {
      for (const signal of signals) {
        const groupSize =
          chart.method === "xbar_s" || chart.method === "xbar_r" ? (subgroupSize ?? 1) : 1;
        const ids = signal.indices.flatMap((index) => {
          if (chart.method === "individuals" && signal.component === "dispersion") {
            return rawRows.slice(Math.max(0, index - 1), index + 1).map((row) => row.id);
          }
          return rawRows.slice(index * groupSize, (index + 1) * groupSize).map((row) => row.id);
        });
        const suffix = signal.component === "dispersion" ? ":dispersion" : "";
        const signalKey = `${signal.ruleId}:${ids.join(",")}${suffix}`;
        const alertId = randomUUID();
        const inserted = await tx
          .insert(spcAlerts)
          .values({
            id: alertId,
            ownerId: input.ownerId,
            tenantId: actor.tenantId,
            evaluationId: id,
            characteristicId: input.characteristicId,
            instrumentId: input.instrumentId,
            ruleSetId: ruleSet.id,
            ruleId: signal.ruleId,
            ruleKind: signal.kind,
            signalKey,
          })
          .onConflictDoNothing()
          .returning({ id: spcAlerts.id });
        if (inserted.length > 0) {
          alerts.push({ id: alertId, signalKey });
          await tx.insert(spcNotificationOutbox).values({
            id: randomUUID(),
            tenantId: actor.tenantId,
            alertId,
            payload: {
              alertId,
              characteristicId: input.characteristicId,
              instrumentId: input.instrumentId,
              ruleKind: signal.kind,
              component: signal.component,
              signalKey,
            },
            status: "pending",
          });
        }
      }
    }
    await recordAudit(tx, {
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      action: "spc.chart.evaluated",
      entityType: "spc_evaluation",
      entityId: id,
      metadata: {
        characteristicId: input.characteristicId,
        instrumentId: input.instrumentId,
        ruleSetId: ruleSet.id,
        ruleVersion: ruleSet.version,
        requirementId: ruleSet.requirementId,
        classificationIds: ruleSet.classificationIds,
        ruleValidated: ruleSet.validated,
        signalCount: signals.length,
        alertCount: alerts.length,
        ownerId: input.ownerId ?? null,
      },
    });
  });
  if (input.ownerId && alerts.length)
    await deliverAlerts(
      db,
      actor,
      alerts.map((a) => a.id),
      input.ownerId,
    );
  return {
    id,
    chart,
    signals,
    alerts,
    ruleValidated: ruleSet.validated,
  };
}

export async function recordCapabilityStudy(
  db: DbExecutor,
  actor: Actor,
  input: {
    characteristicId: string;
    projectId?: string;
    instrumentId: string;
    ruleSetId?: string;
    from?: string | Date;
    to?: string | Date;
    limit?: number;
    lowerSpec?: number;
    upperSpec?: number;
    d2: number;
  },
) {
  const characteristic = await accessibleCharacteristic(
    db,
    actor,
    input.characteristicId,
    "quality:capability",
    input.projectId,
  );
  const instrument = await accessibleInstrument(
    db,
    actor,
    input.instrumentId,
    input.characteristicId,
    false,
    characteristic.projectId,
  );
  if (instrument.siteId !== characteristic.siteId) throw new ServiceError("spc_site_mismatch", 400);
  if (input.ruleSetId) {
    const [ruleSet] = await db
      .select({ id: spcRuleSets.id, requirementId: spcRuleSets.requirementId })
      .from(spcRuleSets)
      .where(and(eq(spcRuleSets.tenantId, actor.tenantId), eq(spcRuleSets.id, input.ruleSetId)))
      .limit(1);
    if (!ruleSet) throw new ServiceError("spc_rule_set_not_found", 404);
    await checkRule(db, actor, ruleSet.requirementId, characteristic.revisionId);
  }
  const rows = await loadMeasurements(db, actor, {
    projectId: characteristic.projectId,
    characteristicId: input.characteristicId,
    instrumentId: input.instrumentId,
    from: input.from ? asDate(input.from) : undefined,
    to: input.to ? asDate(input.to) : undefined,
    limit: input.limit,
  });
  if (rows.length < 2) throw new ServiceError("spc_insufficient_measurements", 400);
  const values = rows.map((row) => row.value);
  const movingRanges = values
    .slice(1)
    .map((value, index) => Math.abs(value - (values[index] ?? value)));
  const mrBar = movingRanges.reduce((sum, value) => sum + value, 0) / movingRanges.length;
  const d2 = finite(input.d2, "spc_invalid_constant");
  if (d2 <= 0 || mrBar === 0) throw new ServiceError("spc_capability_unavailable", 409);
  let result: ReturnType<typeof calculateCapability>;
  let normality: ReturnType<typeof calculateNormality>;
  try {
    result = calculateCapability({
      values,
      lowerSpec: input.lowerSpec ?? characteristic.lowerLimit ?? undefined,
      upperSpec: input.upperSpec ?? characteristic.upperLimit ?? undefined,
      sigmaWithin: mrBar / d2,
    });
    normality = calculateNormality({ values });
  } catch {
    throw new ServiceError("spc_capability_unavailable", 409);
  }
  const id = randomUUID();
  await db.transaction(async (tx) => {
    await tx.insert(spcCapabilityStudies).values({
      projectId: characteristic.projectId,
      id,
      tenantId: actor.tenantId,
      characteristicId: input.characteristicId,
      instrumentId: input.instrumentId,
      ruleSetId: input.ruleSetId ?? null,
      inputs: {
        measurementIds: rows.map((row) => row.id),
        lowerSpec: input.lowerSpec ?? characteristic.lowerLimit ?? null,
        upperSpec: input.upperSpec ?? characteristic.upperLimit ?? null,
        d2,
      },
      result: { capability: result, normality, histogram: calculateHistogram(values) },
      createdByUserId: actor.userId,
    });
    await recordAudit(tx, {
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      action: "spc.capability.recorded",
      entityType: "spc_capability_study",
      entityId: id,
      metadata: {
        projectId: characteristic.projectId,
        ruleSetId: input.ruleSetId ?? null,
        characteristicId: input.characteristicId,
        instrumentId: input.instrumentId,
        sampleSize: result.sampleSize,
      },
    });
  });
  return { id, result, normality };
}

export async function listAlerts(
  db: DbExecutor,
  actor: Actor,
  input?: { status?: "open" | "closed"; characteristicId?: string },
) {
  const conditions = [eq(spcAlerts.tenantId, actor.tenantId)];
  if (input?.characteristicId) {
    await accessibleCharacteristic(db, actor, input.characteristicId);
    conditions.push(eq(spcAlerts.characteristicId, input.characteristicId));
  } else {
    const projectIds = (await listApqpProjects(db, actor, "quality:read")).map(({ id }) => id);
    if (!projectIds.length) return [];
    const visibleCharacteristics = db
      .select({ id: characteristics.id })
      .from(characteristics)
      .innerJoin(
        productRevisions,
        and(
          eq(productRevisions.id, characteristics.productRevisionId),
          eq(productRevisions.tenantId, actor.tenantId),
        ),
      )
      .where(
        and(
          eq(characteristics.tenantId, actor.tenantId),
          inArray(productRevisions.projectId, projectIds),
        ),
      );
    conditions.push(inArray(spcAlerts.characteristicId, visibleCharacteristics));
  }
  if (input?.status) conditions.push(eq(spcAlerts.status, input.status));
  return db
    .select()
    .from(spcAlerts)
    .where(and(...conditions))
    .orderBy(desc(spcAlerts.openedAt));
}

export async function listReactionSteps(db: DbExecutor, actor: Actor, alertId: string) {
  const [alert] = await db
    .select()
    .from(spcAlerts)
    .where(and(eq(spcAlerts.tenantId, actor.tenantId), eq(spcAlerts.id, alertId)))
    .limit(1);
  if (!alert) throw new ServiceError("spc_alert_not_found", 404);
  await accessibleCharacteristic(db, actor, alert.characteristicId);
  return db
    .select()
    .from(spcReactionSteps)
    .where(
      and(eq(spcReactionSteps.tenantId, actor.tenantId), eq(spcReactionSteps.alertId, alertId)),
    )
    .orderBy(asc(spcReactionSteps.createdAt));
}

export async function addReactionStep(
  db: DbExecutor,
  actor: Actor,
  input: { alertId: string; kind: ReactionKind; notes: string },
) {
  if (!REACTIONS.includes(input.kind)) throw new ServiceError("spc_invalid_reaction", 400);
  const notes = required(input.notes, "spc_reaction_notes_required");
  const id = randomUUID();
  await db.transaction(async (tx) => {
    const [alert] = await tx
      .select()
      .from(spcAlerts)
      .where(and(eq(spcAlerts.tenantId, actor.tenantId), eq(spcAlerts.id, input.alertId)))
      .for("update");
    if (!alert) throw new ServiceError("spc_alert_not_found", 404);
    await accessibleCharacteristic(tx, actor, alert.characteristicId, true);
    if (alert.status === "closed") throw new ServiceError("spc_alert_closed", 409);
    if (input.kind === "closure") {
      const [previous] = await tx
        .select({ kind: spcReactionSteps.kind })
        .from(spcReactionSteps)
        .where(
          and(
            eq(spcReactionSteps.tenantId, actor.tenantId),
            eq(spcReactionSteps.alertId, alert.id),
            inArray(spcReactionSteps.kind, [
              "containment",
              "investigation",
              "corrective",
              "verification",
            ]),
          ),
        )
        .orderBy(desc(spcReactionSteps.createdAt), desc(spcReactionSteps.id))
        .limit(1);
      if (previous?.kind !== "verification")
        throw new ServiceError("spc_reaction_verification_required", 409);
    }
    await tx.insert(spcReactionSteps).values({
      id,
      tenantId: actor.tenantId,
      alertId: alert.id,
      kind: input.kind,
      notes,
      actorUserId: actor.userId,
    });
    if (input.kind === "closure")
      await tx
        .update(spcAlerts)
        .set({ status: "closed", closedAt: new Date(), closedByUserId: actor.userId })
        .where(and(eq(spcAlerts.id, alert.id), eq(spcAlerts.tenantId, actor.tenantId)));
    await recordAudit(tx, {
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      action: "spc.reaction.recorded",
      entityType: "spc_alert",
      entityId: alert.id,
      metadata: { kind: input.kind, closed: input.kind === "closure" },
    });
  });
  return { id, closed: input.kind === "closure" };
}

export async function alertCandidates(db: DbExecutor, actor: Actor, projectId: string) {
  const project = await assertProjectModulePermission(db, actor, projectId, "quality:write");
  const people = await db
    .select({
      id: users.id,
      name: users.displayName,
      role: memberships.role,
      siteId: memberships.siteId,
    })
    .from(projectTeamMembers)
    .innerJoin(
      memberships,
      and(
        eq(memberships.id, projectTeamMembers.membershipId),
        eq(memberships.tenantId, actor.tenantId),
      ),
    )
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(
      and(
        eq(projectTeamMembers.tenantId, actor.tenantId),
        eq(projectTeamMembers.projectId, project.id),
        eq(memberships.status, "active"),
        eq(memberships.scopeEnabled, true),
        eq(memberships.industrialAccess, true),
        eq(users.isActive, true),
        eq(users.platformAdmin, false),
      ),
    );
  const result = new Map<string, { id: string; name: string }>();
  for (const p of people) {
    if (p.siteId && p.siteId !== project.siteId) continue;
    try {
      await assertProjectModulePermission(
        db,
        { userId: p.id, tenantId: actor.tenantId, role: p.role, siteId: p.siteId },
        projectId,
        "quality:write",
      );
      result.set(p.id, { id: p.id, name: p.name });
    } catch (e) {
      if (!(e instanceof ServiceError && [403, 404].includes(e.status))) throw e;
    }
  }
  return [...result.values()];
}

export async function deliverAlerts(db: DbExecutor, actor: Actor, ids: string[], ownerId: string) {
  const lease = randomUUID();
  const jobs = await db.transaction(async (tx) => {
    const rows = await tx
      .select()
      .from(spcAlerts)
      .where(and(eq(spcAlerts.tenantId, actor.tenantId), inArray(spcAlerts.id, ids)))
      .orderBy(asc(spcAlerts.id))
      .for("update");
    const first = rows[0];
    if (
      !first ||
      rows.length !== ids.length ||
      rows.some((r) => r.characteristicId !== first.characteristicId || r.status !== "open")
    )
      throw new ServiceError("spc_alert_closed", 409);
    const { projectId } = await accessibleCharacteristic(tx, actor, first.characteristicId, true);
    if (!(await alertCandidates(tx, actor, projectId)).some((p) => p.id === ownerId))
      throw new ServiceError("forbidden", 403);
    const jobs = [];
    for (const alert of rows) {
      const [job] = await tx
        .update(spcNotificationOutbox)
        .set({
          recipientId: ownerId,
          lease,
          leaseUntil: new Date(Date.now() + 120000),
          attempts: sql`${spcNotificationOutbox.attempts}+1`,
          status: "pending",
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(spcNotificationOutbox.tenantId, actor.tenantId),
            eq(spcNotificationOutbox.alertId, alert.id),
            or(
              isNull(spcNotificationOutbox.lease),
              lt(spcNotificationOutbox.leaseUntil, new Date()),
            ),
            or(
              isNull(spcNotificationOutbox.recipientId),
              sql`${spcNotificationOutbox.recipientId} <> ${ownerId}`,
              inArray(spcNotificationOutbox.status, ["pending", "failed"]),
            ),
          ),
        )
        .returning({ id: spcNotificationOutbox.id });
      if (!job) continue;
      jobs.push(job.id);
      await tx
        .update(spcAlerts)
        .set({ ownerId })
        .where(and(eq(spcAlerts.id, alert.id), eq(spcAlerts.tenantId, actor.tenantId)));
      await recordAudit(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        action: "spc.alert.assigned",
        entityType: "spc_alert",
        entityId: alert.id,
        metadata: { ownerId, previous: alert.ownerId, projectId },
      });
    }
    return jobs;
  });
  if (!jobs.length) return "unchanged";
  const [user] = await db
    .select({ email: users.email, locale: users.locale })
    .from(users)
    .where(and(eq(users.id, ownerId), eq(users.isActive, true)));
  const { sendGovernanceMail } = await import("./governance-mail");
  const result = user
    ? await sendGovernanceMail({
        kind: "spc_alert",
        to: user.email,
        locale: user.locale === "en" ? "en" : "fr",
      })
    : "failed";
  await db
    .update(spcNotificationOutbox)
    .set({
      status: result === "failed" ? "failed" : "delivered",
      lease: null,
      leaseUntil: null,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(spcNotificationOutbox.tenantId, actor.tenantId),
        eq(spcNotificationOutbox.lease, lease),
        inArray(spcNotificationOutbox.id, jobs),
      ),
    );
  return result;
}
