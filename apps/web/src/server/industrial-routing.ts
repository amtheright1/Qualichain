import { randomUUID } from "node:crypto";
import {
  industrialLocations,
  industrialOperationUses,
  industrialResources,
  industrialRoutingEdges,
  industrialRoutingOperations,
  industrialRoutings,
  industrialRoutingVersions,
  msaInstruments,
  productRevisions,
  products,
  sites,
} from "@qualichain/db/schema";
import {
  industrialLocationSchema,
  industrialOperationUseSchema,
  industrialResourceSchema,
  industrialResourceStatusSchema,
  industrialRoutingChangeSchema,
  industrialRoutingEdgeRemovalSchema,
  industrialRoutingEdgeSchema,
  industrialRoutingOperationSchema,
  industrialRoutingSchema,
} from "@qualichain/validation";
import { and, asc, desc, eq, isNull, ne, sql } from "drizzle-orm";
import { assertOrganizationReferencePermission } from "./industrial-reference";
import {
  type Actor,
  type DbExecutor,
  isUniqueViolation,
  recordAudit,
  ServiceError,
} from "./services";

export async function industrialDirectory(db: DbExecutor, actor: Actor) {
  assertOrganizationReferencePermission(actor, "reference:read");
  const [siteRows, locations, resources, instruments] = await Promise.all([
    db
      .select({ id: sites.id, code: sites.code, name: sites.name, status: sites.status })
      .from(sites)
      .where(eq(sites.tenantId, actor.tenantId))
      .orderBy(asc(sites.code)),
    db
      .select()
      .from(industrialLocations)
      .where(eq(industrialLocations.tenantId, actor.tenantId))
      .orderBy(asc(industrialLocations.code)),
    db
      .select()
      .from(industrialResources)
      .where(eq(industrialResources.tenantId, actor.tenantId))
      .orderBy(asc(industrialResources.code)),
    db
      .select({
        id: msaInstruments.id,
        siteId: msaInstruments.siteId,
        code: msaInstruments.code,
        name: msaInstruments.name,
        status: msaInstruments.status,
        resolution: msaInstruments.resolution,
        unit: msaInstruments.unit,
      })
      .from(msaInstruments)
      .where(eq(msaInstruments.tenantId, actor.tenantId))
      .orderBy(asc(msaInstruments.code)),
  ]);
  return { sites: siteRows, locations, resources, instruments };
}

async function activeSite(db: DbExecutor, actor: Actor, siteId: string) {
  const [site] = await db
    .select({ id: sites.id })
    .from(sites)
    .where(
      and(eq(sites.tenantId, actor.tenantId), eq(sites.id, siteId), eq(sites.status, "active")),
    )
    .for("share");
  if (!site) throw new ServiceError("industrial_routing_context", 404);
}

function routingError(error: unknown): never {
  if (isUniqueViolation(error)) throw new ServiceError("industrial_catalogue_duplicate", 409);
  const cause = error instanceof Error && error.cause instanceof Error ? error.cause : error;
  if (cause instanceof Error && /^industrial_(routing|location)_/.test(cause.message))
    throw new ServiceError(cause.message, 409);
  if (
    cause &&
    typeof cause === "object" &&
    "code" in cause &&
    ["23503", "23514", "P0002"].includes(String(cause.code))
  )
    throw new ServiceError("industrial_routing_context", 409);
  throw error;
}

async function checkLocation(db: DbExecutor, actor: Actor, siteId: string, id?: string) {
  if (!id) return;
  const [row] = await db
    .select({ id: industrialLocations.id })
    .from(industrialLocations)
    .where(
      and(
        eq(industrialLocations.tenantId, actor.tenantId),
        eq(industrialLocations.siteId, siteId),
        eq(industrialLocations.id, id),
        eq(industrialLocations.archived, false),
      ),
    )
    .for("share");
  if (!row) throw new ServiceError("industrial_location_parent", 409);
}
export async function createIndustrialLocation(db: DbExecutor, actor: Actor, raw: unknown) {
  assertOrganizationReferencePermission(actor, "reference:define");
  const data = industrialLocationSchema.parse(raw),
    id = randomUUID();
  try {
    return await db.transaction(async (tx) => {
      await activeSite(tx, actor, data.siteId);
      await checkLocation(tx, actor, data.siteId, data.parentId);
      await tx.insert(industrialLocations).values({ id, tenantId: actor.tenantId, ...data });
      await audit(tx, actor, "reference.location_created", "industrial_location", id, data);
      return id;
    });
  } catch (error) {
    return routingError(error);
  }
}

