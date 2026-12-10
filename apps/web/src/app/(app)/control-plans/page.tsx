import { hasPermission } from "@qualichain/domain";
import Link from "next/link";
import { AccessDenied, Card, EmptyState, PageHeader } from "@/components/ui";
import { createTranslator, getLocale } from "@/lib/i18n";
import { listApqpProjects } from "@/server/apqp-services";
import { requireRequestContext } from "@/server/session";

export default async function ControlPlansPage() {
  const { db, actor } = await requireRequestContext();
  const t = createTranslator(await getLocale());
  if (!hasPermission(actor.role, "control_plan:read"))
    return (
      <AccessDenied
        title={t("common.forbiddenTitle")}
        body={t("common.forbiddenBody")}
        backLabel={t("common.backToDashboard")}
      />
    );
  const projects = await listApqpProjects(db, actor);
  return (
    <>
      <PageHeader
        title={t("controlPlan.title")}
        subtitle={t("controlPlan.subtitle")}
        actions={
          <Link href="/control-plans/phases" className="btn btn-secondary">
            {t("controlPlan.phaseProfiles")}
          </Link>
        }
      />
      <Card title={t("controlPlan.projects")}>
        {projects.length ? (
          projects.map((project) => (
            <p key={project.id}>
              <Link href={`/control-plans/projects/${project.id}`}>
                {project.code} — {project.name}
              </Link>
            </p>
          ))
        ) : (
          <EmptyState title={t("controlPlan.emptyProjects")} />
        )}
      </Card>
    </>
  );
}
