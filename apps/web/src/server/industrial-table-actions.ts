import { randomUUID } from "node:crypto";
import { industrialSavedViews, products } from "@qualichain/db/schema";
import {
  industrialBulkArticleSchema,
  industrialSavedViewRemovalSchema,
  industrialSavedViewSchema,
} from "@qualichain/validation";
import { and, asc, eq, inArray } from "drizzle-orm";
import {
  assertOrganizationReferencePermission,
  updateIndustrialArticle,
} from "./industrial-reference";
import { type Actor, type DbExecutor, recordAudit, ServiceError } from "./services";

function ownViews(actor: Actor) {
  assertOrganizationReferencePermission(actor, "reference:read");
  return and(
    eq(industrialSavedViews.tenantId, actor.tenantId),
    eq(industrialSavedViews.userId, actor.userId),
  );
}

export async function listIndustrialSavedViews(
  db: DbExecutor,
  actor: Actor,
  kind: typeof industrialSavedViews.$inferSelect.tableKind,
) {
  const scope = ownViews(actor);
  return db
    .select({
      id: industrialSavedViews.id,
      name: industrialSavedViews.name,
      filters: industrialSavedViews.filters,
    })
    .from(industrialSavedViews)
    .where(and(scope, eq(industrialSavedViews.tableKind, kind)))
    .orderBy(asc(industrialSavedViews.name));
}

export async function saveIndustrialView(
  db: DbExecutor,
  actor: Actor,
  raw: { tableKind?: string; name?: string; query?: string },
) {
  ownViews(actor);
  if ((raw.query?.length ?? 0) > 1400) throw new ServiceError("invalid_input", 400);
  const query = new URLSearchParams(raw.query);
  const value = (key: string) => query.get(key) ?? undefined;
  const input = industrialSavedViewSchema.parse({
    tableKind: raw.tableKind,
    name: raw.name,
    filters: {
      q: value("q"),
      sort: value("sort"),
      size: value("size"),
      filter: value("filter"),
      status: value("status"),
      columns: query.get("columns") === "1",
      column: query.getAll("column"),
    },
  });
  await db
    .insert(industrialSavedViews)
    .values({ id: randomUUID(), tenantId: actor.tenantId, userId: actor.userId, ...input })
    .onConflictDoUpdate({
      target: [
        industrialSavedViews.tenantId,
        industrialSavedViews.userId,
        industrialSavedViews.tableKind,
        industrialSavedViews.name,
      ],
      set: { filters: input.filters },
    });
}

export async function deleteIndustrialView(db: DbExecutor, actor: Actor, raw: unknown) {
  const scope = ownViews(actor);
  const { tableKind, id } = industrialSavedViewRemovalSchema.parse(raw);
  await db
    .delete(industrialSavedViews)
    .where(
      and(scope, eq(industrialSavedViews.tableKind, tableKind), eq(industrialSavedViews.id, id)),
    );
}

export async function bulkUpdateIndustrialArticleType(db: DbExecutor, actor: Actor, raw: unknown) {
  assertOrganizationReferencePermission(actor, "reference:define");
  const { articles, itemType, reason } = industrialBulkArticleSchema.parse(raw);
  return db.transaction(async (tx) => {
    const rows = await tx
      .select()
      .from(products)
      .where(
        and(
          eq(products.tenantId, actor.tenantId),
          eq(products.status, "active"),
          inArray(
            products.id,
            articles.map((item) => item.id),
          ),
        ),
      )
      .orderBy(asc(products.id))
      .for("update");
    const versions = new Map(articles.map((item) => [item.id, item.revision]));
    if (
      rows.length !== articles.length ||
      rows.some((row) => row.updatedAt.toISOString() !== versions.get(row.id))
    )
      throw new ServiceError("industrial_article_conflict", 409);
    const changed = rows.filter((row) => row.itemType !== itemType);
    for (const row of changed)
      await updateIndustrialArticle(tx, actor, {
        productId: row.id,
        expectedUpdatedAt: row.updatedAt,
        name: row.name,
        description: row.description ?? undefined,
        itemType,
      });
    if (changed.length)
      await recordAudit(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        action: "reference.article_type_bulk_updated",
        entityType: "industrial_article_batch",
        entityId: randomUUID(),
        metadata: {
          itemType,
          reason,
          articles: changed.map((row) => ({ id: row.id, previous: row.itemType })),
        },
      });
    return changed.length;
  });
}