export async function createIndustrialResource(db: DbExecutor, actor: Actor, raw: unknown) {
  assertOrganizationReferencePermission(actor, "reference:define");
  const data = industrialResourceSchema.parse(raw),
    id = randomUUID();
  try {
    return await db.transaction(async (tx) => {
      await activeSite(tx, actor, data.siteId);
      await checkLocation(tx, actor, data.siteId, data.locationId);
      await tx.insert(industrialResources).values({ id, tenantId: actor.tenantId, ...data });
      await audit(tx, actor, "reference.resource_created", "industrial_resource", id, data);
      return id;
    });
  } catch (error) {
    return routingError(error);
  }
}

export async function changeIndustrialResourceStatus(db: DbExecutor, actor: Actor, raw: unknown) {
  const data = industrialResourceStatusSchema.parse(raw);
  assertOrganizationReferencePermission(
    actor,
    data.status === "archived" ? "reference:archive" : "reference:define",
  );
  return db.transaction(async (tx) => {
    const [resource] = await tx
      .update(industrialResources)
      .set({
        status: data.status,
        updatedAt: sql`greatest(clock_timestamp(),date_trunc('milliseconds',${industrialResources.updatedAt}) + interval '1 millisecond')`,
      })
      .where(
        and(
          eq(industrialResources.tenantId, actor.tenantId),
          eq(industrialResources.id, data.resourceId),
          ne(industrialResources.status, "archived"),
          sql`date_trunc('milliseconds',${industrialResources.updatedAt})=${data.expectedUpdatedAt}::timestamptz`,
        ),
      )
      .returning({ id: industrialResources.id });
    if (!resource) throw new ServiceError("industrial_catalogue_conflict", 409);
    await audit(tx, actor, "reference.resource_status", "industrial_resource", resource.id, {
      status: data.status,
      reason: data.reason,
    });
  });
}

export async function listIndustrialRoutings(db: DbExecutor, actor: Actor, productId?: string) {
  assertOrganizationReferencePermission(actor, "reference:read");
  return db
    .select({
      version: industrialRoutingVersions,
      code: industrialRoutings.code,
      name: industrialRoutings.name,
      productCode: products.code,
      revision: productRevisions.revision,
      site: sites.name,
    })
    .from(industrialRoutingVersions)
    .innerJoin(
      industrialRoutings,
      and(
        eq(industrialRoutings.tenantId, industrialRoutingVersions.tenantId),
        eq(industrialRoutings.id, industrialRoutingVersions.routingId),
      ),
    )
    .innerJoin(
      products,
      and(
        eq(products.tenantId, industrialRoutingVersions.tenantId),
        eq(products.id, industrialRoutingVersions.productId),
      ),
    )
    .innerJoin(
      sites,
      and(
        eq(sites.tenantId, industrialRoutingVersions.tenantId),
        eq(sites.id, industrialRoutingVersions.siteId),
      ),
    )
    .leftJoin(
      productRevisions,
      and(
        eq(productRevisions.tenantId, industrialRoutingVersions.tenantId),
        eq(productRevisions.id, industrialRoutingVersions.productRevisionId),
      ),
    )
    .where(
      and(
        eq(industrialRoutingVersions.tenantId, actor.tenantId),
        productId ? eq(industrialRoutingVersions.productId, productId) : undefined,
      ),
    )
    .orderBy(
      asc(products.code),
      asc(industrialRoutings.code),
      desc(industrialRoutingVersions.version),
    );
}

export async function routingChildren(db: DbExecutor, actor: Actor, id: string) {
  const [operations, edges, uses] = await Promise.all([
    db
      .select()
      .from(industrialRoutingOperations)
      .where(
        and(
          eq(industrialRoutingOperations.tenantId, actor.tenantId),
          eq(industrialRoutingOperations.routingVersionId, id),
        ),
      )
      .orderBy(asc(industrialRoutingOperations.sequence)),
    db
      .select()
      .from(industrialRoutingEdges)
      .where(
        and(
          eq(industrialRoutingEdges.tenantId, actor.tenantId),
          eq(industrialRoutingEdges.routingVersionId, id),
        ),
      ),
    db
      .select()
      .from(industrialOperationUses)
      .where(
        and(
          eq(industrialOperationUses.tenantId, actor.tenantId),
          eq(industrialOperationUses.routingVersionId, id),
        ),
      ),
  ]);
  return { operations, edges, uses };
}

export async function getIndustrialRouting(db: DbExecutor, actor: Actor, id: string) {
  const routes = await listIndustrialRoutings(db, actor);
  const route = routes.find((row) => row.version.id === id);
  if (!route) return null;
  return {
    ...route,
    ...(await routingChildren(db, actor, id)),
    history: routes.filter((row) => row.version.routingId === route.version.routingId),
  };
}

