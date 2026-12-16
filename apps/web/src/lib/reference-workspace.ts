import { notFound } from "next/navigation";
import {
  getIndustrialRevisionContext,
  listIndustrialRevisionsInScope,
  listIndustrialScopes,
} from "@/server/industrial-reference";
import { listCharacteristics, listProducts } from "@/server/reference-services";
import { actorHasPermission } from "@/server/services";
import { requireRequestContext } from "@/server/session";

export type ReferenceQuery = Record<string, string | string[] | undefined>;
export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const scopeKey = (scope: { siteId: string; projectId: string | null }) =>
  scope.projectId ? `project-${scope.projectId}` : `site-${scope.siteId}`;
export const refQuery = (value: string | string[] | undefined) =>
  typeof value === "string" ? value : "";

export async function referenceWorkspace(query: ReferenceQuery) {
  const context = await requireRequestContext();
  const { db, actor } = context;
  const scopes = await listIndustrialScopes(db, actor);
  const legacy = actor.industrialAccess !== false && actorHasPermission(actor, "reference:read");
  const requested = refQuery(query.scope);
  const scope = requested
    ? scopes.find((item) => scopeKey(item) === requested)
    : legacy
      ? undefined
      : scopes[0];
  if (requested && !scope) notFound();
  const scopeParam = scope ? `?scope=${scopeKey(scope)}` : "";
  return { ...context, scopes, scope, scopeParam, legacy, allowed: legacy || Boolean(scope) };
}

export async function workspaceArticles(work: Awaited<ReturnType<typeof referenceWorkspace>>) {
  if (!work.scope) {
    if (!work.legacy) return [];
    const products = await listProducts(work.db, work.actor);
    return products
      .filter((article) => !work.actor.siteId || article.revisions.length)
      .map((article) => ({
        ...article,
        revisions: article.revisions.map((revision) => ({
          ...revision,
          href: `/reference/revisions/${revision.id}`,
        })),
      }));
  }
  const revisions = await listIndustrialRevisionsInScope(work.db, work.actor, work.scope);
  const products = new Map<
    string,
    {
      id: string;
      code: string;
      name: string;
      description: string | null;
      itemType: (typeof revisions)[number]["itemType"];
      status: (typeof revisions)[number]["articleStatus"];
      updatedAt: Date;
      revisions: { id: string; revision: string; status: string; href: string }[];
    }
  >();
  for (const revision of revisions) {
    const article = products.get(revision.productId) ?? {
      id: revision.productId,
      code: revision.code,
      name: revision.designation,
      description: revision.description,
      itemType: revision.itemType,
      status: revision.articleStatus,
      updatedAt: revision.updatedAt,
      revisions: [],
    };
    article.revisions.push({
      id: revision.revisionId,
      revision: revision.revision,
      status: revision.status,
      href: `/reference/revisions/${revision.revisionId}?context=${revision.contextId}`,
    });
    products.set(article.id, article);
  }
  return [...products.values()];
}

export async function workspaceSpecifications(
  work: Awaited<ReturnType<typeof referenceWorkspace>>,
  articleId?: string,
) {
  if (!work.scope) {
    if (!work.legacy) return [];
    return (await listCharacteristics(work.db, work.actor))
      .filter((item) => !articleId || item.productId === articleId)
      .map((item) => ({
        ...item,
        version: item.specificationVersion,
        kind: item.specificationKind,
        codeArticle: item.productCode,
        href: `/reference/characteristics/${item.id}`,
      }));
  }
  const revisions = await listIndustrialRevisionsInScope(work.db, work.actor, work.scope);
  return (
    await Promise.all(
      revisions
        .filter((row) => !articleId || row.productId === articleId)
        .map(async (row) => {
          const result = await getIndustrialRevisionContext(work.db, work.actor, row.contextId);
          return result.specifications.map((item) => ({
            ...item,
            codeArticle: row.code,
            revision: row.revision,
            linkCount: item.operations.length,
            href: `/reference/revisions/${row.revisionId}?context=${row.contextId}#spec-${item.id}`,
          }));
        }),
    )
  ).flat();
}
