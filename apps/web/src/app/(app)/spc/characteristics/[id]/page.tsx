import { randomUUID } from "node:crypto";
import { spcCapabilityStudies, spcEvaluations, users } from "@qualichain/db/schema";
import { and, desc, eq, inArray } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SpcChartPlot } from "@/components/spc-chart-plot";
import { SpcImportForm } from "@/components/spc-import-form";
import { ToolReferences } from "@/components/tool-references";
import { Alert, Badge, Card, EmptyState, PageHeader } from "@/components/ui";
import { createTranslator, getLocale } from "@/lib/i18n";
import { translateDynamic } from "@/lib/i18n/dictionaries";
import { canUseProjectModule } from "@/server/apqp-services";
import { evidenceProject } from "@/server/evidence-project";
import { assessInstrumentForSpc, listInstruments } from "@/server/msa-services";
import { requireRequestContext } from "@/server/session";
import { listAnnotations } from "@/server/spc-annotation-services";
import { studyHistogram } from "@/server/spc-capability-report";
import {
  alertCandidates,
  listAlerts,
  listAttributeSubgroups,
  listMeasurements,
  listSpcRuleSets,
} from "@/server/spc-services";
import { getAccessibleCharacteristic } from "@/server/spc-ui";
import { SpcForm } from "../../spc-form";

const CHART_KINDS: Record<string, string> = {
  xbar_r: "spc.chartKind.xbar_r",
  xbar_s: "spc.chartKind.xbar_s",
  individuals: "spc.chartKind.individuals",
  p: "spc.chartKind.p",
  np: "spc.chartKind.np",
  c: "spc.chartKind.c",
  u: "spc.chartKind.u",
};
const numeric = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) ? value : null;
const object = (value: unknown) =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
const dateTime = (date: Date) => date.toISOString().slice(0, 16).replace("T", " ");
const localInput = (date: Date) => date.toISOString().slice(0, 16);