export async function createIndustrialRouting(db: DbExecutor, actor: Actor, raw: unknown) {
  assertOrganizationReferencePermission(actor, "reference:define");
  const input = industrialRoutingSchema.parse(raw);
  try {
    return await db.transaction(async (tx) => {
      const id = randomUUID();
      if ("routingId" in input) {
        const [routing] = await tx
          .select({ id: industrialRoutings.id })
          .from(industrialRoutings)
          .where(
            and(
              eq(industrialRoutings.tenantId, actor.tenantId),
              eq(industrialRoutings.id, input.routingId),
            ),
          )
          .for("update");
        if (!routing) throw new ServiceError("industrial_catalogue_reference", 404);
        const [latest] = await tx
          .select()
          .from(industrialRoutingVersions)
          .where(
            and(
              eq(industrialRoutingVersions.tenantId, actor.tenantId),
              eq(industrialRoutingVersions.routingId, routing.id),
            ),
          )
          .orderBy(desc(industrialRoutingVersions.version))
          .limit(1);
        if (!latest?.sealedAt || latest.version !== input.expectedVersion)
          throw new ServiceError("industrial_catalogue_conflict", 409);
        await tx.insert(industrialRoutingVersions).values({
          id,
          tenantId: actor.tenantId,
          routingId: routing.id,
          productId: latest.productId,
          productRevisionId: latest.productRevisionId,
          siteId: latest.siteId,
          version: latest.version + 1,
          reason: input.reason,
          createdBy: actor.userId,
        });
        const { operations, edges, uses } = await routingChildren(tx, actor, latest.id);
        const copied = new Map(operations.map((item) => [item.id, randomUUID()]));
        for (const item of operations) {
          const operationId = copied.get(item.id);
          if (operationId)
            await tx
              .insert(industrialRoutingOperations)
              .values({ ...item, id: operationId, routingVersionId: id });
        }
        for (const edge of edges) {
          const fromId = copied.get(edge.fromId),
            toId = copied.get(edge.toId);
          if (!fromId || !toId) throw new ServiceError("industrial_routing_context", 409);
          await tx
            .insert(industrialRoutingEdges)
            .values({ ...edge, id: randomUUID(), routingVersionId: id, fromId, toId });
        }
        for (const use of uses) {
          const operationId = copied.get(use.operationId);
          if (!operationId) throw new ServiceError("industrial_routing_context", 409);
          await tx
            .insert(industrialOperationUses)
            .values({ ...use, id: randomUUID(), routingVersionId: id, operationId });
        }
      } else {
        await activeSite(tx, actor, input.siteId);
        const [product] = await tx
          .select({ id: products.id })
          .from(products)
          .where(
            and(
              eq(products.tenantId, actor.tenantId),
              eq(products.id, input.productId),
              eq(products.status, "active"),
            ),
          )
          .for("share");
        if (!product) throw new ServiceError("industrial_catalogue_reference", 404);
        const routingId = randomUUID();
        await tx.insert(industrialRoutings).values({
          id: routingId,
          tenantId: actor.tenantId,
          productId: product.id,
          code: input.code,
          name: input.name,
        });
        await tx.insert(industrialRoutingVersions).values({
          id,
          tenantId: actor.tenantId,
          routingId,
          productId: product.id,
          productRevisionId: input.productRevisionId,
          siteId: input.siteId,
          version: 1,
          reason: input.reason,
          createdBy: actor.userId,
        });
      }
      await audit(tx, actor, "reference.routing_created", "industrial_routing_version", id, input);
      return id;
    });
  } catch (error) {
    return routingError(error);
  }
}

async function changeRouting(
  db: DbExecutor,
  actor: Actor,
  input: { routingVersionId: string; expectedLock: number },
  action: string,
  work: (tx: DbExecutor, route: typeof industrialRoutingVersions.$inferSelect) => Promise<void>,
) {
  assertOrganizationReferencePermission(actor, "reference:define");
  try {
    await db.transaction(async (tx) => {
      const [route] = await tx
        .update(industrialRoutingVersions)
        .set({ lockVersion: sql`${industrialRoutingVersions.lockVersion}+1` })
        .where(
          and(
            eq(industrialRoutingVersions.tenantId, actor.tenantId),
            eq(industrialRoutingVersions.id, input.routingVersionId),
            eq(industrialRoutingVersions.lockVersion, input.expectedLock),
            isNull(industrialRoutingVersions.sealedAt),
          ),
        )
        .returning();
      if (!route) throw new ServiceError("industrial_catalogue_conflict", 409);
      await work(tx, route);
      await audit(tx, actor, action, "industrial_routing_version", route.id, input);
    });
  } catch (error) {
    routingError(error);
  }
}

