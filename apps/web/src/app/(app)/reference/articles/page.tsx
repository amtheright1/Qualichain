import Link from "next/link";
import { IndustrialForm, IndustrialPanel } from "@/components/industrial-form";
import { AccessDenied, Badge, PageHeader } from "@/components/ui";
import { createTranslator, getLocale } from "@/lib/i18n";
import {
  industrialLabels,
  industrialItemTypes as itemTypes,
} from "@/lib/industrial-reference-labels";
import {
  type ReferenceQuery,
  referenceWorkspace,
  scopeKey,
  workspaceArticles,
} from "@/lib/reference-workspace";
import { listIndustrialFamilies } from "@/server/industrial-catalogue";
import {
  hasOrganizationReferencePermission,
  listIndustrialScopes,
  listReusableIndustrialRevisions,
} from "@/server/industrial-reference";
import { listIndustrialSavedViews } from "@/server/industrial-table-actions";
import { actorHasPermission } from "@/server/services";
import { DirectoryControls } from "../directory-controls";
import { IndustrialTable, ReferenceBreadcrumb, ReferenceScope } from "../industrial-ui";

export default async function ArticlesPage({
  searchParams,
}: {
  searchParams: Promise<ReferenceQuery>;
}) {
  const query = await searchParams;
  const work = await referenceWorkspace(query);
  const locale = await getLocale();
  const t = createTranslator(locale);
  const tr = industrialLabels(locale);
  if (!work.allowed)
    return (
      <AccessDenied
        title={t("common.forbiddenTitle")}
        body={t("common.forbiddenBody")}
        backLabel={t("common.backToDashboard")}
      />
    );
  const globalCatalogue =
    !work.scope && hasOrganizationReferencePermission(work.actor, "reference:read");
  const [articles, views, families] = await Promise.all([
    workspaceArticles(work),
    globalCatalogue ? listIndustrialSavedViews(work.db, work.actor, "articles") : [],
    globalCatalogue ? listIndustrialFamilies(work.db, work.actor) : [],
  ]);
  const define = hasOrganizationReferencePermission(work.actor, "reference:define");
  const create =
    !work.scope &&
    !work.actor.siteId &&
    (define || actorHasPermission(work.actor, "reference:write"));
  const reuseScopes = work.scope?.projectId
    ? await listIndustrialScopes(work.db, work.actor, "reference:reuse")
    : [];
  const selectedScope = work.scope;
  const reusable =
    selectedScope?.projectId &&
    reuseScopes.some((scope) => scopeKey(scope) === scopeKey(selectedScope))
      ? (await listReusableIndustrialRevisions(work.db, work.actor, selectedScope)).filter(
          (item) =>
            !articles.some((article) =>
              article.revisions.some((revision) => revision.id === item.id),
            ),
        )
      : [];
  return (
    <>
      <ReferenceBreadcrumb locale={locale} items={[{ label: tr("articles") }]} />
      <PageHeader
        title={tr("articles")}
        actions={
          <div className="industrial-toolbar">
            {globalCatalogue && define && (
              <IndustrialPanel title={tr("newFamily")} locale={locale}>
                <IndustrialForm
                  locale={locale}
                  operation="family"
                  fields={[
                    { name: "code", label: tr("code"), required: true },
                    { name: "name", label: tr("designation"), required: true },
                    {
                      name: "parentId",
                      label: tr("parentFamily"),
                      type: "select",
                      options: families
                        .filter((item) => !item.archived)
                        .map((item) => ({ value: item.id, label: `${item.code} · ${item.name}` })),
                    },
                  ]}
                />
              </IndustrialPanel>
            )}
            {create && (
              <IndustrialPanel title={tr("newArticle")} locale={locale}>
                <IndustrialForm
                  operation="product"
                  locale={locale}
                  fields={[
                    { name: "code", label: tr("code"), required: true },
                    { name: "name", label: tr("designation"), required: true },
                    ...(define
                      ? [
                          {
                            name: "itemType",
                            label: tr("type"),
                            type: "select" as const,
                            options: itemTypes
                              .slice(0, -1)
                              .map((value) => ({ value, label: tr(value) })),
                          },
                        ]
                      : []),
                    { name: "description", label: t("common.description"), type: "textarea" },
                  ]}
                />
              </IndustrialPanel>
            )}
            {work.scope?.projectId && reusable.length > 0 && (
              <IndustrialPanel title={tr("reuse")} locale={locale}>
                <IndustrialForm
                  operation="attach"
                  locale={locale}
                  hidden={{ siteId: work.scope.siteId, projectId: work.scope.projectId }}
                  fields={[
                    {
                      name: "revisionId",
                      label: tr("reusable"),
                      type: "select",
                      required: true,
                      options: reusable.map((item) => ({
                        value: item.id,
                        label: `${item.code} · ${item.designation} · ${item.revision}`,
                      })),
                    },
                  ]}
                />
              </IndustrialPanel>
            )}
          </div>
        }
      />
      <div className="stack">
        <ReferenceScope locale={locale} path="/reference/articles" work={work} />
        {families.length > 0 && (
          <details className="governance-detail">
            <summary>
              {tr("families")} ({families.length})
            </summary>
            <ul className="reference-list">
              {families.map((f) => (
                <li key={f.id}>
                  <strong>{f.code}</strong> · {f.name}
                  {f.parentId &&
                    " · " +
                      tr("parentFamily") +
                      " " +
                      families.find((row) => row.id === f.parentId)?.code}
                  <div className="industrial-toolbar">
                    <DirectoryControls
                      locale={locale}
                      row={f}
                      target="family"
                      define={define}
                      archive={hasOrganizationReferencePermission(work.actor, "reference:archive")}
                    />
                  </div>
                </li>
              ))}
            </ul>
          </details>
        )}
        <IndustrialTable
          locale={locale}
          query={query}
          path="/reference/articles"
          scope={work.scope ? scopeKey(work.scope) : undefined}
          columnSelector
          statusFilter
          savedViews={globalCatalogue ? { kind: "articles", items: views } : undefined}
          articleBulk={
            globalCatalogue && define
              ? itemTypes.slice(0, -1).map((value) => ({ value, label: tr(value) }))
              : undefined
          }
          columns={[
            { key: "code", label: tr("code") },
            { key: "name", label: tr("designation") },
            { key: "type", label: tr("type") },
            { key: "status", label: tr("status") },
            { key: "revisions", label: tr("revisions") },
          ]}
          filters={itemTypes.map((value) => ({ value, label: tr(value) }))}
          rows={articles.map((article) => ({
            id: article.id,
            sort: article.code,
            search: `${article.code} ${article.name} ${article.description ?? ""}`,
            filter: article.itemType,
            status: article.status,
            bulkRevision: article.status === "active" ? article.updatedAt.toISOString() : undefined,
            cells: {
              code: (
                <Link className="link" href={`/reference/articles/${article.id}${work.scopeParam}`}>
                  {article.code}
                </Link>
              ),
              name: article.name,
              type: tr(article.itemType),
              status: <Badge>{tr(article.status)}</Badge>,
              revisions: (
                <div className="revision-list">
                  {article.revisions.length
                    ? article.revisions.map((revision) => (
                        <Link className="revision-chip" key={revision.id} href={revision.href}>
                          {revision.revision}
                        </Link>
                      ))
                    : "—"}
                </div>
              ),
            },
          }))}
        />
      </div>
    </>
  );
}
