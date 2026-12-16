import { randomUUID } from "node:crypto";
import {
  industrialBomLines,
  industrialBomVersions,
  productRevisions,
  products,
} from "@qualichain/db/schema";
import {
  industrialBomChangeSchema,
  industrialBomCreateSchema,
  industrialBomLineSchema,
  industrialBomRemoveSchema,
} from "@qualichain/validation";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { assertOrganizationReferencePermission } from "./industrial-reference";
import {
  type Actor,
  type DbExecutor,
  isUniqueViolation,
  recordAudit,
  ServiceError,
} from "./services";

export async function listIndustrialBoms(db: DbExecutor, actor: Actor, productId?: string) {
  assertOrganizationReferencePermission(actor, "reference:read");
  return db
    .select({
      bom: industrialBomVersions,
      code: products.code,
      article: products.name,
      revision: productRevisions.revision,
    })
    .from(industrialBomVersions)
    .innerJoin(
      products,
      and(
        eq(products.tenantId, industrialBomVersions.tenantId),
        eq(products.id, industrialBomVersions.productId),
      ),
    )
    .innerJoin(
      productRevisions,
      and(
        eq(productRevisions.tenantId, industrialBomVersions.tenantId),
        eq(productRevisions.id, industrialBomVersions.productRevisionId),
      ),
    )
    .where(
      and(
        eq(industrialBomVersions.tenantId, actor.tenantId),
        productId ? eq(industrialBomVersions.productId, productId) : undefined,
      ),
    )
    .orderBy(
      asc(products.code),
      asc(productRevisions.revision),
      desc(industrialBomVersions.version),
    );
}

async function selectLines(db: DbExecutor, actor: Actor, ids: string[]) {
  if (!ids.length) return [];
  return db
    .select({
      line: industrialBomLines,
      code: products.code,
      article: products.name,
      revision: productRevisions.revision,
    })
    .from(industrialBomLines)
    .innerJoin(
      products,
      and(
        eq(products.tenantId, industrialBomLines.tenantId),
        eq(products.id, industrialBomLines.componentId),
      ),
    )
    .leftJoin(
      productRevisions,
      and(
        eq(productRevisions.tenantId, industrialBomLines.tenantId),
        eq(productRevisions.id, industrialBomLines.componentRevisionId),
      ),
    )
    .where(
      and(
        eq(industrialBomLines.tenantId, actor.tenantId),
        inArray(industrialBomLines.bomVersionId, ids),
      ),
    )
    .orderBy(asc(industrialBomLines.position));
}

export async function getIndustrialBom(db: DbExecutor, actor: Actor, bomId: string) {
  const entry = (await listIndustrialBoms(db, actor)).find(({ bom }) => bom.id === bomId);
  if (!entry) return null;
  const direct = await selectLines(db, actor, [bomId]);
  const visited = new Set([bomId]);
  const children = new Map<string, typeof direct>();
  let frontier = direct;
  while (frontier.length) {
    const ids = new Set<string>();
    for (const { line } of frontier) {
      if (line.childBomVersionId && !visited.has(line.childBomVersionId)) {
        ids.add(line.childBomVersionId);
        visited.add(line.childBomVersionId);
      }
    }
    frontier = await selectLines(db, actor, [...ids]);
    for (const item of frontier) {
      const lines = children.get(item.line.bomVersionId) ?? [];
      lines.push(item);
      children.set(item.line.bomVersionId, lines);
    }
  }
  return { ...entry, direct, children };
}

export async function listIndustrialBomUsage(db: DbExecutor, actor: Actor, productId: string) {
  assertOrganizationReferencePermission(actor, "reference:read");
  const visited = new Set<string>();
  let parents: string[] = [];
  do {
    const rows = await db
      .selectDistinct({ id: industrialBomLines.bomVersionId })
      .from(industrialBomLines)
      .where(
        and(
          eq(industrialBomLines.tenantId, actor.tenantId),
          parents.length
            ? inArray(industrialBomLines.childBomVersionId, parents)
            : eq(industrialBomLines.componentId, productId),
        ),
      );
    parents = rows.map((row) => row.id).filter((id) => !visited.has(id));
    for (const parent of parents) visited.add(parent);
  } while (parents.length);
  return (await listIndustrialBoms(db, actor)).filter((row) => visited.has(row.bom.id));
}