export async function saveIndustrialRoutingOperation(db: DbExecutor, actor: Actor, raw: unknown) {
  const input = industrialRoutingOperationSchema.parse(raw);
  return changeRouting(db, actor, input, "reference.routing_operation_saved", async (tx, route) => {
    await checkLocation(tx, actor, route.siteId, input.workstationId);
    const { code, name, sequence } = input;
    const data = {
      code,
      name,
      sequence,
      cycleSeconds: input.cycleSeconds ?? null,
      workstationId: input.workstationId ?? null,
      sourceStepId: input.sourceStepId ?? null,
    };
    if (!input.operationId) {
      await tx.insert(industrialRoutingOperations).values({
        ...data,
        id: randomUUID(),
        tenantId: actor.tenantId,
        routingVersionId: route.id,
        siteId: route.siteId,
      });
    } else {
      const [row] = await tx
        .update(industrialRoutingOperations)
        .set(data)
        .where(
          and(
            eq(industrialRoutingOperations.tenantId, actor.tenantId),
            eq(industrialRoutingOperations.routingVersionId, route.id),
            eq(industrialRoutingOperations.id, input.operationId),
          ),
        )
        .returning({ id: industrialRoutingOperations.id });
      if (!row) throw new ServiceError("industrial_routing_context", 404);
    }
  });
}
export async function linkIndustrialRoutingEdge(db: DbExecutor, actor: Actor, raw: unknown) {
  const input = industrialRoutingEdgeSchema.parse(raw);
  return changeRouting(db, actor, input, "reference.routing_edge_created", async (tx, route) => {
    await tx.insert(industrialRoutingEdges).values({
      id: randomUUID(),
      tenantId: actor.tenantId,
      routingVersionId: route.id,
      fromId: input.fromId,
      toId: input.toId,
      kind: input.kind,
      label: input.label,
    });
  });
}

export async function removeIndustrialRoutingEdge(db: DbExecutor, actor: Actor, raw: unknown) {
  const input = industrialRoutingEdgeRemovalSchema.parse(raw);
  return changeRouting(db, actor, input, "reference.routing_edge_removed", async (tx, route) => {
    const [edge] = await tx
      .delete(industrialRoutingEdges)
      .where(
        and(
          eq(industrialRoutingEdges.tenantId, actor.tenantId),
          eq(industrialRoutingEdges.routingVersionId, route.id),
          eq(industrialRoutingEdges.id, input.edgeId),
        ),
      )
      .returning({ id: industrialRoutingEdges.id });
    if (!edge) throw new ServiceError("industrial_routing_context", 404);
  });
}
export async function addIndustrialOperationUse(db: DbExecutor, actor: Actor, raw: unknown) {
  const input = industrialOperationUseSchema.parse(raw);
  const columns = {
    resource: "resourceId",
    instrument: "instrumentId",
    specification: "specificationId",
    document: "documentVersionId",
    bom: "bomLineId",
  } as const;
  return changeRouting(db, actor, input, "reference.routing_use_created", async (tx, route) => {
    if (input.type === "resource" || input.type === "instrument") {
      const inventory = input.type === "resource" ? industrialResources : msaInstruments;
      const [item] = await tx
        .select({ id: inventory.id })
        .from(inventory)
        .where(
          and(
            eq(inventory.tenantId, actor.tenantId),
            eq(inventory.siteId, route.siteId),
            eq(inventory.id, input.targetId),
            eq(inventory.status, "active"),
          ),
        )
        .for("share");
      if (!item) throw new ServiceError("industrial_routing_context", 409);
    }
    await tx.insert(industrialOperationUses).values({
      id: randomUUID(),
      tenantId: actor.tenantId,
      routingVersionId: route.id,
      siteId: route.siteId,
      operationId: input.operationId,
      [columns[input.type]]: input.targetId,
    });
  });
}
export async function sealIndustrialRouting(db: DbExecutor, actor: Actor, raw: unknown) {
  const input = industrialRoutingChangeSchema.parse(raw);
  return changeRouting(db, actor, input, "reference.routing_sealed", async (tx, route) => {
    await tx
      .update(industrialRoutingVersions)
      .set({ sealedAt: new Date() })
      .where(
        and(
          eq(industrialRoutingVersions.tenantId, actor.tenantId),
          eq(industrialRoutingVersions.id, route.id),
        ),
      );
  });
}

async function audit(
  db: DbExecutor,
  actor: Actor,
  action: string,
  entityType: string,
  entityId: string,
  metadata: Record<string, unknown>,
) {
  await recordAudit(db, {
    tenantId: actor.tenantId,
    actorUserId: actor.userId,
    action,
    entityType,
    entityId,
    metadata,
  });
}
