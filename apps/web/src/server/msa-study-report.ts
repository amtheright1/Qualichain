import { writeRecordPdf } from "./industrial-catalogue-pdf";
import { writeIndustrialSpreadsheet } from "./industrial-spreadsheet";
import { getMsaStudy } from "./msa-study-services";
import { type Actor, type DbExecutor, recordAudit } from "./services";

const metrics: Record<string, [string, string]> = {
  percentRr: ["% R&R", "% R&R"],
  ndc: ["ndc", "ndc"],
  agreement: ["Accord observé", "Observed agreement"],
  kappa: ["Kappa de Cohen", "Cohen’s kappa"],
  repeatabilityVariance: ["Variance de répétabilité", "Repeatability variance"],
  reproducibilityVariance: ["Variance de reproductibilité", "Reproducibility variance"],
  partVariance: ["Variance des pièces", "Part variance"],
  reference: ["Référence", "Reference"],
  mean: ["Moyenne", "Mean"],
  bias: ["Biais", "Bias"],
  standardDeviation: ["Écart-type", "Standard deviation"],
  standardError: ["Erreur standard", "Standard error"],
  tStatistic: ["Statistique t", "t-statistic"],
  slope: ["Pente", "Slope"],
  intercept: ["Ordonnée", "Intercept"],
  rSquared: ["R²", "R²"],
  residualStandardDeviation: ["Écart-type résiduel", "Residual standard deviation"],
  sampleSize: ["Effectif", "Sample size"],
};

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function msaStudyResults(raw: unknown, locale: "fr" | "en", inputs?: unknown) {
  const result = object(raw);
  const rows = Object.entries(metrics).flatMap(([key, labels]) =>
    key in result
      ? [
          {
            name: labels[locale === "fr" ? 0 : 1],
            value: typeof result[key] === "number" ? Number(result[key]) : null,
          },
        ]
      : [],
  );
  const groups = Array.isArray(result.groups)
    ? result.groups
    : Array.isArray(result.points)
      ? result.points
      : [];
  const trace = groups.flatMap((entry) => {
    const point = object(entry);
    const position = point.reference ?? point.at;
    const value = point.bias ?? point.mean;
    return (typeof position === "number" || typeof position === "string") &&
      typeof value === "number"
      ? [{ name: String(position), value }]
      : [];
  });
  const variance = ["repeatabilityVariance", "reproducibilityVariance", "partVariance"].flatMap(
    (key) => {
      const value = result[key];
      const label = metrics[key];
      return typeof value === "number" && label
        ? [{ name: label[locale === "fr" ? 0 : 1], value }]
        : [];
    },
  );
  const observations = object(object(inputs).observations);
  const reference = observations.reference;
  const biasReadings =
    typeof reference === "number" && Array.isArray(observations.measurements)
      ? observations.measurements
          .slice(0, 250)
          .flatMap((value, index) =>
            typeof value === "number"
              ? [
                  {
                    name: `${locale === "fr" ? "Écart mesuré" : "Measurement difference"} ${index + 1}`,
                    value: value - reference,
                  },
                ]
              : [],
          )
      : [];
  const matrix = (Array.isArray(result.confusion) ? result.confusion : []).flatMap((entry) => {
    const group = object(entry);
    return (Array.isArray(group.counts) ? group.counts : []).flatMap((cell) => {
      const { result, count } = object(cell);
      return typeof group.reference === "string" &&
        typeof result === "string" &&
        typeof count === "number"
        ? [{ name: `${group.reference} → ${result}`, value: count }]
        : [];
    });
  });
  return { rows, trace: [...trace, ...variance, ...biasReadings], matrix };
}

export async function exportMsaStudy(
  db: DbExecutor,
  actor: Actor,
  id: string,
  format: "pdf" | "xlsx",
  locale: "fr" | "en",
) {
  const { study, rules, review, instrument } = await getMsaStudy(db, actor, id);
  const fr = locale === "fr";
  const title = fr ? "Rapport d’étude MSA" : "MSA study report";
  const { rows, trace, matrix } = msaStudyResults(study.result, locale, study.inputs);
  const reviewState =
    review?.decision === "approved"
      ? fr
        ? "Approuvée"
        : "Approved"
      : review?.decision === "rejected"
        ? fr
          ? "Rejetée"
          : "Rejected"
        : fr
          ? "Sans décision de revue"
          : "Without a review decision";
  const records = [
    {
      title,
      fields: [
        ["ID", study.id],
        [fr ? "Instrument" : "Instrument", `${instrument.code} · ${instrument.id}`],
        [fr ? "Caractéristique" : "Characteristic", study.characteristicId ?? ""],
        ["Type", study.kind],
        [
          fr ? "Règle versionnée" : "Versioned rule",
          `${rules.code} v${rules.version} · ${rules.provenance}`,
        ],
        [fr ? "Date UTC" : "UTC date", study.createdAt.toISOString()],
        [fr ? "Revue qualité" : "Quality review", reviewState],
        [fr ? "Motif de revue" : "Review comment", review?.comment ?? ""],
      ] as const,
    },
    {
      title: fr ? "Calculs figés" : "Frozen calculations",
      fields: rows.map(
        ({ name, value }) =>
          [name, value === null ? (fr ? "Indéterminé" : "Indeterminate") : String(value)] as const,
      ),
    },
    {
      title: fr ? "Distribution et accords" : "Distribution and agreement",
      fields: [...trace, ...matrix].map(({ name, value }) => [name, String(value)] as const),
    },
  ];
  const bytes =
    format === "pdf"
      ? await writeRecordPdf(`QualiChain · ${title}`, records)
      : await writeIndustrialSpreadsheet(
          [title, fr ? "Champ" : "Field", fr ? "Valeur" : "Value"],
          records.flatMap((record) =>
            record.fields.map(([name, value]) => [record.title, name, value]),
          ),
        );
  await recordAudit(db, {
    tenantId: actor.tenantId,
    actorUserId: actor.userId,
    action: "msa.study.exported",
    entityType: "msa_study",
    entityId: study.id,
    metadata: { format, decision: review?.decision ?? null },
  });
  return bytes;
}
