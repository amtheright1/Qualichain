import { characteristics, industrialRoutingOperations } from "@qualichain/db/schema";
import { and, eq, inArray } from "drizzle-orm";
import { getControlPlanRevision, listControlPlanIssues } from "./control-plan-services";
import { writeRecordPdf } from "./industrial-catalogue-pdf";
import { writeIndustrialSpreadsheet } from "./industrial-spreadsheet";
import { type Actor, type DbExecutor, recordAudit } from "./services";

export async function exportControlPlan(
  db: DbExecutor,
  actor: Actor,
  id: string,
  format: "pdf" | "xlsx",
  locale: "fr" | "en",
) {
  const { plan, revision, project, phase, lines } = await getControlPlanRevision(db, actor, id);
  const [issues, specs, operations] = await Promise.all([
    listControlPlanIssues(db, actor, id),
    db
      .select({
        id: characteristics.id,
        code: characteristics.code,
        name: characteristics.name,
        unit: characteristics.unit,
        lower: characteristics.lowerLimit,
        upper: characteristics.upperLimit,
      })
      .from(characteristics)
      .where(
        and(
          eq(characteristics.tenantId, actor.tenantId),
          inArray(
            characteristics.id,
            lines.flatMap(({ characteristicId }) => characteristicId ?? []),
          ),
        ),
      ),
    db
      .select({
        id: industrialRoutingOperations.id,
        code: industrialRoutingOperations.code,
        name: industrialRoutingOperations.name,
        sequence: industrialRoutingOperations.sequence,
      })
      .from(industrialRoutingOperations)
      .where(
        and(
          eq(industrialRoutingOperations.tenantId, actor.tenantId),
          inArray(
            industrialRoutingOperations.id,
            lines.flatMap(({ routingOperationId }) => routingOperationId ?? []),
          ),
        ),
      ),
  ]);
  const specById = new Map(specs.map((spec) => [spec.id, spec]));
  const operationById = new Map(operations.map((operation) => [operation.id, operation]));
  const fr = locale === "fr";
  const title = fr ? "Plan de surveillance" : "Control plan";
  const ordered = lines
    .map((line) => ({
      line,
      operation: operationById.get(line.routingOperationId ?? ""),
      spec: specById.get(line.characteristicId ?? ""),
    }))
    .sort(
      (a, b) =>
        (a.operation?.sequence ?? 999999) - (b.operation?.sequence ?? 999999) ||
        a.line.id.localeCompare(b.line.id),
    );
  const records = [
    {
      title,
      fields: [
        ["Code", plan.code],
        ["Version", `v${revision.version} · ${revision.id}`],
        [fr ? "Projet" : "Project", `${project.code} · ${project.id}`],
        ["PFMEA", revision.sourceFmeaId],
        ["Phase", phase?.phaseCode ?? ""],
        [fr ? "État enregistré" : "Recorded status", revision.status],
        [
          fr ? "Publication" : "Publication",
          fr
            ? "Copie de travail. Publication conditionnée à D-14."
            : "Working copy. Publication is subject to D-14.",
        ],
      ] as const,
    },
    ...ordered.map(({ line, operation, spec }, index) => ({
      title: `${index + 1}. ${operation?.code ?? line.controlKind}`,
      fields: [
        ["ID", line.id],
        [
          fr ? "Opération" : "Operation",
          operation
            ? `${operation.code} · ${operation.name} · ${operation.id}`
            : (line.processStepId ?? ""),
        ],
        [
          fr ? "Contrôle source" : "Source control",
          `${line.sourceControlText} · ${line.sourceEntityId}`,
        ],
        [
          fr ? "Spécification" : "Specification",
          spec ? `${spec.code} · ${spec.name} · ${spec.id}` : "",
        ],
        [
          fr ? "Limites de spécification" : "Specification limits",
          spec && (spec.lower != null || spec.upper != null)
            ? `${spec.lower ?? "—"} / ${spec.upper ?? "—"} ${spec.unit ?? ""}`
            : "",
        ],
        [fr ? "Méthode" : "Method", line.measurementMethod ?? ""],
        [fr ? "Moyen" : "Means", line.measurementMeans ?? ""],
        [fr ? "Fréquence" : "Frequency", line.frequency ?? ""],
        [fr ? "Échantillon" : "Sample", line.sample ?? ""],
        [fr ? "Réaction" : "Reaction plan", line.reactionPlan ?? ""],
        [fr ? "Poste" : "Workstation", line.workstationId ?? ""],
        ["Instrument", line.instrumentId ?? ""],
        ["MSA", line.msaStudyId ?? ""],
        [fr ? "Étalonnage" : "Calibration", line.calibrationId ?? ""],
      ] as const,
    })),
    {
      title: fr ? "Écarts calculés" : "Calculated issues",
      fields: issues.map((issue) => [issue.code, issue.lineId ?? ""] as const),
    },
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
    action: "control_plan.revision.exported",
    entityType: "control_plan_revision",
    entityId: revision.id,
    metadata: { projectId: project.id, format, publishable: false },
  });
  return bytes;
}
