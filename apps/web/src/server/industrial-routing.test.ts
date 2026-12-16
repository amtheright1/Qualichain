import { randomUUID } from "node:crypto";
import {
  industrialRoutingOperations,
  msaInstruments,
  products,
  sites,
  tenants,
  users,
} from "@qualichain/db/schema";
import { createTestDatabase } from "@qualichain/db/test-utils";
import { eq } from "drizzle-orm";
import { expect, it } from "vitest";
import { editIndustrialDirectory } from "./industrial-catalogue";
import {
  addIndustrialOperationUse,
  createIndustrialLocation,
  createIndustrialResource,
  createIndustrialRouting,
  getIndustrialRouting,
  industrialDirectory,
  linkIndustrialRoutingEdge,
  removeIndustrialRoutingEdge,
  saveIndustrialRoutingOperation,
  sealIndustrialRouting,
} from "./industrial-routing";
import type { Actor } from "./services";

it("builds versioned routings with relational transitions, site-bound means and shared MSA instruments", async () => {
  const { db, client } = await createTestDatabase();
  try {
    const tenantId = randomUUID(),
      siteId = randomUUID(),
      otherSite = randomUUID(),
      userId = randomUUID(),
      productId = randomUUID(),
      instrumentId = randomUUID();
    const actor: Actor = {
      tenantId,
      siteId: null,
      userId,
      role: "admin_client",
      organizationPermissions: ["reference:define"],
    };
    await db.insert(tenants).values({ id: tenantId, slug: "mega", name: "MEGA INDUSTRIES" });
    await db.insert(sites).values([
      { id: siteId, tenantId, code: "KN-01", name: "Kénitra 1" },
      { id: otherSite, tenantId, code: "KN-02", name: "Kénitra 2" },
    ]);
    await db.insert(users).values({
      id: userId,
      email: "methodes@example.test",
      displayName: "Méthodes",
      passwordHash: "fixture-only",
    });
    await db.insert(products).values({ id: productId, tenantId, code: "CAB-01", name: "Faisceau" });
    const workshop = await createIndustrialLocation(db, actor, {
      siteId,
      kind: "workshop",
      code: "AT-01",
      name: "Montage",
    });
    const station = await createIndustrialLocation(db, actor, {
      siteId,
      kind: "station",
      code: "ST-01",
      name: "Poste sertir",
      parentId: workshop,
    });
    await expect(
      createIndustrialLocation(db, actor, {
        siteId: otherSite,
        kind: "line",
        code: "LI-01",
        name: "Ligne",
        parentId: workshop,
      }),
    ).rejects.toMatchObject({ code: "industrial_location_parent" });
    const keeper: Actor = {
      ...actor,
      organizationPermissions: ["reference:define", "reference:archive"],
    };
    const temp = await createIndustrialLocation(db, actor, {
      siteId,
      kind: "workshop",
      name: "Essais",
      code: "TEMP",
    });
    const rows = (await industrialDirectory(db, keeper)).locations;
    const retire = (id: string) =>
      editIndustrialDirectory(db, keeper, {
        target: "location",
        id,
        action: "archive",
        reason: "Fin de ligne",
        expectedUpdatedAt: rows.find((r) => r.id === id)?.updatedAt.toISOString(),
      });
    await expect(retire(workshop)).rejects.toMatchObject({ code: "industrial_directory_used" });
    await retire(temp);
    await expect(
      createIndustrialResource(db, actor, {
        siteId,
        kind: "machine",
        code: "TEMP-M",
        name: "Sertir",
        locationId: temp,
      }),
    ).rejects.toMatchObject({ code: "industrial_location_parent" });
    const machine = await createIndustrialResource(db, actor, {
      siteId,
      locationId: station,
      kind: "machine",
      code: "MAC-01",
      name: "Sertisseuse",
    });
    const tool = await createIndustrialResource(db, actor, {
      siteId: otherSite,
      kind: "tool",
      code: "OUT-01",
      name: "Pince",
    });
    await db.insert(msaInstruments).values({
      id: instrumentId,
      tenantId,
      siteId,
      code: "INS-01",
      name: "Pied à coulisse",
      unit: "mm",
      resolution: 0.01,
      createdByUserId: userId,
    });
    const id = await createIndustrialRouting(db, actor, {
      siteId,
      productId,
      code: "GAM-01",
      name: "Gamme faisceau",
      reason: "Recette initiale",
    });
    const body = {
      routingVersionId: id,
      expectedLock: 0,
      workstationId: station,
      code: "OP-10",
      name: "Sertir",
      sequence: 10,
      cycleSeconds: 25,
    };
    await saveIndustrialRoutingOperation(db, actor, body);
    await expect(saveIndustrialRoutingOperation(db, actor, body)).rejects.toMatchObject({
      code: "industrial_catalogue_conflict",
    });
    await saveIndustrialRoutingOperation(db, actor, {
      ...body,
      expectedLock: 1,
      code: "OP-20",
      name: "Contrôler",
      sequence: 20,
    });
    const route = await getIndustrialRouting(db, actor, id);
    const [first, second] = route?.operations ?? [];
    if (!first || !second) throw new Error("Missing routing operations");
    await linkIndustrialRoutingEdge(db, actor, {
      routingVersionId: id,
      expectedLock: 2,
      kind: "sequence",
      fromId: first.id,
      toId: second.id,
    });
    await addIndustrialOperationUse(db, actor, {
      routingVersionId: id,
      expectedLock: 3,
      operationId: first.id,
      type: "resource",
      targetId: machine,
    });
    await expect(
      addIndustrialOperationUse(db, actor, {
        routingVersionId: id,
        expectedLock: 4,
        operationId: first.id,
        type: "resource",
        targetId: tool,
      }),
    ).rejects.toMatchObject({ code: "industrial_routing_context" });
    await addIndustrialOperationUse(db, actor, {
      routingVersionId: id,
      expectedLock: 4,
      operationId: second.id,
      type: "instrument",
      targetId: instrumentId,
    });
    const transition = (await getIndustrialRouting(db, actor, id))?.edges[0];
    if (!transition) throw new Error("Missing routing edge");
    await expect(
      removeIndustrialRoutingEdge(db, actor, {
        routingVersionId: id,
        expectedLock: 5,
        edgeId: randomUUID(),
      }),
    ).rejects.toMatchObject({ code: "industrial_routing_context" });
    await removeIndustrialRoutingEdge(db, actor, {
      routingVersionId: id,
      expectedLock: 5,
      edgeId: transition.id,
    });
    expect((await getIndustrialRouting(db, actor, id))?.edges).toEqual([]);
    await linkIndustrialRoutingEdge(db, actor, {
      routingVersionId: id,
      expectedLock: 6,
      kind: "sequence",
      fromId: first.id,
      toId: second.id,
    });
    await sealIndustrialRouting(db, actor, { routingVersionId: id, expectedLock: 7 });
    await expect(
      removeIndustrialRoutingEdge(db, actor, {
        routingVersionId: id,
        expectedLock: 8,
        edgeId: transition.id,
      }),
    ).rejects.toMatchObject({ code: "industrial_catalogue_conflict" });
    await expect(
      db
        .update(industrialRoutingOperations)
        .set({ name: "Mutation" })
        .where(eq(industrialRoutingOperations.id, first.id)),
    ).rejects.toThrow();
    if (!route) throw new Error("Missing routing");
    const copy = await createIndustrialRouting(db, actor, {
      routingId: route.version.routingId,
      expectedVersion: 1,
      reason: "Évolution",
    });
    const result = await getIndustrialRouting(db, actor, copy);
    expect(result?.operations).toHaveLength(2);
    expect(result?.operations[0]?.id).not.toBe(first.id);
    expect(result?.edges).toHaveLength(1);
    expect(result?.uses).toHaveLength(2);
    expect((await industrialDirectory(db, actor)).instruments.map((item) => item.id)).toEqual([
      instrumentId,
    ]);
  } finally {
    await client.close();
  }
});