export async function createIndustrialBom(db: DbExecutor, actor: Actor, raw: unknown) {
  assertOrganizationReferencePermission(actor, "reference:define");
  const input = industrialBomCreateSchema.parse(raw);
  return db.transaction(async (tx) => {
    const [revision] = await tx
      .select({ productId: products.id })
      .from(productRevisions)
      .innerJoin(
        products,
        and(
          eq(products.id, productRevisions.productId),
          eq(products.tenantId, productRevisions.tenantId),
        ),
      )
      .where(
        and(
          eq(productRevisions.tenantId, actor.tenantId),
          eq(productRevisions.id, input.revisionId),
          eq(products.status, "active"),
        ),
      )
      .for("update", { of: products });
    if (!revision) throw new ServiceError("industrial_catalogue_reference", 404);
    const [latest] = await tx
      .select()
      .from(industrialBomVersions)
      .where(
        and(
          eq(industrialBomVersions.tenantId, actor.tenantId),
          eq(industrialBomVersions.productRevisionId, input.revisionId),
        ),
      )
      .orderBy(desc(industrialBomVersions.version))
      .limit(1);
    if ((latest?.id ?? undefined) !== input.previousId || (latest && latest.status !== "sealed"))
      throw new ServiceError("industrial_bom_conflict", 409);
    const id = randomUUID(),
      version = (latest?.version ?? 0) + 1;
    await tx.insert(industrialBomVersions).values({
      id,
      tenantId: actor.tenantId,
      productId: revision.productId,
      productRevisionId: input.revisionId,
      createdBy: actor.userId,
      previousId: latest?.id,
      version,
      reason: input.reason,
    });
    if (latest) {
      const source = await tx
        .select()
        .from(industrialBomLines)
        .where(
          and(
            eq(industrialBomLines.tenantId, actor.tenantId),
            eq(industrialBomLines.bomVersionId, latest.id),
          ),
        );
      if (source.length)
        await tx
          .insert(industrialBomLines)
          .values(source.map((line) => ({ ...line, id: randomUUID(), bomVersionId: id })));
    }
    await recordAudit(tx, {
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      action: "reference.bom_draft_created",
      entityType: "industrial_bom",
      entityId: id,
      metadata: {
        revisionId: input.revisionId,
        version,
        previousId: input.previousId,
        reason: input.reason,
      },
    });
    return id;
  });
}

