import { controlPlanExitCriteria } from "@qualichain/db/schema";
import { hasPermission } from "@qualichain/domain";
import { and, eq, inArray } from "drizzle-orm";
import Link from "next/link";
import { AccessDenied, Card, EmptyState, PageHeader } from "@/components/ui";
import { createTranslator, getLocale } from "@/lib/i18n";
import { translateDynamic } from "@/lib/i18n/dictionaries";
import { listPlanPhaseProfiles, PLAN_PHASE_CODES } from "@/server/control-plan-services";
import { customerRules } from "@/server/customer-rules";
import { requireRequestContext } from "@/server/session";
import { type PlanField, PlanForm } from "../plan-form";

export default async function ControlPlanPhasesPage() {
  const { db, actor } = await requireRequestContext();
  const locale = await getLocale(),
    t = createTranslator(locale);
  if (!hasPermission(actor.role, "control_plan:read"))
    return (
      <AccessDenied
        title={t("common.forbiddenTitle")}
        body={t("common.forbiddenBody")}
        backLabel={t("common.backToDashboard")}
      />
    );
  const profiles = await listPlanPhaseProfiles(db, actor);
  const phaseIds = profiles.flatMap((profile) => profile.phases.map((phase) => phase.id));
  const criteria = phaseIds.length
    ? await db
        .select()
        .from(controlPlanExitCriteria)
        .where(
          and(
            eq(controlPlanExitCriteria.tenantId, actor.tenantId),
            inArray(controlPlanExitCriteria.phaseRuleId, phaseIds),
          ),
        )
    : [];
  const options = PLAN_PHASE_CODES.map((code) => ({
    id: code,
    label: translateDynamic(locale, `controlPlan.phase.${code}`),
  }));
  const requirements = await customerRules(db, actor, "control_plan");
  const fields: PlanField[] = [
    {
      name: "requirementId",
      label: locale === "fr" ? "Exigence client versionnée" : "Versioned customer requirement",
      type: "select",
      options: requirements,
    },
    { name: "name", label: t("controlPlan.name"), required: true },
    { name: "version", label: t("controlPlan.version"), required: true, type: "number", min: 1 },
    ...[0, 1, 2, 3].flatMap((index): PlanField[] => [
      {
        name: `phase${index}`,
        label: t("controlPlan.phaseNumber", { number: index + 1 }),
        type: "select",
        required: true,
        options,
      },
      {
        name: `criteria${index}`,
        label: t("controlPlan.exitCriteriaNumber", { number: index + 1 }),
        type: "textarea",
        required: true,
      },
    ]),
  ];
  return (
    <>
      <PageHeader
        title={t("controlPlan.phaseProfiles")}
        subtitle={t("controlPlan.phaseProfileHelp")}
        actions={
          <Link href="/control-plans" className="btn btn-secondary">
            {t("controlPlan.back")}
          </Link>
        }
      />
      <Card title={t("controlPlan.configuredProfiles")}>
        {profiles.length ? (
          profiles.map((profile) => (
            <div key={profile.id}>
              <h3>
                {profile.name} · v{profile.version}{" "}
                {requirements.find((r) => r.id === profile.requirementId)?.label}
              </h3>
              <ol>
                {profile.phases.map((phase) => (
                  <li key={phase.id}>
                    {translateDynamic(locale, `controlPlan.phase.${phase.phaseCode}`)}
                    <ul>
                      {criteria
                        .filter((criterion) => criterion.phaseRuleId === phase.id)
                        .map((criterion) => (
                          <li key={criterion.id}>{criterion.description}</li>
                        ))}
                    </ul>
                  </li>
                ))}
              </ol>
            </div>
          ))
        ) : (
          <EmptyState title={t("controlPlan.noProfiles")} />
        )}
      </Card>
      {actor.role === "admin_client" ? (
        <Card title={t("controlPlan.newProfile")} description={t("controlPlan.phaseCriteriaHelp")}>
          <PlanForm
            kind="phase_profile"
            locale={locale}
            label={t("common.create")}
            fields={fields}
          />
        </Card>
      ) : null}
    </>
  );
}
