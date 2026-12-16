import { spcCapabilityStudies, spcMeasurements } from "@qualichain/db/schema";
import { calculateHistogram } from "@qualichain/quality";
import { spcCapabilityInputsSchema, spcCapabilityResultSchema } from "@qualichain/validation";
import { and, eq, inArray } from "drizzle-orm";
import { scopedCharacteristic } from "./evidence-project";
import { writeRecordPdf } from "./industrial-catalogue-pdf";
import { writeIndustrialSpreadsheet } from "./industrial-spreadsheet";
import { type Actor, type DbExecutor, recordAudit, ServiceError } from "./services";

async function scopedStudy(db: DbExecutor, actor: Actor, study: Study) {
  if (study.tenantId !== actor.tenantId) return null;
  try {
    return await scopedCharacteristic(
      db,
      actor,
      study.characteristicId,
      "quality:read",
      study.projectId ?? undefined,
    );
  } catch (e) {
    if (e instanceof ServiceError && [403, 404].includes(e.status)) return null;
    throw e;
  }
}

type Study = typeof spcCapabilityStudies.$inferSelect;
export async function studyHistogram(db: DbExecutor, actor: Actor, study: Study) {
  const scope = await scopedStudy(db, actor, study);
  if (!scope) return [];
  const result = spcCapabilityResultSchema.safeParse(study.result);
  if (result.data?.histogram) return result.data.histogram;
  const inputs = spcCapabilityInputsSchema.safeParse(study.inputs);
  if (!inputs.success) return [];
  const rows = await db
    .select({ value: spcMeasurements.value })
    .from(spcMeasurements)
    .where(
      and(
        eq(spcMeasurements.tenantId, actor.tenantId),
        eq(spcMeasurements.projectId, scope.projectId),
        eq(spcMeasurements.characteristicId, study.characteristicId),
        eq(spcMeasurements.instrumentId, study.instrumentId),
        inArray(spcMeasurements.id, inputs.data.measurementIds),
      ),
    );
  return rows.length === inputs.data.measurementIds.length
    ? calculateHistogram(rows.map((row) => row.value))
    : [];
}

export async function exportCapabilityStudy(
  db: DbExecutor,
  actor: Actor,
  studyId: string,
  format: "pdf" | "xlsx",
  locale: "fr" | "en",
) {
  const [study] = await db
    .select()
    .from(spcCapabilityStudies)
    .where(
      and(eq(spcCapabilityStudies.tenantId, actor.tenantId), eq(spcCapabilityStudies.id, studyId)),
    );
  const characteristic = study && (await scopedStudy(db, actor, study));
  if (!study || !characteristic) throw new ServiceError("spc_capability_not_found", 404);
  const result = spcCapabilityResultSchema.safeParse(study.result);
  const inputs = spcCapabilityInputsSchema.safeParse(study.inputs);
  if (!result.success || !inputs.success) throw new ServiceError("spc_capability_unavailable", 409);
  const fr = locale === "fr";
  const title = fr ? "Étude de capabilité SPC" : "SPC capability study";
  const summary = fr ? "Résultats exploratoires" : "Exploratory results";
  const shown = (value: number | null) =>
    value === null ? (fr ? "Indéterminé" : "Indeterminate") : String(value);
  const { capability, normality } = result.data;
  const fields = [
    [
      fr ? "Statut" : "Status",
      fr ? "Exploratoire, sans décision qualité." : "Exploratory, without a quality decision.",
    ],
    [fr ? "Étude" : "Study", study.id],
    [fr ? "Caractéristique" : "Characteristic", `${characteristic.code} · ${characteristic.id}`],
    [fr ? "Instrument" : "Instrument", study.instrumentId],
    [fr ? "Date UTC" : "UTC date", study.createdAt.toISOString()],
    [fr ? "Nombre de mesures" : "Sample size", String(capability.sampleSize)],
    [
      fr ? "Limites de spécification" : "Specification limits",
      `${shown(inputs.data.lowerSpec)} / ${shown(inputs.data.upperSpec)} ${characteristic.unit ?? ""}`,
    ],
    [fr ? "Moyenne" : "Mean", shown(capability.mean)],
    [fr ? "Écart-type intra" : "Within standard deviation", shown(capability.sigmaWithin)],
    [fr ? "Écart-type global" : "Overall standard deviation", shown(capability.sigmaOverall)],
    ["Cp", shown(capability.cp)],
    ["Cpk", shown(capability.cpk)],
    ["Pp", shown(capability.pp)],
    ["Ppk", shown(capability.ppk)],
    ["Jarque-Bera", shown(normality.statistic)],
    ["p", shown(normality.pValue)],
    ["d2", shown(inputs.data.d2)],
  ] as const;
  const histogram = await studyHistogram(db, actor, study);
  const intervals = histogram.map(
    (bin, index) =>
      [
        `[${bin.lower}, ${bin.upper}${index === histogram.length - 1 ? "]" : ")"}`,
        String(bin.count),
      ] as const,
  );
  const records = [
    { title: summary, fields },
    { title: "Histogramme / Histogram", fields: intervals },
  ];
  const bytes =
    format === "pdf"
      ? await writeRecordPdf(`QualiChain · ${title}`, records)
      : await writeIndustrialSpreadsheet(
          [title, fr ? "Champ" : "Field", fr ? "Valeur" : "Value"],
          records.flatMap((record) =>
            record.fields.map(([field, value]) => [record.title, field, value]),
          ),
        );
  await recordAudit(db, {
    tenantId: actor.tenantId,
    actorUserId: actor.userId,
    action: "spc.capability.exported",
    entityType: "spc_capability_study",
    entityId: study.id,
    metadata: { format, characteristicId: characteristic.id },
  });
  return bytes;
}
