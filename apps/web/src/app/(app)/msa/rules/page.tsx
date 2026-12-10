import { msaRuleSets } from "@qualichain/db/schema";
import { hasPermission } from "@qualichain/domain";
import { desc, eq } from "drizzle-orm";
import Link from "next/link";
import { AccessDenied, Alert, Badge, Card, EmptyState, PageHeader } from "@/components/ui";
import { createTranslator, getLocale } from "@/lib/i18n";
import { requireRequestContext } from "@/server/session";
import { MsaForm } from "../msa-form";

export default async function MsaRulesPage() {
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
  const rules = await db
    .select()
    .from(msaRuleSets)
    .where(eq(msaRuleSets.tenantId, actor.tenantId))
    .orderBy(desc(msaRuleSets.version), desc(msaRuleSets.createdAt));
  const canConfigure = hasPermission(actor.role, "msa:derogate");
  return (
    <>
      <PageHeader
        title={t("msa.rules")}
        subtitle={t("msa.rulesHelp")}
        actions={
          <Link href="/msa" className="btn btn-secondary">
            {t("msa.back")}
          </Link>
        }
      />
      <Alert tone="warning" title={t("msa.demoTitle")}>
        {t("msa.rulesDemoNotice")}
      </Alert>
      <Card title={t("msa.configuredRules")} description={t("msa.rulesVersionHelp")}>
        {rules.length ? (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>{t("msa.code")}</th>
                  <th>{t("msa.version")}</th>
                  <th>{t("msa.provenance")}</th>
                  <th>{t("msa.thresholds")}</th>
                  <th>{t("msa.derogationAllowed")}</th>
                  <th>{t("msa.status")}</th>
                </tr>
              </thead>
              <tbody>
                {rules.map((rule) => (
                  <tr key={rule.id}>
                    <td>{rule.code}</td>
                    <td>v{rule.version}</td>
                    <td>{rule.provenance}</td>
                    <td>
                      {t("msa.percentRrMax")}: {rule.maxPercentRr ?? t("msa.none")} ·{" "}
                      {t("msa.kappaMin")}: {rule.minKappa ?? t("msa.none")} · ndc ×{rule.ndcFactor}
                    </td>
                    <td>{rule.allowDerogation ? t("msa.yes") : t("msa.no")}</td>
                    <td>
                      <Badge tone={rule.validated ? "tone-green" : "tone-amber"}>
                        {rule.validated ? t("msa.validated") : t("msa.exploratory")}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title={t("msa.noRules")} body={t("msa.noRulesHelp")} />
        )}
      </Card>
      {canConfigure ? (
        <Card title={t("msa.newRule")} description={t("msa.newRuleHelp")}>
          <MsaForm
            kind="rule_set"
            locale={locale}
            label={t("common.create")}
            fields={[
              { name: "code", label: t("msa.code"), required: true },
              {
                name: "version",
                label: t("msa.version"),
                type: "number",
                required: true,
                min: 1,
              },
              {
                name: "provenance",
                label: t("msa.provenance"),
                required: true,
                help: t("msa.provenanceHelp"),
              },
              {
                name: "ndcFactor",
                label: t("msa.ndcFactor"),
                type: "number",
                required: true,
                min: 0,
                step: "any",
                help: t("msa.ndcFactorHelp"),
              },
              {
                name: "maxPercentRr",
                label: t("msa.percentRrMax"),
                type: "number",
                min: 0,
                step: "any",
              },
              {
                name: "minKappa",
                label: t("msa.kappaMin"),
                type: "number",
                min: -1,
                step: "any",
              },
              {
                name: "validated",
                label: t("msa.markValidated"),
                type: "checkbox",
                help: t("msa.markValidatedHelp"),
              },
              {
                name: "allowDerogation",
                label: t("msa.allowDerogation"),
                type: "checkbox",
                help: t("msa.allowDerogationHelp"),
              },
            ]}
          />
        </Card>
      ) : null}
    </>
  );
}
