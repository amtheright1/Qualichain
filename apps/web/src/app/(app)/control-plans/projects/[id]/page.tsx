import { controlPlanRevisions, controlPlans, fmeaWorkflowEvents } from "@qualichain/db/schema";
import { and, desc, eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AccessDenied, Card, EmptyState, PageHeader } from "@/components/ui";
import { createTranslator, getLocale } from "@/lib/i18n";
import { translateDynamic } from "@/lib/i18n/dictionaries";
import { assertProjectModulePermission, canUseProjectModule } from "@/server/apqp-services";
import { listPlanPhaseProfiles } from "@/server/control-plan-services";
import { listFmeas } from "@/server/fmea-services";
import { requireRequestContext } from "@/server/session";
import { PlanForm } from "../../plan-form";

export default async function ControlPlanProjectPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { db, actor } = await requireRequestContext();
  const locale = await getLocale(),
    t = createTranslator(locale);
  if (!(await canUseProjectModule(db, actor, id, "control_plan:read")))
    return (
      <AccessDenied
        title={t("common.forbiddenTitle")}
        body={t("common.forbiddenBody")}
        backLabel={t("common.backToDashboard")}
      />
    );
  const project = await assertProjectModulePermission(db, actor, id, "control_plan:read", false);
  const canManage = await canUseProjectModule(db, actor, id, "control_plan:manage");
  if (!project) notFound();
  const [profiles, documents, plans, approvals] = await Promise.all([
    listPlanPhaseProfiles(db, actor, id),
    listFmeas(db, actor, id),
    db
      .select({ plan: controlPlans, revision: controlPlanRevisions })
      .from(controlPlans)
      .innerJoin(controlPlanRevisions, eq(controlPlanRevisions.planId, controlPlans.id))
      .where(
        and(
          eq(controlPlans.tenantId, actor.tenantId),
          eq(controlPlans.projectId, id),
          eq(controlPlanRevisions.tenantId, actor.tenantId),
        ),
      )
      .orderBy(desc(controlPlanRevisions.version)),
    db
      .select({ fmeaId: fmeaWorkflowEvents.fmeaId })
      .from(fmeaWorkflowEvents)
      .where(
        and(
          eq(fmeaWorkflowEvents.tenantId, actor.tenantId),
          eq(fmeaWorkflowEvents.action, "approved"),
        ),
      ),
  ]);
  const approved = new Set(approvals.map((row) => row.fmeaId));
  const sources = documents.filter(
    (row) => row.type === "pfmea" && row.status === "approved" && approved.has(row.id),
  );
  const current = plans.filter(({ revision }) => revision.status === "draft");
  return (
    <>
      <PageHeader
        eyebrow={t("controlPlan.title")}
        title={`${project.code} — ${project.name}`}
        actions={
          <Link href="/control-plans" className="btn btn-secondary">
            {t("controlPlan.back")}
          </Link>
        }
      />
      <Card title={t("controlPlan.documents")}>
        {current.length ? (
          current.map(({ plan, revision }) => (
            <p key={revision.id}>
              <Link href={`/control-plans/projects/${id}/revisions/${revision.id}`}>
                {plan.code} — {plan.name} · v{revision.version}
              </Link>
              {" · "}
              {translateDynamic(locale, `controlPlan.${revision.status}`)}
            </p>
          ))
        ) : (
          <EmptyState title={t("controlPlan.noDocuments")} />
        )}
        {plans.some(({ revision }) => revision.status === "superseded") ? (
          <details>
            <summary>{t("controlPlan.history")}</summary>
            {plans
              .filter(({ revision }) => revision.status === "superseded")
              .map(({ plan, revision }) => (
                <p key={revision.id}>
                  <Link href={`/control-plans/projects/${id}/revisions/${revision.id}`}>
                    {plan.code} · v{revision.version}
                  </Link>
                </p>
              ))}
          </details>
        ) : null}
      </Card>
      {canManage ? (
        <Card title={t("controlPlan.generate")} description={t("controlPlan.generateHelp")}>
          {!profiles.length ? (
            <p>
              <Link href="/control-plans/phases">{t("controlPlan.noProfiles")}</Link>
            </p>
          ) : null}
          {!sources.length ? <p>{t("controlPlan.noApprovedPfmea")}</p> : null}
          {profiles.length && sources.length ? (
            <PlanForm
              kind="generate"
              hidden={{ projectId: id }}
              locale={locale}
              label={t("controlPlan.generate")}
              fields={[
                { name: "code", label: t("controlPlan.code"), required: true },
                { name: "name", label: t("controlPlan.name"), required: true },
                {
                  name: "fmeaId",
                  label: t("controlPlan.source"),
                  type: "select",
                  required: true,
                  options: sources.map((source) => ({
                    id: source.id,
                    label: `${source.code} — ${source.name} · v${source.version}`,
                  })),
                },
                {
                  name: "profileId",
                  label: t("controlPlan.phaseProfile"),
                  type: "select",
                  required: true,
                  options: profiles.map((profile) => ({
                    id: profile.id,
                    label: `${profile.name} · v${profile.version}`,
                  })),
                },
              ]}
            />
          ) : null}
        </Card>
      ) : null}
    </>
  );
}