export default async function SpcCharacteristicPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { db, actor } = await requireRequestContext();
  const locale = await getLocale(),
    t = createTranslator(locale);
  const characteristic = await getAccessibleCharacteristic(db, actor, id);
  if (!characteristic) notFound();
  const now = new Date();
  const [
    instruments,
    measurements,
    ruleSets,
    evaluationRows,
    capabilityStudies,
    openAlerts,
    annotationRows,
    subgroups,
  ] = await Promise.all([
    (await canUseProjectModule(db, actor, characteristic.projectId, "msa:read"))
      ? listInstruments(db, actor, now, characteristic.projectId)
      : Promise.resolve([]),
    listMeasurements(db, actor, { characteristicId: id, limit: 50 }),
    listSpcRuleSets(db, actor, characteristic.projectId),
    db
      .select()
      .from(spcEvaluations)
      .where(
        and(eq(spcEvaluations.tenantId, actor.tenantId), eq(spcEvaluations.characteristicId, id)),
      )
      .orderBy(desc(spcEvaluations.createdAt), desc(spcEvaluations.id))
      .limit(1),
    db
      .select()
      .from(spcCapabilityStudies)
      .where(
        and(
          eq(spcCapabilityStudies.tenantId, actor.tenantId),
          eq(spcCapabilityStudies.characteristicId, id),
          eq(evidenceProject(spcCapabilityStudies), characteristic.projectId),
        ),
      )
      .orderBy(desc(spcCapabilityStudies.createdAt), desc(spcCapabilityStudies.id))
      .limit(5),
    listAlerts(db, actor, { characteristicId: id, status: "open" }),
    listAnnotations(db, actor, { characteristicId: id, limit: 50 }),
    listAttributeSubgroups(db, actor, { characteristicId: id, limit: 50 }),
  ]);
  const siteInstruments = instruments.filter(
    (instrument) => instrument.siteId === characteristic.siteId,
  );
  const instrumentLabel = (instrumentId: string) => {
    const found = siteInstruments.find((instrument) => instrument.id === instrumentId);
    return found ? `${found.code} — ${found.name}` : instrumentId;
  };
  const assessments = await Promise.all(
    siteInstruments.map(async (instrument) => ({
      instrument,
      assessment: await assessInstrumentForSpc(db, actor, {
        instrumentId: instrument.id,
        characteristicId: id,
        at: now,
      }),
    })),
  );
  const allowedInstruments = assessments
    .filter(
      ({ instrument, assessment }) =>
        assessment.allowed &&
        instrument.status === "active" &&
        (!characteristic.unit || instrument.unit === characteristic.unit),
    )
    .map(({ instrument }) => instrument);
  const defaultInstrument = allowedInstruments[0];
  const unitDefault = characteristic.unit ?? defaultInstrument?.unit ?? "";
  const precisionDefault = defaultInstrument ? String(defaultInstrument.resolution) : "";
  const latestEvaluation = evaluationRows[0];
  const recentStudy = capabilityStudies[0];
  const histogram = recentStudy ? await studyHistogram(db, actor, recentStudy) : [];
  const evaluationResult = object(latestEvaluation?.result);
  const chart = object(evaluationResult?.chart);
  const signals = Array.isArray(evaluationResult?.signals)
    ? (evaluationResult.signals as Array<Record<string, unknown>>)
    : [];
  const points = Array.isArray(chart?.points)
    ? (chart.points as Array<Record<string, unknown>>)
    : [];
  const chartMethod = typeof chart?.method === "string" ? chart.method : null;
  const secondary = object(chart?.secondary);
  const attributeChart = numeric(chart?.pooledRate) !== null;
  const plotPoints = points.flatMap((point) => {
    const value = numeric(point.value);
    const centerline = numeric(attributeChart ? point.centerline : chart?.centerline);
    const ucl = numeric(attributeChart ? point.ucl : chart?.ucl);
    const lcl = numeric(attributeChart ? point.lcl : chart?.lcl);
    return value === null || centerline === null || ucl === null || lcl === null
      ? []
      : [{ value, centerline, ucl, lcl }];
  });
  const secondaryPoints = points.flatMap((point) => {
    const value = numeric(point.standardDeviation ?? point.range ?? point.movingRange);
    const centerline = numeric(secondary?.centerline);
    const ucl = numeric(secondary?.ucl);
    const lcl = numeric(secondary?.lcl);
    return value === null || centerline === null || ucl === null || lcl === null
      ? []
      : [{ value, centerline, ucl, lcl }];
  });
  const userIds = [...new Set(measurements.map((measurement) => measurement.recordedByUserId))];
  const people = userIds.length
    ? await db
        .select({ id: users.id, displayName: users.displayName })
        .from(users)
        .where(inArray(users.id, userIds))
    : [];
  const personName = (userId: string) =>
    people.find((person) => person.id === userId)?.displayName ?? userId;
  const canWrite = await canUseProjectModule(db, actor, characteristic.projectId, "quality:write");
  const canMeasure =
    canWrite || (await canUseProjectModule(db, actor, characteristic.projectId, "quality:measure"));
  const canCalculate =
    canWrite ||
    (await canUseProjectModule(db, actor, characteristic.projectId, "quality:capability"));
  const owners = canWrite ? await alertCandidates(db, actor, characteristic.projectId) : [];
  const shown = (value: number | null, digits = 3) =>
    value === null ? t("msa.indeterminate") : value.toFixed(digits);
  return (
    <>
      <PageHeader
        eyebrow={t("spc.title")}
        title={`${characteristic.code} — ${characteristic.name}`}
        subtitle={`${characteristic.unit ?? t("spc.none")} · ${characteristic.projectCode} — ${characteristic.projectName}`}
        actions={
          <Link href="/spc" className="btn btn-secondary">
            {t("spc.back")}
          </Link>
        }
      />
      <ToolReferences
        module="spc"
        binding={ruleSets.find((r) => r.id === latestEvaluation?.ruleSetId)}
        projectId={characteristic.projectId}
        characteristicId={id}
      />
      <Alert tone="warning" title={t("spc.demoTitle")}>
        {t("spc.demoNotice")}
      </Alert>
      <Card title={t("spc.msaGate")} description={t("spc.msaGateHelp")}>
        {assessments.length ? (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>{t("spc.instrument")}</th>
                  <th>{t("spc.unit")}</th>
                  <th>{t("spc.decision")}</th>
                  <th>{t("spc.reasons")}</th>
                </tr>
              </thead>
              <tbody>
                {assessments.map(({ instrument, assessment }) => (
                  <tr key={instrument.id}>
                    <td>
                      <Link href={`/msa/instruments/${instrument.id}`}>
                        {instrument.code} — {instrument.name}
                      </Link>
                    </td>
                    <td>{instrument.unit}</td>
                    <td>
                      <Badge tone={assessment.allowed ? "tone-green" : "tone-red"}>
                        {assessment.allowed ? t("spc.allowed") : t("spc.refused")}
                      </Badge>
                    </td>
                    <td>
                      {assessment.reasons.length
                        ? assessment.reasons
                            .map((reason) => translateDynamic(locale, `msa.reason.${reason}`))
                            .join(" · ")
                        : t("spc.none")}
                      {assessment.derogationId ? ` · ${t("spc.derogationApplied")}` : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title={t("spc.noInstruments")} body={t("spc.noInstrumentsHelp")} />
        )}
        <p>{t("spc.refusalDefault")}</p>
      </Card>
      <Card title={t("spc.measurements")} description={t("spc.measurementsHelp")}>
        {canMeasure && siteInstruments.length > 0 && (
          <SpcImportForm locale={locale} characteristicId={id} instruments={siteInstruments} />
        )}
        {measurements.length ? (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>{t("spc.instrument")}</th>
                  <th>{t("spc.value")}</th>
                  <th>{t("spc.lot")}</th>
                  <th>{t("spc.measuredAt")}</th>
                  <th>{t("spc.source")}</th>
                  <th>{t("spc.mutationId")}</th>
                  <th>{t("spc.recordedBy")}</th>
                </tr>
              </thead>
              <tbody>
                {measurements.map((measurement) => (
                  <tr key={measurement.id}>
                    <td>{instrumentLabel(measurement.instrumentId)}</td>
                    <td>
                      {measurement.value} {measurement.unit}
                    </td>
                    <td>{measurement.lot}</td>
                    <td>{dateTime(measurement.measuredAt)}</td>
                    <td>{translateDynamic(locale, `spc.source.${measurement.source}`)}</td>
                    <td>
                      <code className="inline-code">{measurement.clientMutationId}</code>
                    </td>
                    <td>{personName(measurement.recordedByUserId)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title={t("spc.noMeasurements")} body={t("spc.noMeasurementsHelp")} />
        )}
        {canMeasure ? (
          allowedInstruments.length ? (
            <SpcForm
              kind="measurement"
              locale={locale}
              label={t("spc.recordMeasurement")}
              hidden={{ characteristicId: id }}
              fields={[
                {
                  name: "instrumentId",
                  label: t("spc.instrument"),
                  type: "select",
                  required: true,
                  options: allowedInstruments.map((instrument) => ({
                    id: instrument.id,
                    label: `${instrument.code} — ${instrument.name} (${instrument.unit})`,
                  })),
                },
                {
                  name: "value",
                  label: t("spc.value"),
                  type: "number",
                  required: true,
                  step: "any",
                },
                {
                  name: "unit",
                  label: t("spc.unit"),
                  required: true,
                  value: unitDefault,
                },
                {
                  name: "precision",
                  label: t("spc.precision"),
                  type: "number",
                  required: true,
                  min: 0,
                  step: "any",
                  value: precisionDefault,
                  help: t("spc.precisionHelp"),
                },
                { name: "lot", label: t("spc.lot"), required: true },
                {
                  name: "measuredAt",
                  label: t("spc.measuredAt"),
                  type: "datetime-local",
                  required: true,
                  value: localInput(now),
                },
                {
                  name: "source",
                  label: t("spc.source"),
                  type: "select",
                  required: true,
                  value: "manual",
                  options: [
                    { id: "manual", label: t("spc.source.manual") },
                    { id: "offline_sync", label: t("spc.source.offline_sync") },
                    { id: "mobile", label: t("spc.source.mobile") },
                    { id: "api", label: t("spc.source.api") },
                  ],
                },
                {
                  name: "clientMutationId",
                  label: t("spc.mutationId"),
                  required: true,
                  value: randomUUID(),
                  help: t("spc.mutationIdHelp"),
                },
                {
                  name: "deviceId",
                  label: t("spc.deviceId"),
                  help: t("spc.deviceIdHelp"),
                },
              ]}
            />
          ) : (
            <p>{t("spc.noAllowedInstrument")}</p>
          )
        ) : null}
      </Card>
      <Card title={t("spc.attributeGroups")} description={t("spc.attributeHelp")}>
        {canMeasure && allowedInstruments.length > 0 && (
          <SpcForm
            kind="attribute_subgroup"
            locale={locale}
            label={t("spc.attributeSave")}
            hidden={{ characteristicId: id, clientMutationId: randomUUID() }}
            fields={[
              {
                name: "instrumentId",
                label: t("spc.instrument"),
                type: "select",
                required: true,
                options: allowedInstruments.map((row) => ({
                  id: row.id,
                  label: `${row.code} · ${row.name}`,
                })),
              },
              {
                name: "countKind",
                label: t("spc.attributeKind"),
                type: "select",
                required: true,
                options: [
                  { id: "nonconforming", label: t("spc.nonconforming") },
                  { id: "nonconformities", label: t("spc.nonconformities") },
                ],
              },
              {
                name: "count",
                label: t("spc.attributeCount"),
                type: "number",
                min: 0,
                step: "1",
                required: true,
              },
              {
                name: "sampleSize",
                label: t("spc.inspectedUnits"),
                type: "number",
                min: 1,
                step: "1",
                required: true,
              },
              { name: "lot", label: t("spc.lot"), required: true },
              {
                name: "measuredAt",
                label: t("spc.measuredAt"),
                type: "datetime-local",
                value: localInput(now),
                required: true,
              },
            ]}
          />
        )}
        {subgroups.length > 0 && (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>{t("spc.measuredAt")}</th>
                  <th>{t("spc.lot")}</th>
                  <th>{t("spc.attributeKind")}</th>
                  <th>{t("spc.attributeCount")}</th>
                  <th>{t("spc.inspectedUnits")}</th>
                </tr>
              </thead>
              <tbody>
                {subgroups.map((row) => (
                  <tr key={row.id}>
                    <td>{dateTime(row.measuredAt)}</td>
                    <td>{row.lot}</td>
                    <td>
                      {t(
                        row.countKind === "nonconforming"
                          ? "spc.nonconforming"
                          : "spc.nonconformities",
                      )}
                    </td>
                    <td>{row.count}</td>
                    <td>{row.sampleSize}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <Card title={t("spc.annotations")} description={t("spc.annotationsHelp")}>
        <div className="inline-actions">
          <Link href={`/spc/characteristics/${id}/annotations`} className="btn btn-secondary">
            {t("spc.openAnnotations")}
          </Link>
        </div>
        {annotationRows.length ? (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>{t("spc.annotationAt")}</th>
                  <th>{t("spc.annotationKind")}</th>
                  <th>{t("spc.annotationLabel")}</th>
                  <th>{t("spc.instrument")}</th>
                  <th>{t("spc.recordedBy")}</th>
                </tr>
              </thead>
              <tbody>
                {annotationRows.slice(-10).map(({ annotation, actorName }) => (
                  <tr key={annotation.id}>
                    <td>{dateTime(annotation.annotatedAt)}</td>
                    <td>
                      <Badge tone="tone-slate">
                        {translateDynamic(locale, `spc.annotation.${annotation.kind}`)}
                      </Badge>
                    </td>
                    <td>{annotation.label}</td>
                    <td>
                      {annotation.instrumentId
                        ? instrumentLabel(annotation.instrumentId)
                        : t("spc.none")}
                    </td>
                    <td>{actorName}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title={t("spc.noAnnotations")} body={t("spc.noAnnotationsHelp")} />
        )}
        <p>{t("spc.annotationRawValue")}</p>
      </Card>
      <Card title={t("spc.chart")} description={t("spc.chartHelp")}>
        {canWrite && ruleSets.length && siteInstruments.length ? (
          <SpcForm
            kind="evaluate"
            locale={locale}
            label={t("spc.evaluate")}
            hidden={{ characteristicId: id }}
            fields={[
              {
                name: "instrumentId",
                label: t("spc.instrument"),
                type: "select",
                required: true,
                options: siteInstruments.map((instrument) => ({
                  id: instrument.id,
                  label: `${instrument.code} — ${instrument.name}`,
                })),
              },
              {
                name: "ownerId",
                type: "select",
                label:
                  locale === "fr" ? "Responsable à prévenir en cas d’alerte" : "Alert recipient",
                options: owners.map((p) => ({ id: p.id, label: p.name })),
              },
              {
                name: "ruleSetId",
                label: t("spc.ruleSet"),
                type: "select",
                required: true,
                options: ruleSets.map((rule) => ({
                  id: rule.id,
                  label: `${rule.code} · v${rule.version} · ${translateDynamic(
                    locale,
                    CHART_KINDS[rule.chartKind] ?? "spc.none",
                  )}${rule.validated ? "" : ` · ${t("spc.notValidated")}`}`,
                })),
              },
              {
                name: "subgroupSize",
                label: t("spc.subgroupSize"),
                type: "number",
                min: 2,
                step: "1",
                help: t("spc.subgroupSizeHelp"),
              },
            ]}
          />
        ) : null}
        {latestEvaluation && chart ? (
          <div className="stack">
            <p>
              <Badge tone="tone-amber">{t("spc.demoTitle")}</Badge>{" "}
              <Badge tone="tone-slate">{t("spc.unvalidated")}</Badge>{" "}
              <Badge tone={latestEvaluation.ruleValidated ? "tone-green" : "tone-amber"}>
                {latestEvaluation.ruleValidated ? t("spc.validated") : t("spc.notValidated")}
              </Badge>{" "}
              {chartMethod
                ? translateDynamic(locale, CHART_KINDS[chartMethod] ?? "spc.none")
                : null}{" "}
              · {dateTime(latestEvaluation.createdAt)} ·{" "}
              {instrumentLabel(latestEvaluation.instrumentId)}
            </p>
            <SpcChartPlot points={plotPoints} label={t("spc.chart")} />
            <SpcChartPlot
              points={secondaryPoints}
              label={t(chartMethod === "xbar_s" ? "spc.secondaryDeviation" : "spc.secondaryRange")}
            />
            {attributeChart && <p className="muted">{t("spc.exploratoryControlLimits")}</p>}
            {!attributeChart && (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>{t("spc.centerline")}</th>
                      <th>{t("spc.ucl")}</th>
                      <th>{t("spc.lcl")}</th>
                      <th>{t("spc.sigma")}</th>
                      <th>
                        {t(
                          chartMethod === "xbar_s"
                            ? "spc.secondaryDeviation"
                            : "spc.secondaryRange",
                        )}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>{shown(numeric(chart.centerline))}</td>
                      <td>{shown(numeric(chart.ucl))}</td>
                      <td>{shown(numeric(chart.lcl))}</td>
                      <td>{shown(numeric(chart.sigma))}</td>
                      <td>
                        {secondary
                          ? `${shown(numeric(secondary.lcl))} · ${shown(
                              numeric(secondary.centerline),
                            )} · ${shown(numeric(secondary.ucl))}`
                          : t("spc.none")}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            )}
            <p>{t("spc.pointsShown")}</p>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>{t("spc.point")}</th>
                    <th>{t("spc.value")}</th>
                    {attributeChart ? (
                      <>
                        <th>{t("spc.inspectedUnits")}</th>
                        <th>{t("spc.lcl")}</th>
                        <th>{t("spc.centerline")}</th>
                        <th>{t("spc.ucl")}</th>
                      </>
                    ) : (
                      <th>{t(chartMethod === "xbar_s" ? "spc.standardDeviation" : "spc.range")}</th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {points.slice(-20).map((point) => (
                    <tr key={String(point.index)}>
                      <td>{String(point.index ?? "")}</td>
                      <td>{shown(numeric(point.value))}</td>
                      {attributeChart ? (
                        <>
                          <td>{String(point.sampleSize)}</td>
                          <td>{shown(numeric(point.lcl))}</td>
                          <td>{shown(numeric(point.centerline))}</td>
                          <td>{shown(numeric(point.ucl))}</td>
                        </>
                      ) : (
                        <td>
                          {shown(
                            numeric(point.standardDeviation) ??
                              numeric(point.range) ??
                              numeric(point.movingRange),
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p>
              <strong>{t("spc.signals")}</strong>
            </p>
            {signals.length ? (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>{t("spc.rule")}</th>
                      <th>{t("spc.signalKind")}</th>
                      <th>{t("spc.indices")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {signals.map((signal) => {
                      const indices = Array.isArray(signal.indices) ? signal.indices : [];
                      return (
                        <tr
                          key={`${String(signal.component ?? "primary")}:${String(signal.ruleId)}:${indices.join(",")}`}
                        >
                          <td>{String(signal.ruleId ?? "")}</td>
                          <td>
                            {typeof signal.kind === "string"
                              ? translateDynamic(locale, `spc.rule.${signal.kind}`)
                              : ""}
                            {signal.component === "dispersion" ? " · Dispersion" : ""}
                          </td>
                          <td>{indices.map((value) => String(value)).join(", ")}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <p>{t("spc.noSignals")}</p>
            )}
            <p>
              {t("spc.openAlerts")}: {openAlerts.length} ·{" "}
              <Link href="/spc/alerts">{t("spc.alerts")}</Link>
            </p>
          </div>
        ) : (
          <EmptyState title={t("spc.noEvaluation")} body={t("spc.noEvaluationHelp")} />
        )}
      </Card>
      <Card title={t("spc.capability")} description={t("spc.capabilityHelp")}>
        {canCalculate && siteInstruments.length ? (
          <SpcForm
            kind="capability"
            locale={locale}
            label={t("spc.recordCapability")}
            hidden={{ characteristicId: id }}
            fields={[
              {
                name: "instrumentId",
                label: t("spc.instrument"),
                type: "select",
                required: true,
                options: siteInstruments.map((instrument) => ({
                  id: instrument.id,
                  label: `${instrument.code} — ${instrument.name}`,
                })),
              },
              {
                name: "ruleSetId",
                label: t("spc.ruleSet"),
                type: "select",
                options: ruleSets.map((rule) => ({
                  id: rule.id,
                  label: `${rule.code} · v${rule.version}`,
                })),
              },
              {
                name: "d2",
                label: t("spc.d2"),
                type: "number",
                required: true,
                step: "any",
                help: t("spc.d2Help"),
              },
              {
                name: "lowerSpec",
                label: t("spc.lowerSpec"),
                type: "number",
                step: "any",
                value: characteristic.lowerLimit === null ? "" : String(characteristic.lowerLimit),
              },
              {
                name: "upperSpec",
                label: t("spc.upperSpec"),
                type: "number",
                step: "any",
                value: characteristic.upperLimit === null ? "" : String(characteristic.upperLimit),
              },
            ]}
          />
        ) : null}
        <p>
          <strong>{t("spc.latestCapability")}</strong>
        </p>
        {capabilityStudies.length ? (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>{t("spc.recordedAt")}</th>
                  <th>{t("spc.instrument")}</th>
                  <th>{t("spc.sampleSize")}</th>
                  <th>Cp / Cpk</th>
                  <th>Pp / Ppk</th>
                  <th>{t("spc.normality")}</th>
                  <th>{t("spc.status")}</th>
                  <th>{locale === "fr" ? "Rapport" : "Report"}</th>
                </tr>
              </thead>
              <tbody>
                {capabilityStudies.map((study) => {
                  const result = object(study.result);
                  const capability = object(result?.capability);
                  const normality = object(result?.normality);
                  return (
                    <tr key={study.id}>
                      <td>{dateTime(study.createdAt)}</td>
                      <td>{instrumentLabel(study.instrumentId)}</td>
                      <td>{numeric(capability?.sampleSize) ?? t("msa.indeterminate")}</td>
                      <td>
                        {shown(numeric(capability?.cp))} / {shown(numeric(capability?.cpk))}
                      </td>
                      <td>
                        {shown(numeric(capability?.pp))} / {shown(numeric(capability?.ppk))}
                      </td>
                      <td>
                        χ² {shown(numeric(normality?.statistic), 2)} · p{" "}
                        {shown(numeric(normality?.pValue), 3)}
                      </td>
                      <td>
                        <Badge tone="tone-amber">{t("spc.unvalidated")}</Badge>{" "}
                        <span>{t("spc.noThreshold")}</span>
                      </td>
                      <td>
                        <div className="inline-actions">
                          <a href={`/api/spc/capability/${study.id}?format=pdf`}>PDF</a>
                          <a href={`/api/spc/capability/${study.id}?format=xlsx`}>Excel</a>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title={t("spc.noCapability")} body={t("spc.noCapabilityHelp")} />
        )}
        {histogram.length > 0 && (
          <details>
            <summary>
              {locale === "fr" ? "Histogramme de la dernière étude" : "Latest study histogram"}
            </summary>
            <p className="muted">
              {locale === "fr"
                ? "Fréquences mesurées par intervalle. Les limites de spécification figurent dans le rapport."
                : "Measured frequencies by interval. Specification limits are included in the report."}
            </p>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>{locale === "fr" ? "Intervalle" : "Interval"}</th>
                    <th>{locale === "fr" ? "Effectif" : "Count"}</th>
                  </tr>
                </thead>
                <tbody>
                  {histogram.map((bin, index) => (
                    <tr key={bin.lower}>
                      <td>{`[${bin.lower}, ${bin.upper}${index === histogram.length - 1 ? "]" : ")"} ${characteristic.unit ?? ""}`}</td>
                      <td>
                        <meter
                          aria-label={locale === "fr" ? "Effectif" : "Count"}
                          max={Math.max(...histogram.map((item) => item.count))}
                          value={bin.count}
                        />{" "}
                        {bin.count}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        )}
      </Card>
    </>
  );
}
