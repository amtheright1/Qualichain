import { randomUUID } from "node:crypto";
import {
  industrialBomLines,
  industrialUnits,
  products,
  tenants,
  users,
} from "@qualichain/db/schema";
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
import {
  confirmIndustrialImport,
  exportIndustrialCatalogue,
  prepareIndustrialImport,
} from "./industrial-import";
import { readIndustrialSpreadsheet, writeIndustrialSpreadsheet } from "./industrial-spreadsheet";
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
    await db.insert(users).values({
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
    await db.insert(industrialUnits).values({
      id: randomUUID(),
      tenantId,
      code: "EA",
      symbol: "pc",
      dimension: "COUNT",
      scaleToBase: "1",
    });
    const headers = [
      "parentCode",
      "parentRevision",
      "bomVersion",
      "position",
      "componentCode",
      "quantity",
      "unitCode",
      "componentRevision",
      "childBomVersion",
    ];
    const csv = new File(
      [
        [
          headers.join(";"),
          "CAB-01;A;1;10;ENS-01;2,5;EA;A;1",
          "CAB-01;A;1;20;CMP-01;1;EA;;",
          "CAB-01;A;1;30;CMP-X;1;EA;;",
          "CAB-01;A;1;40;CAB-01;1;EA;;",
          "CAB-01;A;1;50;CMP-01;0;UNKNOWN;;",
          "CAB-01;A;1;60;CMP-01;1;EA;;",
          "CAB-01;A;1;60;CMP-01;2;EA;;",
        ].join("\n"),
      ],
      "boms.csv",
    );
    const batch = await prepareIndustrialImport(db, author, csv, { category: "bom" });
    expect(batch.preview.rows.map((row) => row.errors)).toEqual([
      [],
      [],
      ["componentCode"],
      ["bomCycle"],
      ["unitCode", "quantity"],
      ["duplicate"],
      ["duplicate"],
    ]);
    await expect(
      confirmIndustrialImport(db, author, { id: batch.id, numbers: [2, 4] }),
    ).rejects.toMatchObject({ code: "industrial_import_conflict" });
    await expect(
      confirmIndustrialImport(db, { ...author, tenantId: otherId }, { id: batch.id, numbers: [2] }),
    ).rejects.toMatchObject({ status: 404 });
    expect((await getIndustrialBom(db, author, parent))?.direct).toEqual([]);
    expect(await confirmIndustrialImport(db, author, { id: batch.id, numbers: [2, 3] })).toBe(2);
    expect(await confirmIndustrialImport(db, author, { id: batch.id, numbers: [2, 3] })).toBe(2);
    const bytes = await writeIndustrialSpreadsheet(headers, [
      ["CAB-01", "A", "1", "30", "CMP-01", "1", "EA"],
    ]);
    const spreadsheet = await prepareIndustrialImport(
      db,
      author,
      new File([Uint8Array.from(bytes)], "boms.xlsx"),
      { category: "bom" },
    );
    expect(spreadsheet.preview.rows[0]?.errors).toEqual([]);
    await confirmIndustrialImport(db, author, { id: spreadsheet.id, numbers: [2] });
    const exportBytes = await exportIndustrialCatalogue(db, author, "bom", "catalogue");
    expect((await readIndustrialSpreadsheet("boms.xlsx", exportBytes)).rows[1]?.values).toEqual([
      "CAB-01",
      "A",
      "1",
      "10",
      "ENS-01",
      "2.500000",
      "EA",
      "A",
      "1",
    ]);
    await sealIndustrialBom(db, author, { bomId: parent, expectedVersion: 3 });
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
    const cycleFile = new File(
      [[headers.join(","), "ENS-01,A,2,20,CAB-01,1,EA,A,1"].join("\n")],
      "cycle.csv",
    );
    const cycleImport = await prepareIndustrialImport(db, author, cycleFile, { category: "bom" });
    expect(cycleImport.preview.rows[0]?.errors).toEqual(["bomCycle"]);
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
