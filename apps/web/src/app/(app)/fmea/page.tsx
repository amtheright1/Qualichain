import { hasPermission } from "@qualichain/domain";
import Link from "next/link";
import { AccessDenied, Card, EmptyState, PageHeader } from "@/components/ui";
import { createTranslator, getLocale } from "@/lib/i18n";
import { listApqpProjects } from "@/server/apqp-services";
import { requireRequestContext } from "@/server/session";

export default async function FmeaProjectsPage() {
  const { db, actor } = await requireRequestContext();
  const locale = await getLocale();
  const t = createTranslator(locale);
  const projects = await listApqpProjects(db, actor, "fmea:read");
  if (!projects.length && !hasPermission(actor.role, "fmea:read"))
    return (
      <AccessDenied
        title={t("common.forbiddenTitle")}
        body={t("common.forbiddenBody")}
        backLabel={t("common.backToDashboard")}
      />
    );
  return (
    <>
      <PageHeader
        title={t("fmea.title")}
        subtitle={t("fmea.subtitle")}
        actions={
          hasPermission(actor.role, "fmea:read") ? (
            <Link className="btn btn-secondary" href="/fmea/catalog">
              {t("fmea.catalog")}
            </Link>
          ) : null
        }
      />
      <Card title={t("fmea.projects")}>
        {projects.length ? (
          projects.map((project) => (
            <p key={project.id}>
              <Link href={`/fmea/projects/${project.id}`}>
                {project.code} — {project.name}
              </Link>
            </p>
          ))
        ) : (
          <EmptyState
            title={
              locale === "fr" ? "Aucun projet AMDEC accessible." : "No accessible FMEA projects."
            }
          />
        )}
      </Card>
    </>
  );
}
