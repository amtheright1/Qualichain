import Link from "next/link";
import { AccessDenied, Card, EmptyState, PageHeader } from "@/components/ui";
import { createTranslator, getLocale } from "@/lib/i18n";
import { industrialLabels } from "@/lib/industrial-reference-labels";
import {
  type ReferenceQuery,
  referenceWorkspace,
  workspaceArticles,
} from "@/lib/reference-workspace";
import { listApqpProjects } from "@/server/apqp-services";
import { listProjectAttachments } from "@/server/attachment-services";
import { hasOrganizationReferencePermission } from "@/server/industrial-reference";
import { actorHasPermission } from "@/server/services";
import { ReferenceBreadcrumb, ReferenceScope } from "../industrial-ui";

export default async function ReferenceDocuments({
  searchParams,
}: {
  searchParams: Promise<ReferenceQuery>;
}) {
  const work = await referenceWorkspace(await searchParams);
  const locale = await getLocale();
  const tr = industrialLabels(locale);
  const t = createTranslator(locale);
  const scope = work.scope;
  if (!work.allowed || !actorHasPermission(work.actor, "apqp:read")) {
    return (
      <AccessDenied
        title={t("common.forbiddenTitle")}
        body={t("common.forbiddenBody")}
        backLabel={t("common.backToDashboard")}
      />
    );
  }
  const [projects, articles] = await Promise.all([
    listApqpProjects(work.db, work.actor),
    workspaceArticles(work),
  ]);
  const revisions = new Set(
    articles.flatMap((item) => item.revisions.map((revision) => revision.id)),
  );
  const selected = projects.filter(
    (project) =>
      !scope ||
      (scope.projectId ? scope.projectId === project.id : scope.siteId === project.siteId),
  );
  const files = (
    await Promise.all(
      selected.map(async (project) => ({
        project,
        rows: (
          await listProjectAttachments(work.db, work.actor, project.id)
        ).filter((file) => revisions.has(file.productRevisionId)),
      })),
    )
  ).filter(({ rows }) => rows.length);
  return (
    <>
      <ReferenceBreadcrumb locale={locale} items={[{ label: tr("documents") }]} />
      <PageHeader
        title={tr("documents")}
        actions={
          !work.scope &&
          hasOrganizationReferencePermission(work.actor, "reference:read") && (
            <Link className="btn btn-primary" href="/reference/library">
              {tr("library")}
            </Link>
          )
        }
      />
      <div className="stack">
        <ReferenceScope locale={locale} path="/reference/documents" work={work} />
        {!files.length ? (
          <EmptyState title={tr("noRows")} />
        ) : (
          files.map(({ project, rows }) => (
            <Card title={project.name} key={project.id}>
              <ul className="reference-list">
                {rows.map((file) => (
                  <li key={file.id}>
                    <Link className="link" href={`/apqp/projects/${project.id}/files/${file.id}`}>
                      {file.originalName}
                    </Link>
                    {" · "}
                    {file.productCode} · {file.productRevision} / V{file.version}
                  </li>
                ))}
              </ul>
            </Card>
          ))
        )}
      </div>
    </>
  );
}
