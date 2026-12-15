import {
  characteristics,
  msaCalibrations,
  msaDerogations,
  msaRuleSets,
  msaStudies,
  productRevisions,
  projects,
} from "@qualichain/db/schema";
import { hasPermission } from "@qualichain/domain";
import { and, desc, eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AccessDenied, Alert, Badge, Card, EmptyState, PageHeader } from "@/components/ui";
import { createTranslator, getLocale } from "@/lib/i18n";
import { translateDynamic } from "@/lib/i18n/dictionaries";
import { assessInstrumentForSpc, listInstruments } from "@/server/msa-services";
import { requireRequestContext } from "@/server/session";
import { MsaForm } from "../../msa-form";

const STATUS_TONES: Record<string, string> = {
  current: "tone-green",
  missing: "tone-amber",
  expired: "tone-red",
  failed: "tone-red",
  withdrawn: "tone-slate",
};
const metric = (result: unknown, key: string) => {
  if (!result || typeof result !== "object") return null;
  const value = (result as Record<string, unknown>)[key];
  return typeof value === "number" ? value : null;
};
const dateTime = (date: Date) => date.toISOString().slice(0, 16).replace("T", " ");

export default async function MsaInstrumentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { db, actor } = await requireRequestContext();
  const locale = await getLocale(),
    t = createTranslator(locale);
  if (!hasPermission(actor.role, "msa:read"))
    return (
      <AccessDenied
        title={t("common.forbiddenTitle")}
        body={t("common.forbiddenBody")}
        backLabel={t("common.backToDashboard")}
      />
    );
  const now = new Date();
  const instrument = (await listInstruments(db, actor, now)).find((row) => row.id === id);
  if (!instrument) notFound();
  const [calibrations, studies, derogations, rules, canonical, baseAssessment] = await Promise.all([
    db
      .select()
      .from(msaCalibrations)
      .where(
        and(eq(msaCalibrations.tenantId, actor.tenantId), eq(msaCalibrations.instrumentId, id)),
      )
      .orderBy(desc(msaCalibrations.performedAt), desc(msaCalibrations.recordedAt)),
    db
      .select({ study: msaStudies, rules: msaRuleSets })
      .from(msaStudies)
      .innerJoin(msaRuleSets, eq(msaStudies.ruleSetId, msaRuleSets.id))
      .where(and(eq(msaStudies.tenantId, actor.tenantId), eq(msaStudies.instrumentId, id)))
      .orderBy(desc(msaStudies.createdAt), desc(msaStudies.id)),
    db
      .select({ grant: msaDerogations, rules: msaRuleSets })
      .from(msaDerogations)
      .innerJoin(msaRuleSets, eq(msaDerogations.ruleSetId, msaRuleSets.id))
      .where(and(eq(msaDerogations.tenantId, actor.tenantId), eq(msaDerogations.instrumentId, id)))
      .orderBy(desc(msaDerogations.grantedAt)),
    db
      .select()
      .from(msaRuleSets)
      .where(eq(msaRuleSets.tenantId, actor.tenantId))
      .orderBy(desc(msaRuleSets.version), desc(msaRuleSets.createdAt)),
    db
      .select({
        id: characteristics.id,
        code: characteristics.code,
        name: characteristics.name,
        unit: characteristics.unit,
      })
      .from(characteristics)
      .innerJoin(productRevisions, eq(characteristics.productRevisionId, productRevisions.id))
      .innerJoin(projects, eq(productRevisions.projectId, projects.id))
      .where(
        and(
          eq(characteristics.tenantId, actor.tenantId),
          eq(productRevisions.tenantId, actor.tenantId),
          eq(projects.tenantId, actor.tenantId),
          eq(projects.siteId, instrument.siteId),
        ),
      ),
    assessInstrumentForSpc(db, actor, { instrumentId: id, at: now }),
  ]);
  const studiedCharacteristics = [
    ...new Set(
      studies
        .map(({ study }) => study.characteristicId)
        .filter((value): value is string => Boolean(value)),
    ),
  ];
  const scopedAssessments = await Promise.all(
    studiedCharacteristics.map(async (characteristicId) => ({
      characteristicId,
      assessment: await assessInstrumentForSpc(db, actor, {
        instrumentId: id,
        characteristicId,
        at: now,
      }),
    })),
  );
  const manage = hasPermission(actor.role, "msa:manage") && instrument.status === "active";
  const canConfigure = hasPermission(actor.role, "msa:derogate");
  const derogationRules = rules.filter((rule) => rule.validated && rule.allowDerogation);
  const characteristicLabel = (characteristicId: string | null) => {
    if (!characteristicId) return t("msa.noCharacteristic");
    const found = canonical.find((row) => row.id === characteristicId);
    return found ? `${found.code} — ${found.name}` : characteristicId;
  };
  return (
    <>
      <PageHeader
        eyebrow={t("msa.title")}
        title={`${instrument.code} — ${instrument.name}`}
        subtitle={`${instrument.resolution} ${instrument.unit}`}
        actions={
          <Link href="/msa" className="btn btn-secondary">
            {t("msa.back")}
          </Link>
        }
      />
      <Alert tone="warning" title={t("msa.demoTitle")}>
        {t("msa.studyDemoNotice")}
      </Alert>
      <Card title={t("msa.calibrationStatus")} description={t("msa.validityHelp")}>
        <p>
          <Badge tone={STATUS_TONES[instrument.calibrationStatus] ?? "tone-slate"}>
            {translateDynamic(locale, `msa.calibration.${instrument.calibrationStatus}`)}
          </Badge>
          {instrument.calibrationDueAt
            ? ` · ${t("msa.calibrationDue")}: ${instrument.calibrationDueAt}`
            : null}
          {instrument.status === "withdrawn" ? ` · ${t("msa.withdrawn")}` : null}
        </p>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>{t("msa.evaluation")}</th>
                <th>{t("msa.decision")}</th>
                <th>{t("msa.reasons")}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>{t("msa.noCharacteristic")}</td>
                <td>
                  <Badge tone={baseAssessment.allowed ? "tone-green" : "tone-red"}>
                    {baseAssessment.allowed ? t("msa.allowed") : t("msa.refused")}
                  </Badge>
                </td>
                <td>
                  {baseAssessment.reasons.length
                    ? baseAssessment.reasons
                        .map((reason) => translateDynamic(locale, `msa.reason.${reason}`))
                        .join(" · ")
                    : t("msa.none")}
                </td>
              </tr>
              {scopedAssessments.map(({ characteristicId, assessment }) => (
                <tr key={characteristicId}>
                  <td>{characteristicLabel(characteristicId)}</td>
                  <td>
                    <Badge tone={assessment.allowed ? "tone-green" : "tone-red"}>
                      {assessment.allowed ? t("msa.allowed") : t("msa.refused")}
                    </Badge>
                  </td>
                  <td>
                    {assessment.reasons.length
                      ? assessment.reasons
                          .map((reason) => translateDynamic(locale, `msa.reason.${reason}`))
                          .join(" · ")
                      : t("msa.none")}
                    {assessment.derogationId ? ` · ${t("msa.derogationApplied")}` : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>{t("msa.refusalDefault")}</p>
      </Card>
      <Card title={t("msa.calibrations")} description={t("msa.calibrationsHelp")}>
        {calibrations.length ? (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>{t("msa.performedAt")}</th>
                  <th>{t("msa.dueAt")}</th>
                  <th>{t("msa.result")}</th>
                  <th>{t("msa.certificate")}</th>
                </tr>
              </thead>
              <tbody>
                {calibrations.map((calibration) => (
                  <tr key={calibration.id}>
                    <td>{calibration.performedAt}</td>
                    <td>{calibration.dueAt}</td>
                    <td>
                      <Badge tone={calibration.passed ? "tone-green" : "tone-red"}>
                        {calibration.passed ? t("msa.passed") : t("msa.failed")}
                      </Badge>
                    </td>
                    <td>{calibration.certificate}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title={t("msa.noCalibration")} body={t("msa.noCalibrationHelp")} />
        )}
        {manage ? (
          <MsaForm
            kind="calibration"
            locale={locale}
            label={t("msa.recordCalibration")}
            hidden={{ instrumentId: id }}
            fields={[
              {
                name: "performedAt",
                label: t("msa.performedAt"),
                type: "date",
                required: true,
              },
              { name: "dueAt", label: t("msa.dueAt"), type: "date", required: true },
              {
                name: "passed",
                label: t("msa.result"),
                type: "select",
                required: true,
                options: [
                  { id: "true", label: t("msa.passed") },
                  { id: "false", label: t("msa.failed") },
                ],
              },
              {
                name: "certificate",
                label: t("msa.certificate"),
                required: true,
                help: t("msa.certificateHelp"),
              },
            ]}
          />
        ) : null}
      </Card>
      <Card title={t("msa.studies")} description={t("msa.studiesHelp")}>
        {studies.length ? (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>{t("msa.studyKind")}</th>
                  <th>{t("msa.characteristic")}</th>
                  <th>{t("msa.ruleVersion")}</th>
                  <th>{t("msa.metrics")}</th>
                  <th>{t("msa.conclusion")}</th>
                </tr>
              </thead>
              <tbody>
                {studies.map(({ study, rules: rule }) => {
                  const kappa = metric(study.result, "kappa");
                  const agreement = metric(study.result, "agreement");
                  const percentRr = metric(study.result, "percentRr");
                  const ndc = metric(study.result, "ndc");
                  const bias = metric(study.result, "bias");
                  const deviation = metric(study.result, "standardDeviation");
                  const tStatistic = metric(study.result, "tStatistic");
                  const slope = metric(study.result, "slope");
                  const rSquared = metric(study.result, "rSquared");
                  const residual = metric(study.result, "residualStandardDeviation");
                  const shown = (value: number | null, digits = 3) =>
                    value === null ? t("msa.indeterminate") : value.toFixed(digits);
                  const metrics =
                    study.kind === "attribute"
                      ? `κ ${shown(kappa)} · ${t("msa.agreement")} ${agreement === null ? t("msa.indeterminate") : (agreement * 100).toFixed(1)}%`
                      : study.kind === "bias"
                        ? `${t("msa.bias")} ${shown(bias)} · ${t("msa.standardDeviation")} ${shown(deviation)} · ${t("msa.tStatistic")} ${shown(tStatistic)}`
                        : study.kind === "linearity" || study.kind === "stability"
                          ? `${t("msa.slope")} ${shown(slope)} · ${t("msa.rSquared")} ${shown(rSquared)} · ${t("msa.residual")} ${shown(residual)}`
                          : `%R&R ${shown(percentRr, 2)} · ndc ${shown(ndc)}`;
                  return (
                    <tr key={study.id}>
                      <td>
                        <Link href={`/msa/studies/${study.id}`}>
                          {translateDynamic(locale, `msa.kind.${study.kind}`)}
                        </Link>
                      </td>
                      <td>{characteristicLabel(study.characteristicId)}</td>
                      <td>
                        {rule.code} · v{rule.version}
                      </td>
                      <td>{metrics}</td>
                      <td>
                        <Badge tone="tone-amber">{t("msa.exploratory")}</Badge>{" "}
                        <Badge tone={study.acceptable === true ? "tone-green" : "tone-slate"}>
                          {study.acceptable === true
                            ? t("msa.ruleMet")
                            : study.acceptable === false
                              ? t("msa.ruleNotMet")
                              : study.kind === "bias" ||
                                  study.kind === "linearity" ||
                                  study.kind === "stability"
                                ? t("msa.noThreshold")
                                : t("msa.noValidatedRule")}
                        </Badge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title={t("msa.noStudy")} body={t("msa.noStudyHelp")} />
        )}
        {manage ? (
          <MsaForm
            kind="study"
            locale={locale}
            label={t("msa.recordStudy")}
            hidden={{ instrumentId: id }}
            fields={[
              {
                name: "kindValue",
                label: t("msa.studyKind"),
                type: "select",
                required: true,
                options: [
                  { id: "anova", label: t("msa.kind.anova") },
                  { id: "average_range", label: t("msa.kind.average_range") },
                  { id: "attribute", label: t("msa.kind.attribute") },
                  { id: "bias", label: t("msa.kind.bias") },
                  { id: "linearity", label: t("msa.kind.linearity") },
                  { id: "stability", label: t("msa.kind.stability") },
                ],
              },
              {
                name: "ruleSetId",
                label: t("msa.ruleSet"),
                type: "select",
                required: true,
                options: rules.map((rule) => ({
                  id: rule.id,
                  label: `${rule.code} · v${rule.version}${rule.validated ? "" : ` · ${t("msa.exploratory")}`}`,
                })),
              },
              {
                name: "characteristicId",
                label: t("msa.characteristic"),
                type: "select",
                options: canonical.map((row) => ({
                  id: row.id,
                  label: `${row.code} — ${row.name}${row.unit ? ` (${row.unit})` : ""}`,
                })),
                help: t("msa.characteristicHelp"),
              },
              {
                name: "observations",
                label: t("msa.observations"),
                type: "textarea",
                required: true,
                help: t("msa.observationsHelp"),
                placeholder:
                  '[{"part":"A","appraiser":"X","values":[1.0,1.1]}] ou {"reference":10,"measurements":[9.9,10.1]} ou {"series":[{"at":"2026-12-01","measurements":[10]}]}',
              },
              {
                name: "rangeConstants",
                label: t("msa.rangeConstants"),
                type: "textarea",
                help: t("msa.rangeConstantsHelp"),
                placeholder: '{"repeatability":1,"reproducibility":1,"partVariation":1}',
              },
            ]}
          />
        ) : null}
      </Card>
      <Card title={t("msa.derogations")} description={t("msa.derogationsHelp")}>
        {derogations.length ? (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>{t("msa.ruleSet")}</th>
                  <th>{t("msa.reason")}</th>
                  <th>{t("msa.expiresAt")}</th>
                  <th>{t("msa.status")}</th>
                </tr>
              </thead>
              <tbody>
                {derogations.map(({ grant, rules: rule }) => (
                  <tr key={grant.id}>
                    <td>
                      {rule.code} · v{rule.version}
                    </td>
                    <td>{grant.reason}</td>
                    <td>{dateTime(grant.expiresAt)}</td>
                    <td>
                      <Badge tone={grant.expiresAt > now ? "tone-amber" : "tone-slate"}>
                        {grant.expiresAt > now ? t("msa.active") : t("msa.expired")}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title={t("msa.noDerogation")} />
        )}
        {canConfigure && instrument.status === "active" ? (
          derogationRules.length ? (
            <MsaForm
              kind="derogation"
              locale={locale}
              label={t("msa.grantDerogation")}
              hidden={{ instrumentId: id }}
              fields={[
                {
                  name: "ruleSetId",
                  label: t("msa.ruleSet"),
                  type: "select",
                  required: true,
                  options: derogationRules.map((rule) => ({
                    id: rule.id,
                    label: `${rule.code} · v${rule.version}`,
                  })),
                },
                {
                  name: "reason",
                  label: t("msa.reason"),
                  type: "textarea",
                  required: true,
                  help: t("msa.derogationReasonHelp"),
                },
                {
                  name: "expiresAt",
                  label: t("msa.expiresAt"),
                  type: "datetime-local",
                  required: true,
                },
              ]}
            />
          ) : (
            <p>{t("msa.noDerogationPolicy")}</p>
          )
        ) : null}
        {manage ? (
          <MsaForm
            kind="withdraw"
            locale={locale}
            label={t("msa.withdraw")}
            hidden={{ instrumentId: id }}
            fields={[
              {
                name: "reason",
                label: t("msa.withdrawReason"),
                type: "textarea",
                required: true,
              },
            ]}
          />
        ) : null}
      </Card>
    </>
  );
}
