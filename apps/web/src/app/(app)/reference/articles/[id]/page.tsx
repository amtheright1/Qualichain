import { auditEvents } from "@qualichain/db/schema";
import { and, desc, eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { IndustrialForm, IndustrialPanel } from "@/components/industrial-form";
import { Alert, Badge, Card, EmptyState, PageHeader } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { createTranslator, getLocale, type MessageKey } from "@/lib/i18n";
import { industrialItemTypes, industrialLabels } from "@/lib/industrial-reference-labels";
import {
  type ReferenceQuery,
  referenceWorkspace,
  UUID_PATTERN,
  workspaceArticles,
  workspaceSpecifications,
} from "@/lib/reference-workspace";
import { canUseProjectModule } from "@/server/apqp-services";
import { listProjectAttachments } from "@/server/attachment-services";
import {
  hasOrganizationReferencePermission,
  listVisibleRevisionContexts,
} from "@/server/industrial-reference";
import { listProductRevisions } from "@/server/reference-services";
import { actorHasPermission } from "@/server/services";
import { ReferenceBreadcrumb } from "../../industrial-ui";
import { ArticlePassport } from "../article-passport";
import { CatalogueDetails } from "../catalogue-details";

export default async function ArticlePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<ReferenceQuery>;
}) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  if (!UUID_PATTERN.test(id)) notFound();
  const work = await referenceWorkspace(query);
  const article = (await workspaceArticles(work)).find((item) => item.id === id);
  if (!article) notFound();
  const locale = await getLocale();
  const t = createTranslator(locale);
  const tr = industrialLabels(locale);
  const editable = !work.scope && article.status === "active";
  const define = editable && hasOrganizationReferencePermission(work.actor, "reference:define");
  const history =
    !work.scope && hasOrganizationReferencePermission(work.actor, "reference:history");
  const legacyRevisions =
    !work.scope && work.legacy
      ? await listProductRevisions(work.db, work.actor, { productId: id })
      : [];
  const revisionIds = new Set(article.revisions.map((revision) => revision.id));
  const contexts = (
    await Promise.all(
      article.revisions.map((revision) =>
        listVisibleRevisionContexts(work.db, work.actor, revision.id),
      ),
    )
  )
    .flat()
    .filter(
      (row) =>
        !work.scope || (row.siteId === work.scope.siteId && row.projectId === work.scope.projectId),
    );
  const projectIds = new Set([
    ...contexts.map((context) => context.projectId),
    ...legacyRevisions.map((revision) => revision.projectId),
  ]);
  const files = actorHasPermission(work.actor, "apqp:read")
    ? (
        await Promise.all(
          [...projectIds].flatMap((projectId) =>
            projectId
              ? [
                  (async () =>
                    (await canUseProjectModule(work.db, work.actor, projectId, "apqp:read"))
                      ? (
                          await listProjectAttachments(work.db, work.actor, projectId)
                        ).map((file) => ({ ...file, projectId }))
                      : [])(),
                ]
              : [],
          ),
        )
      )
        .flat()
        .filter((file) => revisionIds.has(file.productRevisionId))
    : [];
  const events = history
    ? await work.db
        .select({
          action: auditEvents.action,
          id: auditEvents.id,
          occurred: auditEvents.occurredAt,
        })
        .from(auditEvents)
        .where(
          and(
            eq(auditEvents.tenantId, work.actor.tenantId),
            eq(auditEvents.entityId, article.id),
            eq(auditEvents.entityType, "product"),
          ),
        )
        .orderBy(desc(auditEvents.occurredAt))
        .limit(25)
    : [];
  const specifications = await workspaceSpecifications(work, article.id);
  const hidden = { productId: article.id, expectedUpdatedAt: article.updatedAt.toISOString() };
  return (
    <>
      <ReferenceBreadcrumb
        locale={locale}
        items={[
          { label: tr("articles"), href: `/reference/articles${work.scopeParam}` },
          { label: article.code },
        ]}
      />
      <PageHeader
        eyebrow={article.code}
        title={article.name}
        subtitle={article.description ?? undefined}
        actions={
          <div className="industrial-toolbar">
            {define && (
              <IndustrialPanel title={tr("editArticle")} locale={locale}>
                <IndustrialForm
                  operation="edit"
                  locale={locale}
                  hidden={hidden}
                  fields={[
                    {
                      name: "name",
                      label: tr("designation"),
                      initial: article.name,
                      required: true,
                    },
                    {
                      name: "itemType",
                      label: tr("type"),
                      type: "select",
                      initial: article.itemType === "unclassified" ? "" : article.itemType,
                      options: industrialItemTypes
                        .slice(0, -1)
                        .map((value) => ({ value, label: tr(value) })),
                    },
                    {
                      name: "description",
                      label: t("common.description"),
                      type: "textarea",
                      initial: article.description ?? "",
                    },
                  ]}
                />
              </IndustrialPanel>
            )}
            {editable && hasOrganizationReferencePermission(work.actor, "reference:archive") && (
              <IndustrialPanel title={tr("archive")} locale={locale}>
                <p>{tr("archiveBody")}</p>
                <IndustrialForm
                  operation="archive"
                  locale={locale}
                  hidden={hidden}
                  destructive
                  submitLabel={tr("archiveConfirm")}
                  fields={[
                    { name: "reason", label: tr("reason"), type: "textarea", required: true },
                  ]}
                />
              </IndustrialPanel>
            )}
          </div>
        }
      />
      {query.saved && <Alert tone="success">{tr("saved")}</Alert>}
      <div className="stack">
        {!work.scope && (
          <CatalogueDetails db={work.db} actor={work.actor} article={article} locale={locale} />
        )}
        {!work.scope && hasOrganizationReferencePermission(work.actor, "reference:read") && (
          <ArticlePassport
            db={work.db}
            actor={work.actor}
            id={article.id}
            specs={specifications}
            locale={locale}
          />
        )}
        <div className="revision-list">
          <Badge>{tr(article.itemType)}</Badge>
          <Badge>{tr(article.status)}</Badge>
        </div>
        <Card
          title={tr("revisions")}
          actions={
            editable &&
            (define || actorHasPermission(work.actor, "reference:write")) && (
              <IndustrialPanel title={tr("createRevision")} locale={locale}>
                <IndustrialForm
                  operation="revision"
                  locale={locale}
                  hidden={{ productId: article.id }}
                  fields={[
                    { name: "revision", label: t("common.revision"), required: true },
                    { name: "label", label: t("reference.form.revision.label") },
                    ...(define
                      ? [
                          {
                            name: "previousRevisionId",
                            label: tr("priorRevision"),
                            type: "select" as const,
                            options: article.revisions
                              .filter((item) => ["approved", "superseded"].includes(item.status))
                              .map((item) => ({ value: item.id, label: item.revision })),
                          },
                          { name: "changeReason", label: tr("reason") },
                        ]
                      : []),
                  ]}
                />
              </IndustrialPanel>
            )
          }
        >
          {article.revisions.length ? (
            <ul className="reference-list">
              {article.revisions.map((item) => (
                <li key={item.id} className="reference-item">
                  <Link className="link" href={item.href}>
                    {item.revision}
                  </Link>{" "}
                  <Badge>{t(`reference.status.${item.status}` as MessageKey)}</Badge>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title={tr("noRows")} />
          )}
        </Card>
        <Card title={tr("specifications")}>
          {specifications.length ? (
            <ul className="reference-list">
              {specifications.map((spec) => (
                <li key={spec.id}>
                  <Link className="link" href={spec.href}>
                    {spec.code} · {spec.name} · {spec.revision} / V{spec.version}
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title={tr("noRows")} />
          )}
        </Card>
        {contexts.length > 0 && (
          <Card title={tr("contexts")}>
            <ul className="reference-list">
              {contexts.map((row) => (
                <li key={row.id}>
                  <Link
                    className="link"
                    href={`/reference/revisions/${row.productRevisionId}?context=${row.id}`}
                  >
                    {row.siteName} · {row.projectName ?? tr("siteScope")}
                  </Link>{" "}
                  <Badge>{tr(row.origin)}</Badge>
                </li>
              ))}
            </ul>
          </Card>
        )}
        {files.length > 0 && (
          <Card title={tr("documents")}>
            <ul className="reference-list">
              {files.map((file) => (
                <li key={file.id}>
                  <Link className="link" href={`/apqp/projects/${file.projectId}/files/${file.id}`}>
                    {file.originalName} · V{file.version}
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        )}
        {history && (
          <Card title={t("workflow.history.title")}>
            <ul className="reference-list">
              {events.map((event) => (
                <li key={event.id}>
                  {formatDateTime(locale, event.occurred)} ·{" "}
                  {event.action === "product.created"
                    ? tr("newArticle")
                    : event.action === "reference.article_archived"
                      ? tr("archive")
                      : tr("editArticle")}
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>
    </>
  );
}