async function editBom<T>(
  db: DbExecutor,
  actor: Actor,
  raw: { bomId: string; expectedVersion: number },
  action: string,
  execute: (tx: DbExecutor) => Promise<T>,
  metadata: Record<string, unknown> = {},
) {
  assertOrganizationReferencePermission(actor, "reference:define");
  try {
    return await db.transaction(async (tx) => {
      const [parent] = await tx
        .update(industrialBomVersions)
        .set({ lockVersion: sql`${industrialBomVersions.lockVersion}+1` })
        .where(
          and(
            eq(industrialBomVersions.tenantId, actor.tenantId),
            eq(industrialBomVersions.id, raw.bomId),
            eq(industrialBomVersions.status, "draft"),
            eq(industrialBomVersions.lockVersion, raw.expectedVersion),
          ),
        )
        .returning({ id: industrialBomVersions.id });
      if (!parent) throw new ServiceError("industrial_bom_conflict", 409);
      const value = await execute(tx);
      await recordAudit(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        action,
        entityType: "industrial_bom",
        entityId: parent.id,
        metadata,
      });
      return value;
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw new ServiceError("industrial_bom_position", 409);
    const cause = error instanceof Error && error.cause instanceof Error ? error.cause : error;
    if (cause instanceof Error && /^industrial_bom_/.test(cause.message))
      throw new ServiceError(cause.message, 409);
    const sqlState = cause && typeof cause === "object" && "code" in cause ? cause.code : undefined;
    if (sqlState === "23503" || sqlState === "P0002")
      throw new ServiceError("industrial_catalogue_reference", 404);
    throw error;
  }
}
export async function saveIndustrialBomLine(db: DbExecutor, actor: Actor, raw: unknown) {
  const { bomId, expectedVersion, lineId, ...input } = industrialBomLineSchema.parse(raw);
  return editBom(
    db,
    actor,
    { bomId, expectedVersion },
    "reference.bom_line_saved",
    async (tx) => {
      const [component] = await tx
        .select({ id: products.id })
        .from(products)
        .where(
          and(
            eq(products.tenantId, actor.tenantId),
            eq(products.id, input.componentId),
            eq(products.status, "active"),
          ),
        )
        .for("share");
      if (!component) throw new ServiceError("industrial_catalogue_reference", 404);
      const values = {
        ...input,
        componentRevisionId: input.componentRevisionId ?? null,
        childBomVersionId: input.childBomVersionId ?? null,
      };
      if (input.childBomVersionId && !input.componentRevisionId) {
        const [child] = await tx
          .select({ id: industrialBomVersions.productRevisionId })
          .from(industrialBomVersions)
          .where(
            and(
              eq(industrialBomVersions.tenantId, actor.tenantId),
              eq(industrialBomVersions.id, input.childBomVersionId),
              eq(industrialBomVersions.productId, component.id),
            ),
          );
        if (!child) throw new ServiceError("industrial_catalogue_reference", 404);
        values.componentRevisionId = child.id;
      }
      if (!lineId) {
        const id = randomUUID();
        await tx
          .insert(industrialBomLines)
          .values({ ...values, id, tenantId: actor.tenantId, bomVersionId: bomId });
        return id;
      }
      const [line] = await tx
        .update(industrialBomLines)
        .set(values)
        .where(
          and(
            eq(industrialBomLines.tenantId, actor.tenantId),
            eq(industrialBomLines.id, lineId),
            eq(industrialBomLines.bomVersionId, bomId),
          ),
        )
        .returning({ id: industrialBomLines.id });
      if (!line) throw new ServiceError("industrial_catalogue_reference", 404);
      return line.id;
    },
    { lineId: lineId ?? null, ...input },
  );
}

export async function removeIndustrialBomLine(db: DbExecutor, actor: Actor, raw: unknown) {
  const input = industrialBomRemoveSchema.parse(raw);
  return editBom(
    db,
    actor,
    input,
    "reference.bom_line_removed",
    async (tx) => {
      const [line] = await tx
        .delete(industrialBomLines)
        .where(
          and(
            eq(industrialBomLines.tenantId, actor.tenantId),
            eq(industrialBomLines.bomVersionId, input.bomId),
            eq(industrialBomLines.id, input.lineId),
          ),
        )
        .returning({ id: industrialBomLines.id });
      if (!line) throw new ServiceError("industrial_catalogue_reference", 404);
    },
    { lineId: input.lineId },
  );
}

export async function sealIndustrialBom(db: DbExecutor, actor: Actor, raw: unknown) {
  const input = industrialBomChangeSchema.parse(raw);
  return editBom(db, actor, input, "reference.bom_sealed", async (tx) => {
    const [line] = await tx
      .select({ id: industrialBomLines.id })
      .from(industrialBomLines)
      .where(
        and(
          eq(industrialBomLines.tenantId, actor.tenantId),
          eq(industrialBomLines.bomVersionId, input.bomId),
        ),
      )
      .limit(1);
    if (!line) throw new ServiceError("industrial_bom_empty", 409);
    await tx
      .update(industrialBomVersions)
      .set({ status: "sealed", sealedAt: new Date(), sealedBy: actor.userId })
      .where(
        and(
          eq(industrialBomVersions.tenantId, actor.tenantId),
          eq(industrialBomVersions.id, input.bomId),
        ),
      );
  });
}
