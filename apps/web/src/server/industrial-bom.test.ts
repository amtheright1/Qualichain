import { randomUUID } from "node:crypto";
import { industrialBomLines, products, tenants, users } from "@qualichain/db/schema";
import { createTestDatabase } from "@qualichain/db/test-utils";
import { eq } from "drizzle-orm";
import { expect, it } from "vitest";
import {
  createIndustrialBom,
  getIndustrialBom,
  listIndustrialBomUsage,
  saveIndustrialBomLine,
  sealIndustrialBom,
} from "./industrial-bom";
import { createProductRevision } from "./reference-services";
import type { Actor } from "./services";

it("pins multi-level bills, detects cycles, keeps frozen lines and rejects cross-tenant and stale writes", async () => {
  const { db, client } = await createTestDatabase();
  try {
    const tenantId = randomUUID(),
      otherId = randomUUID(),
      userId = randomUUID();
    const author: Actor = {
      tenantId,
      userId,
      siteId: null,
      role: "admin_client",
      organizationPermissions: ["reference:define"],
    };
    await db.insert(tenants).values([
      { id: tenantId, slug: "mega", name: "MEGA INDUSTRIES" },
      { id: otherId, slug: "other", name: "Autre" },
    ]);
    await db
      .insert(users)
      .values({
        id: userId,
        email: "author@example.test",
        displayName: "Méthodes",
        passwordHash: "fixture-only",
      });
    const [root, sub, leaf, foreign] = ["CAB-01", "ENS-01", "CMP-01", "CMP-X"].map((code) => ({
      id: randomUUID(),
      tenantId: code === "CMP-X" ? otherId : tenantId,
      code,
      name: code,
    })) as [
      { id: string; tenantId: string; code: string; name: string },
      { id: string; tenantId: string; code: string; name: string },
      { id: string; tenantId: string; code: string; name: string },
      { id: string; tenantId: string; code: string; name: string },
    ];
    await db.insert(products).values([root, sub, leaf, foreign]);
    const rootRev = await createProductRevision(db, author, { productId: root.id, revision: "A" });
    const subRev = await createProductRevision(db, author, { productId: sub.id, revision: "A" });
    const child = await createIndustrialBom(db, author, {
      revisionId: subRev.id,
      reason: "Sous-ensemble",
    });
    const line = {
      bomId: child,
      expectedVersion: 0,
      componentId: leaf.id,
      position: 10,
      quantity: "2,5",
      unit: "pc",
    };
    await expect(
      saveIndustrialBomLine(db, author, { ...line, componentId: foreign.id }),
    ).rejects.toMatchObject({ code: "industrial_catalogue_reference" });
    await expect(
      saveIndustrialBomLine(db, author, { ...line, componentId: sub.id }),
    ).rejects.toMatchObject({ code: "industrial_bom_cycle" });
    const lineId = await saveIndustrialBomLine(db, author, line);
    await expect(saveIndustrialBomLine(db, author, line)).rejects.toMatchObject({
      code: "industrial_bom_conflict",
    });
    await sealIndustrialBom(db, author, { bomId: child, expectedVersion: 1 });
    await expect(
      db.update(industrialBomLines).set({ unit: "kg" }).where(eq(industrialBomLines.id, lineId)),
    ).rejects.toThrow();
    const parent = await createIndustrialBom(db, author, {
      revisionId: rootRev.id,
      reason: "Produit fini",
    });
    await saveIndustrialBomLine(db, author, {
      ...line,
      bomId: parent,
      componentId: sub.id,
      childBomVersionId: child,
    });
    await sealIndustrialBom(db, author, { bomId: parent, expectedVersion: 1 });
    const result = await getIndustrialBom(db, author, parent);
    expect(result?.direct[0]?.line).toMatchObject({
      childBomVersionId: child,
      componentRevisionId: subRev.id,
    });
    expect(result?.children.get(child)?.[0]?.line.quantity).toBe("2.500000");
    expect((await listIndustrialBomUsage(db, author, leaf.id)).map((row) => row.bom.id)).toEqual([
      parent,
      child,
    ]);
    const next = await createIndustrialBom(db, author, {
      revisionId: subRev.id,
      previousId: child,
      reason: "Évolution",
    });
    await expect(
      saveIndustrialBomLine(db, author, {
        ...line,
        bomId: next,
        position: 20,
        componentId: root.id,
        childBomVersionId: parent,
      }),
    ).rejects.toMatchObject({ code: "industrial_bom_cycle" });
    expect((await getIndustrialBom(db, author, next))?.direct).toHaveLength(1);
    expect(await getIndustrialBom(db, { ...author, tenantId: otherId }, parent)).toBeNull();
  } finally {
    await client.close();
  }
});
