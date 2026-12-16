import { hasPermission } from "@qualichain/domain";
import Link from "next/link";
import {
  AccessDenied,
  Alert,
  Badge,
  Card,
  EmptyState,
  PageHeader,
  StatCard,
} from "@/components/ui";
import { createTranslator, getLocale } from "@/lib/i18n";
import { translateDynamic } from "@/lib/i18n/dictionaries";
import { listApqpProjects } from "@/server/apqp-services";
import { customerRules } from "@/server/customer-rules";
import { requireRequestContext } from "@/server/session";
import { listAlerts, listSpcRuleSets } from "@/server/spc-services";
import { listAccessibleCharacteristics } from "@/server/spc-ui";
import { SpcForm } from "./spc-form";

const CHART_KINDS: Record<string, string> = {
  xbar_r: "spc.chartKind.xbar_r",
  xbar_s: "spc.chartKind.xbar_s",
  individuals: "spc.chartKind.individuals",
  p: "spc.chartKind.p",
  np: "spc.chartKind.np",
  c: "spc.chartKind.c",
  u: "spc.chartKind.u",
};

export default async function SpcPage() {
  const { db, actor } = await requireRequestContext();
  const locale = await getLocale(),
    t = createTranslator(locale);
  if (
    !hasPermission(actor.role, "quality:read") &&
    !(await listApqpProjects(db, actor, "quality:read")).length
  )
    return (
      <AccessDenied
        title={t("common.forbiddenTitle")}
        body={t("common.forbiddenBody")}
        backLabel={t("common.backToDashboard")}
      />
    );
  const [characteristics, ruleSets, openAlerts] = await Promise.all([
    listAccessibleCharacteristics(db, actor),
    hasPermission(actor.role, "quality:read") ? listSpcRuleSets(db, actor) : Promise.resolve([]),
    listAlerts(db, actor, { status: "open" }),
  ]);
  const accessibleIds = new Set(characteristics.map((characteristic) => characteristic.id));
  const alerts = openAlerts.filter((alert) => accessibleIds.has(alert.characteristicId));
  const requirements = await customerRules(db, actor, "spc");
  const canWrite = hasPermission(actor.role, "quality:write");
  return (
    <>
      <PageHeader
        title={t("spc.title")}
        subtitle={t("spc.subtitle")}
        actions={
          <Link href="/spc/alerts" className="btn btn-secondary">
            {t("spc.alerts")}
          </Link>
        }
      />
      <Alert tone="warning" title={t("spc.demoTitle")}>
        {t("spc.demoNotice")}
      </Alert>
      <div className="stats-grid">
        <StatCard label={t("spc.characteristics")} value={characteristics.length} />
        <StatCard label={t("spc.ruleSets")} value={ruleSets.length} tone="teal" />
        <StatCard
          label={t("spc.openAlerts")}
          value={alerts.length}
          tone={alerts.length ? "amber" : "default"}
        />
      </div>
      <Card title={t("spc.characteristics")} description={t("spc.characteristicsHelp")}>
        {characteristics.length ? (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>{t("spc.code")}</th>
                  <th>{t("spc.name")}</th>
                  <th>{t("spc.unit")}</th>
                  <th>{t("spc.limits")}</th>
                  <th>{t("spc.project")}</th>
                </tr>
              </thead>
              <tbody>
                {characteristics.map((characteristic) => (
                  <tr key={characteristic.id}>
                    <td>
                      <Link href={`/spc/characteristics/${characteristic.id}`}>
                        {characteristic.code}
                      </Link>
                    </td>
                    <td>{characteristic.name}</td>
                    <td>{characteristic.unit ?? t("spc.none")}</td>
                    <td>
                      {characteristic.lowerLimit ?? t("spc.none")} ·{" "}
                      {characteristic.upperLimit ?? t("spc.none")}
                    </td>
                    <td>
                      {characteristic.projectCode} — {characteristic.projectName}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title={t("spc.noCharacteristics")} body={t("spc.noCharacteristicsHelp")} />
        )}
      </Card>
      <Card title={t("spc.ruleSets")} description={t("spc.ruleSetsHelp")}>
        {ruleSets.length ? (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>{t("spc.code")}</th>
                  <th>{t("spc.version")}</th>
                  <th>{t("spc.chartKind")}</th>
                  <th>{t("spc.provenance")}</th>
                  <th>{t("spc.constants")}</th>
                  <th>{t("spc.rules")}</th>
                  <th>{t("spc.status")}</th>
                </tr>
              </thead>
              <tbody>
                {ruleSets.map((rule) => (
                  <tr key={rule.id}>
                    <td>
                      {rule.code} · {requirements.find((r) => r.id === rule.requirementId)?.label}
                    </td>
                    <td>v{rule.version}</td>
                    <td>{translateDynamic(locale, CHART_KINDS[rule.chartKind] ?? "spc.none")}</td>
                    <td>{rule.provenance}</td>
                    <td>
                      {Object.entries(rule.constants)
                        .map(([key, value]) => `${key}=${value}`)
                        .join(" · ")}
                    </td>
                    <td>
                      {rule.rules
                        .map((entry) => translateDynamic(locale, `spc.rule.${entry.kind}`))
                        .join(" · ")}
                    </td>
                    <td>
                      <Badge tone={rule.validated ? "tone-green" : "tone-amber"}>
                        {rule.validated ? t("spc.validated") : t("spc.notValidated")}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title={t("spc.noRuleSets")} body={t("spc.noRuleSetsHelp")} />
        )}
      </Card>
      {canWrite ? (
        <Card title={t("spc.newRuleSet")} description={t("spc.newRuleSetHelp")}>
          <SpcForm
            kind="rule_set"
            locale={locale}
            label={t("common.create")}
            fields={[
              {
                name: "requirementId",
                label:
                  locale === "fr" ? "Exigence client versionnée" : "Versioned customer requirement",
                type: "select",
                options: requirements,
              },
              { name: "code", label: t("spc.code"), required: true },
              {
                name: "version",
                label: t("spc.version"),
                type: "number",
                required: true,
                min: 1,
              },
              {
                name: "chartKind",
                label: t("spc.chartKind"),
                type: "select",
                required: true,
                options: [
                  { id: "xbar_r", label: t("spc.chartKind.xbar_r") },
                  { id: "xbar_s", label: t("spc.chartKind.xbar_s") },
                  { id: "individuals", label: t("spc.chartKind.individuals") },
                  { id: "p", label: t("spc.chartKind.p") },
                  { id: "np", label: t("spc.chartKind.np") },
                  { id: "c", label: t("spc.chartKind.c") },
                  { id: "u", label: t("spc.chartKind.u") },
                ],
              },
              {
                name: "provenance",
                label: t("spc.provenance"),
                required: true,
                help: t("msa.provenanceHelp"),
              },
              {
                name: "constants",
                label: t("spc.constantsJson"),
                type: "textarea",
                required: true,
                help: t("spc.constantsJsonHelp"),
                placeholder: t("spc.constantsPlaceholder"),
              },
              {
                name: "rules",
                label: t("spc.rulesJson"),
                type: "textarea",
                required: true,
                help: t("spc.rulesJsonHelp"),
                placeholder: t("spc.rulesPlaceholder"),
              },
              {
                name: "validated",
                label: t("spc.markValidated"),
                type: "checkbox",
                help: t("spc.markValidatedHelp"),
              },
            ]}
          />
        </Card>
      ) : null}
    </>
  );
}
