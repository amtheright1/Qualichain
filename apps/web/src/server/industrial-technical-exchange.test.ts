import { randomUUID } from "node:crypto";
import {
  characteristicClasses,
  characteristics,
  industrialOperationUses,
  industrialRoutingEdges,
  industrialRoutingOperations,
  sites,
  tenants,
  users,
} from "@qualichain/db/schema";
import { createTestDatabase } from "@qualichain/db/test-utils";
import { eq } from "drizzle-orm";
import { PDFDocument } from "pdf-lib";
import { expect, it } from "vitest";
import {
  confirmIndustrialImport,
  exportIndustrialCatalogue,
  prepareIndustrialImport,
} from "./industrial-import";
import {
  createIndustrialLocation,
  createIndustrialRouting,
  saveIndustrialRoutingOperation,
  sealIndustrialRouting,
} from "./industrial-routing";
import { createIndustrialUnit } from "./industrial-specification";
import { readIndustrialSpreadsheet, writeIndustrialSpreadsheet } from "./industrial-spreadsheet";
import {
  approveProductRevision,
  submitProductRevisionForReview,
} from "./product-revision-workflow";
import { createProduct, createProductRevision } from "./reference-services";
import type { Actor } from "./services";

it("imports exact specification and routing drafts, reviews versions and exports the persisted data", async () => {
  const { db, client } = await createTestDatabase();
  try {
    const tenant = randomUUID(),
      otherTenant = randomUUID(),
      user = randomUUID(),
      reviewer = randomUUID(),
      site = randomUUID();
    const actor: Actor = {
      tenantId: tenant,
      userId: user,
      siteId: null,
      role: "admin_client",
      organizationPermissions: ["reference:define"],
    };
    const quality: Actor = { ...actor, userId: reviewer, role: "quality_engineer" };
    await db.insert(tenants).values([
      { id: tenant, slug: "technical", name: "Technical exchange" },
      { id: otherTenant, slug: "elsewhere", name: "Elsewhere" },
    ]);
    await db.insert(users).values([
      {
        id: user,
        email: "technical@example.test",
        displayName: "Engineer",
        passwordHash: "fixture-only",
      },
      {
        id: reviewer,
        email: "quality@example.test",
        displayName: "Reviewer",
        passwordHash: "fixture-only",
      },
    ]);
    await db.insert(sites).values([
      { id: site, tenantId: tenant, code: "OWN", name: "Local site" },
      { id: randomUUID(), tenantId: otherTenant, code: "FOREIGN", name: "Foreign site" },
    ]);
    await db
      .insert(characteristicClasses)
      .values({ id: randomUUID(), tenantId: tenant, code: "SC", label: "Special" });
    const article = await createProduct(db, actor, { code: "ITEM", name: "Fixture item" });
    const revisionA = await createProductRevision(db, actor, {
      productId: article.id,
      revision: "A",
      label: "Initial draft",
    });
    await createIndustrialUnit(db, actor, {
      code: "MM",
      symbol: "mm",
      dimension: "LENGTH",
      scaleToBase: "0.001",
    });
    const header = [
      "articleCode",
      "revision",
      "code",
      "name",
      "classCode",
      "kind",
      "specificationMode",
      "unitCode",
      "nominalValue",
      "upperDeviation",
      "previousRevision",
      "changeReason",
    ];
    const first = ["ITEM", "A", "DIA", "Diameter", "SC", "process", "symmetric", "MM", "10", "0.2"];
    const workbook = await writeIndustrialSpreadsheet(header, [
      first,
      ["ITEM", "A", "BAD", "Invalid", "SC", "product", "symmetric", "UNKNOWN", "2", "-1"],
    ]);
    const preview = await prepareIndustrialImport(
      db,
      actor,
      new File([Uint8Array.from(workbook)], "spec.xlsx"),
      { category: "specification" },
    );
    expect(preview.preview.rows.map((row) => row.errors)).toEqual([
      [],
      ["unitCode", "upperDeviation"],
    ]);
    const originalId = preview.id;
    await expect(
      confirmIndustrialImport(
        db,
        { ...actor, tenantId: otherTenant },
        { id: originalId, numbers: [2] },
      ),
    ).rejects.toMatchObject({ status: 404 });
    expect(await confirmIndustrialImport(db, actor, { id: originalId, numbers: [2] })).toBe(1);
    await submitProductRevisionForReview(db, actor, {
      productRevisionId: revisionA.id,
      comment: "Fixture validation",
    });
    await approveProductRevision(db, quality, {
      productRevisionId: revisionA.id,
      comment: "Check fixture dimensions",
      confirmed: true,
    });
    const revisionB = await createProductRevision(db, actor, {
      productId: article.id,
      revision: "B",
      label: "Successor draft",
    });
    const followUp = [
      [...first.slice(0, 1), "B", ...first.slice(2, 8), "12", "0.3", "A", "Update nominal"],
      ["ITEM", "A", "NEW", "Locked", "SC", "product"],
    ];
    const successor = await prepareIndustrialImport(
      db,
      actor,
      new File([[header, ...followUp].map((row) => row.join(";")).join("\n")], "spec-b.csv"),
      { category: "specification" },
    );
    expect(successor.preview.rows.map((row) => row.errors)).toEqual([[], ["specificationDraft"]]);
    await confirmIndustrialImport(db, actor, { id: successor.id, numbers: [2] });
    const [approved] = await db
      .select()
      .from(characteristics)
      .where(eq(characteristics.productRevisionId, revisionA.id));
    const [draft] = await db
      .select()
      .from(characteristics)
      .where(eq(characteristics.productRevisionId, revisionB.id));
    expect(approved).toMatchObject({
      nominalValue: 10,
      unit: "mm",
      lowerLimit: 9.8,
      upperLimit: 10.2,
    });
    expect(draft).toMatchObject({
      identityId: approved?.identityId,
      previousSpecificationId: approved?.id,
      specificationVersion: 2,
      nominalValue: 12,
      lowerLimit: 11.7,
      upperLimit: 12.3,
    });
    const processFile = new File(
      [
        [...header, "processVersion"].join(";") +
          "\n" +
          [...first, "", "Process reason", "1"].join(";"),
      ],
      "process.csv",
    );
    const pr = await prepareIndustrialImport(db, actor, processFile, { category: "specification" });
    expect(pr.preview.rows[0]?.errors).toEqual([]);
    await confirmIndustrialImport(db, actor, { id: pr.id, numbers: [2] });
    expect(
      (
        await prepareIndustrialImport(
          db,
          actor,
          new File(
            [(await processFile.text()).replace("Process reason", "Another reason")],
            "stale.csv",
          ),
          { category: "specification" },
        )
      ).preview.rows[0]?.errors,
    ).toContain("processVersion");
    const specs = await exportIndustrialCatalogue(db, actor, "specification", "catalogue");
    expect(
      (await readIndustrialSpreadsheet("spec-export.xlsx", specs)).rows[2]?.values.slice(0, 10),
    ).toEqual(["ITEM", "B", "DIA", "Diameter", "SC", "process", "symmetric", "MM", "mm", "12"]);

    expect((await readIndustrialSpreadsheet("versions.xlsx", specs)).rows.at(-1)?.values[21]).toBe(
      "1",
    );
    const station = await createIndustrialLocation(db, actor, {
      kind: "station",
      code: "BENCH",
      name: "Bench",
      siteId: site,
    });
    const routingId = await createIndustrialRouting(db, actor, {
      productId: article.id,
      productRevisionId: revisionA.id,
      siteId: site,
      code: "ROUTE",
      name: "Machining",
      reason: "Initial flow",
    });
    const routingRows = [
      "articleCode;siteCode;routingCode;routingVersion;rowType;operationCode;name;sequence;workstationCode;cycleSeconds;fromCode;toCode;edgeKind",
      "ITEM;OWN;ROUTE;1;edge;;;;;;OP10;OP20;sequence",
      "ITEM;OWN;ROUTE;1;operation;OP10;Cutting;10;BENCH;35",
      "ITEM;OWN;ROUTE;1;operation;OP20;Check;20",
      "ITEM;OWN;ROUTE;1;edge;;;;;;OP20;OP10;sequence",
      "ITEM;OWN;ROUTE;1;edge;;;;;;OP20;OP10;rework",
      "ITEM;FOREIGN;ROUTE;1;operation;OP30;Foreign;30",
    ];
    const file = new File([routingRows.join("\n")], "routing.csv");
    const routing = await prepareIndustrialImport(db, actor, file, { category: "routing" });
    expect(routing.preview.rows.map((row) => row.errors)).toEqual([
      [],
      [],
      [],
      ["routingCycle"],
      [],
      ["routingDraft"],
    ]);
    await expect(
      confirmIndustrialImport(db, actor, { id: routing.id, numbers: [2, 3] }),
    ).rejects.toMatchObject({ status: 409 });
    expect(await db.select().from(industrialRoutingOperations)).toHaveLength(0);
    const staleFile = new File(
      [[routingRows[0], "ITEM;OWN;ROUTE;1;operation;OLD;Stale operation;31"].join("\n")],
      "late.csv",
    );
    const stale = await prepareIndustrialImport(db, actor, staleFile, { category: "routing" });
    expect(
      await confirmIndustrialImport(db, actor, { id: routing.id, numbers: [2, 3, 4, 6] }),
    ).toBe(4);
    await expect(
      confirmIndustrialImport(db, actor, { id: stale.id, numbers: [2] }),
    ).rejects.toMatchObject({ status: 409 });
    expect(await db.select().from(industrialRoutingEdges)).toHaveLength(2);
    expect(
      await db
        .select()
        .from(industrialRoutingOperations)
        .where(eq(industrialRoutingOperations.code, "OP10")),
    ).toMatchObject([{ workstationId: station, sequence: 10, cycleSeconds: 35 }]);
    await saveIndustrialRoutingOperation(db, actor, {
      routingVersionId: routingId,
      expectedLock: 4,
      code: "OP30",
      name: "Final inspection",
      sequence: 30,
    });
    const use = await prepareIndustrialImport(
      db,
      actor,
      new File(
        [
          [
            "articleCode;siteCode;routingCode;routingVersion;rowType;operationCode;useType;targetId",
            `ITEM;OWN;ROUTE;1;use;OP30;specification;${approved?.id}`,
            `ITEM;OWN;ROUTE;1;use;OP30;specification;${draft?.id}`,
          ].join("\n"),
        ],
        "uses.csv",
      ),
      { category: "routing" },
    );
    expect(use.preview.rows.map((r) => r.errors)).toEqual([[], ["useTarget"]]);
    await confirmIndustrialImport(db, actor, { id: use.id, numbers: [2] });
    expect((await db.select().from(industrialOperationUses))[0]?.specificationId).toBe(
      approved?.id,
    );
    await sealIndustrialRouting(db, actor, { routingVersionId: routingId, expectedLock: 6 });
    const locked = await prepareIndustrialImport(
      db,
      actor,
      new File([routingRows.slice(0, 3).join("\n")], "locked.csv"),
      { category: "routing" },
    );
    expect(locked.preview.rows.map((row) => row.errors)).toEqual([
      ["routingDraft"],
      ["routingDraft"],
    ]);
    const exportFile = await exportIndustrialCatalogue(db, actor, "routing", "catalogue");
    const { rows } = await readIndustrialSpreadsheet("routing-export.xlsx", exportFile);
    expect(rows.at(-1)?.values.slice(14)).toEqual(["specification", approved?.id]);
    expect(rows.map((row) => row.values.slice(0, 14))).toContainEqual([
      "ITEM",
      "OWN",
      "ROUTE",
      "1",
      "edge",
      "",
      "",
      "",
      "",
      "",
      "OP10",
      "OP20",
      "sequence",
      "",
    ]);
    const pdf = await exportIndustrialCatalogue(db, actor, "routing", "catalogue", "pdf");
    expect((await PDFDocument.load(pdf)).getTitle()).toBe(
      "QualiChain · Gammes, opérations et transitions",
    );
  } finally {
    await client.close();
  }
});
