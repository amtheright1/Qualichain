import {
  characteristics,
  industrialBomLines,
  industrialBomVersions,
  industrialDocumentVersions,
  industrialLocations,
  industrialOperationUses,
  industrialResources,
  industrialRoutingEdges,
  industrialRoutingOperations,
  industrialRoutings,
  industrialRoutingVersions,
  msaInstruments,
  products,
  sites,
} from "@qualichain/db/schema";
import {
  industrialOperationUseSchema,
  industrialRoutingEdgeSchema,
  industrialRoutingOperationSchema,
  referenceCodeSchema,
} from "@qualichain/validation";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import {
  addIndustrialOperationUse,
  linkIndustrialRoutingEdge,
  saveIndustrialRoutingOperation,
} from "./industrial-routing";
import { type Actor, type DbExecutor, ServiceError } from "./services";

const useColumns = {
  specification: "specificationId",
  resource: "resourceId",
  document: "documentVersionId",
  instrument: "instrumentId",
  bom: "bomLineId",
} as const;
type Cells = Record<string, string | undefined>;
const code = (value?: string) => value?.toUpperCase() ?? "";
const key = (...parts: (string | number)[]) => JSON.stringify(parts);

function routingScope(db: DbExecutor, tenantId: string) {
  return db
    .select({
      id: industrialRoutingVersions.id,
      lock: industrialRoutingVersions.lockVersion,
      productId: industrialRoutingVersions.productId,
      revisionId: industrialRoutingVersions.productRevisionId,
      siteId: sql<string>`${sites.id}`.as("scope_site_id"),
      site: sql<string>`${sites.code}`.as("scope_site_code"),
      article: sql<string>`${products.code}`.as("scope_article_code"),
      code: sql<string>`${industrialRoutings.code}`.as("scope_routing_code"),
      version: industrialRoutingVersions.version,
      sealedAt: industrialRoutingVersions.sealedAt,
    })
    .from(industrialRoutingVersions)
    .innerJoin(
      industrialRoutings,
      and(
        eq(industrialRoutings.tenantId, tenantId),
        eq(industrialRoutings.id, industrialRoutingVersions.routingId),
      ),
    )
    .innerJoin(
      products,
      and(eq(products.tenantId, tenantId), eq(products.id, industrialRoutingVersions.productId)),
    )
    .innerJoin(
      sites,
      and(eq(sites.tenantId, tenantId), eq(sites.id, industrialRoutingVersions.siteId)),
    );
}

function routingEdges(db: DbExecutor, tenantId: string) {
  const outgoing = alias(industrialRoutingOperations, "outgoing");
  const incoming = alias(industrialRoutingOperations, "incoming");
  return db
    .select({
      versionId: industrialRoutingEdges.routingVersionId,
      from: outgoing.code,
      to: incoming.code,
      kind: industrialRoutingEdges.kind,
      label: industrialRoutingEdges.label,
    })
    .from(industrialRoutingEdges)
    .innerJoin(
      outgoing,
      and(eq(outgoing.tenantId, tenantId), eq(outgoing.id, industrialRoutingEdges.fromId)),
    )
    .innerJoin(
      incoming,
      and(eq(incoming.tenantId, tenantId), eq(incoming.id, industrialRoutingEdges.toId)),
    );
}

function canReach(graph: Map<string, string[]>, start: string, end: string) {
  const seen = new Set<string>();
  const pending = [start];
  for (const code of pending) {
    if (code === end) return true;
    if (seen.has(code)) continue;
    seen.add(code);
    pending.push(...(graph.get(code) ?? []));
  }
  return false;
}

function addEdge(graph: Map<string, string[]>, from: string, to: string) {
  const next = graph.get(from) ?? [];
  next.push(to);
  graph.set(from, next);
}

