import { randomUUID } from "node:crypto";
import {
  characteristics,
  msaInstruments,
  productRevisions,
  projects,
  spcChartAnnotations,
  spcMeasurements,
  users,
} from "@qualichain/db/schema";
import { and, asc, eq, gte, lte } from "drizzle-orm";
import { assertProjectModulePermission } from "./apqp-services";
import { type Actor, type DbExecutor, recordAudit, ServiceError } from "./services";

export const ANNOTATION_KINDS = ["lot", "tool", "adjustment", "other"] as const;
export type AnnotationKind = (typeof ANNOTATION_KINDS)[number];

const required = (value: string | undefined, code: string) => {
  if (!value?.trim()) throw new ServiceError(code, 400);
  return value.trim();
};
const asDate = (value: string | Date) => {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) throw new ServiceError("spc_invalid_date", 400);
  return date;
};
const annotationKind = (value: string): AnnotationKind => {
  if (!(ANNOTATION_KINDS as readonly string[]).includes(value))
    throw new ServiceError("spc_invalid_annotation_kind", 400);
  return value as AnnotationKind;
};

async function accessibleCharacteristic(
  db: DbExecutor,
  actor: Actor,
  characteristicId: string,
  write = false,
) {
  const [found] = await db
    .select({
      id: characteristics.id,
      projectId: productRevisions.projectId,
      siteId: projects.siteId,
    })
    .from(characteristics)
    .innerJoin(productRevisions, eq(characteristics.productRevisionId, productRevisions.id))
    .innerJoin(projects, eq(productRevisions.projectId, projects.id))
    .where(
      and(
        eq(characteristics.tenantId, actor.tenantId),
        eq(productRevisions.tenantId, actor.tenantId),
        eq(projects.tenantId, actor.tenantId),
        eq(characteristics.id, characteristicId),
      ),
    )
    .limit(1);
  if (!found?.projectId) throw new ServiceError("spc_characteristic_not_found", 404);
  if (actor.siteId && found.siteId !== actor.siteId)
    throw new ServiceError("spc_characteristic_not_found", 404);
  await assertProjectModulePermission(
    db,
    actor,
    found.projectId,
    write ? "quality:write" : "quality:read",
  );
  return { ...found, projectId: found.projectId };
}

/**
 * SPC-06: append an annotation to a chart. It references a measurement and/or a
 * date and never updates the raw measurement.
 */
export async function createAnnotation(
  db: DbExecutor,
  actor: Actor,
  input: {
    characteristicId: string;
    instrumentId?: string;
    measurementId?: string;
    kind: string;
    label: string;
    notes?: string;
    annotatedAt: string | Date;
  },
) {
  const characteristic = await accessibleCharacteristic(db, actor, input.characteristicId, true);
  const kind = annotationKind(input.kind);
  const label = required(input.label, "spc_annotation_label_required");
  const annotatedAt = asDate(input.annotatedAt);
  const notes = input.notes?.trim() || null;
  let measurementInstrumentId: string | null = null;
  if (input.measurementId) {
    const [measurement] = await db
      .select({
        id: spcMeasurements.id,
        characteristicId: spcMeasurements.characteristicId,
        instrumentId: spcMeasurements.instrumentId,
      })
      .from(spcMeasurements)
      .where(
        and(
          eq(spcMeasurements.tenantId, actor.tenantId),
          eq(spcMeasurements.id, input.measurementId),
          eq(spcMeasurements.projectId, characteristic.projectId),
        ),
      )
      .limit(1);
    if (!measurement || measurement.characteristicId !== input.characteristicId)
      throw new ServiceError("spc_annotation_measurement_mismatch", 400);
    measurementInstrumentId = measurement.instrumentId;
  }
  const instrumentId = input.instrumentId ?? measurementInstrumentId;
  if (instrumentId) {
    const [instrument] = await db
      .select({ id: msaInstruments.id, siteId: msaInstruments.siteId })
      .from(msaInstruments)
      .where(and(eq(msaInstruments.tenantId, actor.tenantId), eq(msaInstruments.id, instrumentId)))
      .limit(1);
    if (!instrument) throw new ServiceError("msa_instrument_not_found", 404);
    if (instrument.siteId !== characteristic.siteId)
      throw new ServiceError("spc_site_mismatch", 400);
  }
  const id = randomUUID();
  await db.transaction(async (tx) => {
    await tx.insert(spcChartAnnotations).values({
      id,
      tenantId: actor.tenantId,
      characteristicId: input.characteristicId,
      instrumentId: instrumentId ?? null,
      measurementId: input.measurementId ?? null,
      kind,
      label,
      notes,
      annotatedAt,
      actorUserId: actor.userId,
    });
    await recordAudit(tx, {
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      action: "spc.annotation.created",
      entityType: "spc_chart_annotation",
      entityId: id,
      metadata: {
        characteristicId: input.characteristicId,
        instrumentId: instrumentId ?? null,
        measurementId: input.measurementId ?? null,
        kind,
        label,
        annotatedAt: annotatedAt.toISOString(),
      },
    });
  });
  return { id };
}

export async function listAnnotations(
  db: DbExecutor,
  actor: Actor,
  input: {
    characteristicId: string;
    instrumentId?: string;
    kind?: string;
    from?: string | Date;
    to?: string | Date;
    limit?: number;
  },
) {
  await accessibleCharacteristic(db, actor, input.characteristicId);
  const conditions = [
    eq(spcChartAnnotations.tenantId, actor.tenantId),
    eq(spcChartAnnotations.characteristicId, input.characteristicId),
  ];
  if (input.instrumentId) conditions.push(eq(spcChartAnnotations.instrumentId, input.instrumentId));
  if (input.kind) conditions.push(eq(spcChartAnnotations.kind, annotationKind(input.kind)));
  if (input.from) conditions.push(gte(spcChartAnnotations.annotatedAt, asDate(input.from)));
  if (input.to) conditions.push(lte(spcChartAnnotations.annotatedAt, asDate(input.to)));
  const limit = Math.min(Math.max(input.limit ?? 200, 1), 1000);
  return db
    .select({
      annotation: spcChartAnnotations,
      actorName: users.displayName,
      measurementValue: spcMeasurements.value,
      measurementUnit: spcMeasurements.unit,
      measurementAt: spcMeasurements.measuredAt,
    })
    .from(spcChartAnnotations)
    .innerJoin(users, eq(spcChartAnnotations.actorUserId, users.id))
    .leftJoin(spcMeasurements, eq(spcChartAnnotations.measurementId, spcMeasurements.id))
    .where(and(...conditions))
    .orderBy(asc(spcChartAnnotations.annotatedAt), asc(spcChartAnnotations.createdAt))
    .limit(limit);
}
