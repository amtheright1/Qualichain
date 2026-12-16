import { hasPermission } from "@qualichain/domain";
import Link from "next/link";
import { AccessDenied, Alert, Card, EmptyState, PageHeader } from "@/components/ui";
import { createTranslator, getLocale } from "@/lib/i18n";
import { translateDynamic } from "@/lib/i18n/dictionaries";
import { listApqpProjects } from "@/server/apqp-services";
import { requireRequestContext } from "@/server/session";

export default async function PpapPage() {
  const { db, actor } = await requireRequestContext();
  const locale = await getLocale();
  const t = createTranslator(locale);
  const projects = await listApqpProjects(db, actor, "ppap:read");
  if (!projects.length && !hasPermission(actor.role, "ppap:read"))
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
        title={translateDynamic(locale, "ppap.title")}
        subtitle={translateDynamic(locale, "ppap.subtitle")}
        actions={
          hasPermission(actor.role, "ppap:read") ? (
            <Link href="/ppap/profiles" className="btn btn-secondary">
              {translateDynamic(locale, "ppap.profiles")}
            </Link>
          ) : null
        }
      />
      <Alert tone="warning" title={translateDynamic(locale, "ppap.demoTitle")}>
        {translateDynamic(locale, "ppap.demoNotice")}
      </Alert>
      <Card
        title={translateDynamic(locale, "ppap.projects")}
        description={translateDynamic(locale, "ppap.projectsHelp")}
      >
        {projects.length ? (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>{translateDynamic(locale, "ppap.project")}</th>
                  <th>{translateDynamic(locale, "ppap.site")}</th>
                  <th>{translateDynamic(locale, "ppap.open")}</th>
                </tr>
              </thead>
              <tbody>
                {projects.map((project) => (
                  <tr key={project.id}>
                    <td>
                      {project.code} — {project.name}
                    </td>
                    <td>{project.siteCode ?? translateDynamic(locale, "ppap.none")}</td>
                    <td>
                      <Link
                        href={`/ppap/projects/${project.id}`}
                        className="btn btn-secondary btn-sm"
                      >
                        {translateDynamic(locale, "ppap.openProject")}
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title={translateDynamic(locale, "ppap.emptyProjects")} />
        )}
      </Card>
    </>
  );
}