export async function prepareRoutingExchangeRows(db: DbExecutor, actor: Actor, rows: Cells[]) {
  const tenantId = actor.tenantId;
  const routes = await routingScope(db, tenantId).where(
    and(
      eq(industrialRoutingVersions.tenantId, tenantId),
      eq(products.status, "active"),
      eq(sites.status, "active"),
      inArray(
        products.code,
        rows.map((row) => code(row.articleCode)),
      ),
      inArray(
        industrialRoutings.code,
        rows.map((row) => code(row.routingCode)),
      ),
    ),
  );
  const ids = routes.map((row) => row.id);
  const byKey = new Map(routes.map((r) => [key(r.article, r.site, r.code, r.version), r]));
  const [operations, edges, stations] = await Promise.all([
    db
      .select()
      .from(industrialRoutingOperations)
      .where(
        and(
          eq(industrialRoutingOperations.tenantId, tenantId),
          inArray(industrialRoutingOperations.routingVersionId, ids),
        ),
      ),
    routingEdges(db, tenantId).where(
      and(
        eq(industrialRoutingEdges.tenantId, tenantId),
        inArray(industrialRoutingEdges.routingVersionId, ids),
      ),
    ),
    db
      .select()
      .from(industrialLocations)
      .where(
        and(
          eq(industrialLocations.tenantId, tenantId),
          eq(industrialLocations.kind, "station"),
          eq(industrialLocations.archived, false),
          inArray(
            industrialLocations.code,
            rows.map((row) => code(row.workstationCode)),
          ),
        ),
      ),
  ]);
  const candidateRoutes = rows.map((row) =>
    byKey.get(
      key(
        code(row.articleCode),
        code(row.siteCode),
        code(row.routingCode),
        Number(row.routingVersion),
      ),
    ),
  );
  const stationIds = new Map(stations.map((row) => [key(row.siteId, row.code), row.id]));
  const operationIds = new Map(
    operations.map((row) => [key(row.routingVersionId, row.code), row.id]),
  );
  const sequences = new Set(operations.map((row) => key(row.routingVersionId, row.sequence)));
  const seenEdges = new Set(
    edges.map((edge) => key(edge.versionId, edge.from, edge.to, edge.kind)),
  );
  const graphs = new Map<string, Map<string, string[]>>(ids.map((id) => [id, new Map()]));
  for (const edge of edges) {
    const graph = graphs.get(edge.versionId);
    if (graph && edge.kind !== "rework") addEdge(graph, edge.from, edge.to);
  }
  const counts = new Map<string, number>();
  for (const [index, row] of rows.entries()) {
    const route = candidateRoutes[index];
    if (!route) continue;
    if (row.rowType === "use") continue;
    const keys =
      row.rowType === "operation"
        ? [key(route.id, code(row.operationCode)), key(route.id, Number(row.sequence))]
        : [key(route.id, code(row.fromCode), code(row.toCode), row.edgeKind ?? "")];
    for (const id of keys) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  const planned = new Set(operationIds.keys());
  const prepared = rows.map((row, index) => {
    const route = candidateRoutes[index];
    const operationCode = code(row.operationCode);
    const fromCode = code(row.fromCode);
    const toCode = code(row.toCode);
    const candidate = {
      code: row.rowType === "edge" ? `${fromCode} → ${toCode}` : operationCode,
      name: (row.name ?? row.label ?? "").slice(0, 160),
      errors: [] as string[],
      data: undefined as Record<string, unknown> | undefined,
    };
    if (!route || route.sealedAt) candidate.errors.push("routingDraft");
    if (row.rowType === "use") return candidate;
    if (row.rowType !== "operation" && row.rowType !== "edge") candidate.errors.push("rowType");
    if (!route || candidate.errors.length || row.rowType === "edge") return candidate;
    const workstationId = stationIds.get(key(route.siteId, code(row.workstationCode)));
    const parsed = industrialRoutingOperationSchema.safeParse({
      ...row,
      code: operationCode,
      routingVersionId: route.id,
      expectedLock: route.lock,
      workstationId,
    });
    if (row.workstationCode && !workstationId) candidate.errors.push("workstationCode");
    if (
      operationIds.has(key(route.id, operationCode)) ||
      sequences.has(key(route.id, Number(row.sequence)))
    )
      candidate.errors.push("existing");
    if (
      (counts.get(key(route.id, operationCode)) ?? 0) > 1 ||
      (counts.get(key(route.id, Number(row.sequence))) ?? 0) > 1
    )
      candidate.errors.push("duplicate");
    for (const issue of parsed.error?.issues ?? [])
      candidate.errors.push(String(issue.path[0] ?? "row"));
    if (!candidate.errors.length && parsed.success) {
      planned.add(key(route.id, operationCode));
      candidate.data = { ...parsed.data, rowType: "operation" };
    }
    return candidate;
  });
  for (const [index, row] of rows.entries()) {
    const candidate = prepared[index];
    const route = candidateRoutes[index];
    if (!candidate || !route || candidate.errors.length || row.rowType !== "edge") continue;
    const from = code(row.fromCode);
    const to = code(row.toCode);
    for (const [field, endpoint] of [
      ["fromCode", from],
      ["toCode", to],
    ] as const) {
      if (!referenceCodeSchema.safeParse(endpoint).success || !planned.has(key(route.id, endpoint)))
        candidate.errors.push(field);
    }
    const parsed = industrialRoutingEdgeSchema.omit({ fromId: true, toId: true }).safeParse({
      routingVersionId: route.id,
      expectedLock: route.lock,
      kind: row.edgeKind,
      label: row.label,
    });
    for (const issue of parsed.error?.issues ?? [])
      candidate.errors.push(
        String(issue.path[0] === "kind" ? "edgeKind" : (issue.path[0] ?? "row")),
      );
    const edgeKey = key(route.id, from, to, row.edgeKind ?? "");
    if ((counts.get(edgeKey) ?? 0) > 1) candidate.errors.push("duplicate");
    if (seenEdges.has(edgeKey)) candidate.errors.push("existing");
    const graph = graphs.get(route.id);
    if (from === to || (row.edgeKind !== "rework" && graph && canReach(graph, to, from)))
      candidate.errors.push("routingCycle");
    if (!candidate.errors.length && parsed.success) {
      if (graph && parsed.data.kind !== "rework") addEdge(graph, from, to);
      candidate.data = { ...parsed.data, rowType: "edge", from, to };
    }
  }
  const uses = new Set<string>();
  for (const [index, row] of rows.entries()) {
    const candidate = prepared[index],
      route = candidateRoutes[index];
    if (!candidate || !route || candidate.errors.length || row.rowType !== "use") continue;
    const operationCode = code(row.operationCode);
    const input = industrialOperationUseSchema.omit({ operationId: true }).safeParse({
      routingVersionId: route.id,
      expectedLock: route.lock,
      type: row.useType,
      targetId: row.targetId,
    });
    if (!input.success || !planned.has(key(route.id, operationCode))) {
      candidate.errors.push("useTarget");
      continue;
    }
    const { type, targetId } = input.data;
    const useKey = key(route.id, operationCode, type, targetId);
    if (uses.has(useKey)) candidate.errors.push("duplicate");
    uses.add(useKey);
    const table = type === "resource" ? industrialResources : msaInstruments;
    const [valid] =
      type === "specification"
        ? await db
            .select({ id: characteristics.id })
            .from(characteristics)
            .where(
              and(
                eq(characteristics.tenantId, tenantId),
                eq(characteristics.productId, route.productId),
                eq(characteristics.id, targetId),
                route.revisionId
                  ? eq(characteristics.productRevisionId, route.revisionId)
                  : undefined,
              ),
            )
        : type === "document"
          ? await db
              .select({ id: industrialDocumentVersions.id })
              .from(industrialDocumentVersions)
              .where(
                and(
                  eq(industrialDocumentVersions.tenantId, tenantId),
                  eq(industrialDocumentVersions.id, targetId),
                  eq(industrialDocumentVersions.status, "approved"),
                ),
              )
          : type === "bom"
            ? await db
                .select({ id: industrialBomLines.id })
                .from(industrialBomLines)
                .innerJoin(
                  industrialBomVersions,
                  eq(industrialBomVersions.id, industrialBomLines.bomVersionId),
                )
                .where(
                  and(
                    eq(industrialBomLines.tenantId, tenantId),
                    eq(industrialBomLines.id, targetId),
                    eq(industrialBomVersions.tenantId, tenantId),
                    eq(industrialBomVersions.status, "sealed"),
                    eq(industrialBomVersions.productId, route.productId),
                    route.revisionId
                      ? eq(industrialBomVersions.productRevisionId, route.revisionId)
                      : undefined,
                  ),
                )
            : await db
                .select({ id: table.id })
                .from(table)
                .where(
                  and(
                    eq(table.id, targetId),
                    eq(table.tenantId, tenantId),
                    eq(table.siteId, route.siteId),
                    eq(table.status, "active"),
                  ),
                );
    if (!valid) candidate.errors.push("useTarget");
    const opId = operationIds.get(key(route.id, operationCode));
    if (opId) {
      const [existing] = await db
        .select({ id: industrialOperationUses.id })
        .from(industrialOperationUses)
        .where(
          and(
            eq(industrialOperationUses.tenantId, tenantId),
            eq(industrialOperationUses.operationId, opId),
            eq(industrialOperationUses[useColumns[type]], targetId),
          ),
        );
      if (existing) candidate.errors.push("existing");
    }
    if (!candidate.errors.length) candidate.data = { ...input.data, operationCode, rowType: "use" };
  }
  return prepared;
}

export async function confirmRoutingExchangeRows(
  db: DbExecutor,
  actor: Actor,
  rows: { data?: Record<string, unknown> }[],
) {
  const mutationCount = new Map<string, number>();
  const ordered = [...rows].sort(
    (a, b) =>
      String(a.data?.routingVersionId).localeCompare(String(b.data?.routingVersionId)) ||
      Number(a.data?.rowType !== "operation") - Number(b.data?.rowType !== "operation"),
  );
  for (const { data } of ordered) {
    const routeId = String(data?.routingVersionId);
    const count = mutationCount.get(routeId) ?? 0;
    const input = { ...data, expectedLock: Number(data?.expectedLock) + count };
    if (data?.rowType === "operation") {
      await saveIndustrialRoutingOperation(db, actor, input);
    } else if (data?.rowType === "use") {
      const [operation] = await db
        .select({ id: industrialRoutingOperations.id })
        .from(industrialRoutingOperations)
        .where(
          and(
            eq(industrialRoutingOperations.tenantId, actor.tenantId),
            eq(industrialRoutingOperations.routingVersionId, routeId),
            eq(industrialRoutingOperations.code, String(data.operationCode)),
          ),
        );
      if (!operation) throw new ServiceError("industrial_import_conflict", 409);
      await addIndustrialOperationUse(db, actor, { ...input, operationId: operation.id });
    } else {
      const from = String(data?.from);
      const to = String(data?.to);
      const operations = await db
        .select({ id: industrialRoutingOperations.id, code: industrialRoutingOperations.code })
        .from(industrialRoutingOperations)
        .where(
          and(
            eq(industrialRoutingOperations.tenantId, actor.tenantId),
            eq(industrialRoutingOperations.routingVersionId, routeId),
            inArray(industrialRoutingOperations.code, [from, to]),
          ),
        );
      const fromId = operations.find((row) => row.code === from)?.id;
      const toId = operations.find((row) => row.code === to)?.id;
      if (!fromId || !toId) throw new ServiceError("industrial_import_conflict", 409);
      await linkIndustrialRoutingEdge(db, actor, { ...input, fromId, toId });
    }
    mutationCount.set(routeId, count + 1);
  }
}

export async function exportRoutingExchangeRows(db: DbExecutor, actor: Actor) {
  const tenantId = actor.tenantId;
  const active = routingScope(db, tenantId)
    .where(and(eq(industrialRoutingVersions.tenantId, tenantId), eq(products.status, "active")))
    .as("active_routing");
  const [operations, edges] = await Promise.all([
    db
      .select({
        article: active.article,
        site: active.site,
        routing: active.code,
        version: active.version,
        operation: industrialRoutingOperations,
        station: industrialLocations.code,
      })
      .from(industrialRoutingOperations)
      .innerJoin(active, eq(active.id, industrialRoutingOperations.routingVersionId))
      .leftJoin(
        industrialLocations,
        and(
          eq(industrialLocations.tenantId, tenantId),
          eq(industrialLocations.id, industrialRoutingOperations.workstationId),
        ),
      )
      .where(eq(industrialRoutingOperations.tenantId, tenantId))
      .orderBy(
        asc(active.article),
        asc(active.site),
        asc(active.code),
        asc(active.version),
        asc(industrialRoutingOperations.sequence),
      )
      .limit(10001),
    routingEdges(db, tenantId)
      .innerJoin(active, eq(active.id, industrialRoutingEdges.routingVersionId))
      .where(eq(industrialRoutingEdges.tenantId, tenantId))
      .orderBy(
        asc(active.article),
        asc(active.site),
        asc(active.code),
        asc(active.version),
        asc(industrialRoutingEdges.fromId),
        asc(industrialRoutingEdges.toId),
        asc(industrialRoutingEdges.kind),
      )
      .limit(10001),
  ]);
  const routeIds = [...new Set(edges.map((edge) => edge.versionId))];
  const routes = new Map(
    (await db.select().from(active).where(inArray(active.id, routeIds))).map((route) => [
      route.id,
      route,
    ]),
  );
  const rows = operations.map(({ article, site, routing, version, operation, station }) => [
    article,
    site,
    routing,
    version,
    "operation",
    operation.code,
    operation.name,
    operation.sequence,
    station,
    operation.cycleSeconds,
  ]);
  for (const edge of edges) {
    const route = routes.get(edge.versionId);
    if (route)
      rows.push([
        route.article,
        route.site,
        route.code,
        route.version,
        "edge",
        "",
        "",
        "",
        "",
        "",
        edge.from,
        edge.to,
        edge.kind,
        edge.label,
      ]);
  }
  const links = await db
    .select()
    .from(industrialOperationUses)
    .where(
      and(
        eq(industrialOperationUses.tenantId, tenantId),
        inArray(
          industrialOperationUses.operationId,
          operations.map((r) => r.operation.id),
        ),
      ),
    )
    .orderBy(asc(industrialOperationUses.id))
    .limit(10001);
  const lookup = new Map(operations.map((r) => [r.operation.id, r]));
  for (const link of links) {
    const row = lookup.get(link.operationId);
    if (!row) continue;
    for (const [type, column] of Object.entries(useColumns)) {
      if (link[column])
        rows.push([
          row.article,
          row.site,
          row.routing,
          row.version,
          "use",
          row.operation.code,
          "",
          "",
          "",
          "",
          "",
          "",
          "",
          "",
          type,
          link[column],
        ]);
    }
  }
  return rows.map((row) => row.map((value) => String(value ?? "")));
}
