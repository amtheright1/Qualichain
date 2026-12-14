import { randomUUID } from "node:crypto";
import { products, tenants, users } from "@qualichain/db/schema";
import { createTestDatabase } from "@qualichain/db/test-utils";
import { eq } from "drizzle-orm";
import ExcelJS from "exceljs";
import { expect, it } from "vitest";
import {
  confirmIndustrialImport,
  exportIndustrialCatalogue,
  prepareIndustrialImport,
} from "./industrial-import";
import { updateIndustrialArticle } from "./industrial-reference";
import { readIndustrialSpreadsheet } from "./industrial-spreadsheet";
import type { Actor } from "./services";

it("previews Excel and CSV, rejects formulas and duplicates, and confirms a batch atomically once", async () => {
  const { client, db } = await createTestDatabase();
  try {
    const tenantId = randomUUID(),
      userId = randomUUID(),
      outsiderId = randomUUID();
    const actor: Actor = {
      tenantId,
      userId,
      siteId: null,
      role: "admin_client",
      organizationPermissions: ["reference:define"],
    };
    await db.insert(tenants).values([
      { id: tenantId, name: "MEGA INDUSTRIES", slug: "mega-exchange" },
      { id: outsiderId, name: "ALT INDUSTRIES", slug: "alt-exchange" },
    ]);
    await db.insert(users).values({
      id: userId,
      email: "catalogue@example.test",
      displayName: "Catalogue",
      passwordHash: "fixture-only",
    });
    const book = new ExcelJS.Workbook();
    book.addWorksheet("Instructions").addRow(["Non importé"]);
    const sheet = book.addWorksheet("Ancien catalogue");
    sheet.addRows([
      ["Désignation", "Taxonomie", "Référence", "Description"],
      ["Composant neuf", "Composant", "CMP-01", "=Valide en texte"],
      ["", "Composant", "CMP-02"],
      ["Dupliqué A", "Composant", "CMP-03"],
      ["Dupliqué B", "Composant", "cmp-03"],
      [{ formula: "1+2", result: 3 }, "Composant", "CMP-04"],
    ]);
    const file = new File(
      [Uint8Array.from(Buffer.from(await book.xlsx.writeBuffer())).buffer],
      "catalogue.xlsx",
    );
    const raw = { category: "article", sheet: "Ancien catalogue", mapping: "3,1,4,2" };
    const preview = await prepareIndustrialImport(db, actor, file, raw);
    expect(preview.sheets).toEqual(["Instructions", "Ancien catalogue"]);
    expect(preview.preview.rows.map((row) => [row.number, row.errors])).toEqual([
      [2, []],
      [3, ["name"]],
      [4, ["duplicate"]],
      [5, ["duplicate"]],
      [6, ["cell", "name"]],
    ]);
    expect(await db.select().from(products)).toEqual([]);
    await expect(
      confirmIndustrialImport(
        db,
        { ...actor, tenantId: outsiderId },
        { id: preview.id, numbers: [2] },
      ),
    ).rejects.toMatchObject({ code: "industrial_import_conflict" });
    await expect(
      confirmIndustrialImport(db, actor, { id: preview.id, numbers: [2, 3] }),
    ).rejects.toMatchObject({ code: "industrial_import_conflict" });
    expect(await confirmIndustrialImport(db, actor, { id: preview.id, numbers: [2] })).toBe(1);
    expect((await prepareIndustrialImport(db, actor, file, raw)).importedCount).toBe(1);
    expect(await confirmIndustrialImport(db, actor, { id: preview.id, numbers: [2] })).toBe(1);
    const [original] = await db.select().from(products).where(eq(products.tenantId, tenantId));
    expect(original).toMatchObject({
      code: "CMP-01",
      description: "=Valide en texte",
      itemType: "component",
    });
    if (!original) throw new Error("Missing imported product");
    const csv = new File(
      ["Référence;Désignation\nCMP-09;Nouveau\nCMP-01;Mise à jour"],
      "update.csv",
    );
    const update = await prepareIndustrialImport(db, actor, csv, {
      category: "article",
      update: true,
    });
    await updateIndustrialArticle(db, actor, {
      productId: original.id,
      expectedUpdatedAt: original.updatedAt,
      name: "Changement concurrent",
      itemType: "component",
    });
    await expect(
      confirmIndustrialImport(db, actor, { id: update.id, numbers: [2, 3] }),
    ).rejects.toMatchObject({ code: "industrial_article_conflict" });
    expect(await db.select().from(products)).toHaveLength(1);
    const xlsx = await exportIndustrialCatalogue(db, actor, "article", "catalogue");
    const exported = await readIndustrialSpreadsheet("export.xlsx", xlsx);
    expect(exported.rows[1]?.values).toEqual(["CMP-01", "Changement concurrent", "", "component"]);
    await expect(
      prepareIndustrialImport(db, { ...actor, siteId: randomUUID() }, csv, { category: "article" }),
    ).rejects.toMatchObject({ code: "forbidden" });
  } finally {
    await client.close();
  }
});
