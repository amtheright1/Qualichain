import { randomUUID } from "node:crypto";
import {
  industrialFamilies,
  productRevisionApplicabilities,
  productRevisionContexts,
  products,
  sites,
  tenants,
  users,
} from "@qualichain/db/schema";
import { createTestDatabase } from "@qualichain/db/test-utils";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import {
  archiveIndustrialParty,
  createIndustrialFamily,
  editIndustrialDirectory,
  getIndustrialArticleDetails,
  getIndustrialParty,
  linkIndustrialArticleReference,
  listIndustrialFamilies,
  listIndustrialParties,
  saveIndustrialArticleDetails,
  saveIndustrialParty,
  versionIndustrialCustomerRequirement,
} from "./industrial-catalogue";
import { createProductRevision } from "./reference-services";
import type { Actor } from "./services";

describe("industrial catalogue", () => {
  it("isolates parties and family links, protects requirement versions and lifts legacy contexts without scheduling", async () => {
    const { db, client } = await createTestDatabase();
    try {
      const userId = randomUUID();
      const tenantId = randomUUID();
      const otherId = randomUUID();
      const siteId = randomUUID();
      const productId = randomUUID();
      const actor: Actor = {
        userId,
        tenantId,
        role: "admin_client",
        siteId: null,
        organizationPermissions: ["reference:define", "reference:archive"],
      };
      const other = { ...actor, tenantId: otherId };
      await db.insert(users).values({
        id: userId,
        email: "catalogue@example.test",
        displayName: "Recette",
        passwordHash: "fixture-only",
      });
      await db.insert(tenants).values([
        { id: tenantId, slug: "mega", name: "MEGA INDUSTRIES" },
        { id: otherId, slug: "second", name: "Autre industrie" },
      ]);
      await db.insert(sites).values({ id: siteId, tenantId, code: "KNT", name: "Kénitra" });
      await db
        .insert(products)
        .values({ id: productId, tenantId, code: "CAB-001", name: "Faisceau" });
      const data = { kind: "customer", code: "CLI-001", name: "Client de recette" };
      const customer = await saveIndustrialParty(db, actor, data);
      const foreign = await saveIndustrialParty(db, other, data);
      const supplier = await saveIndustrialParty(db, actor, { ...data, kind: "supplier" });
      expect(await listIndustrialParties(db, actor)).toHaveLength(2);
      await expect(listIndustrialParties(db, { ...actor, siteId })).rejects.toMatchObject({
        code: "forbidden",
      });
      expect(await getIndustrialParty(db, actor, foreign.id)).toBeNull();
      const family = await createIndustrialFamily(db, actor, { code: "CAB", name: "Câblage" });
      const child = await createIndustrialFamily(db, actor, {
        code: "CAB-ELEC",
        name: "Faisceaux",
        parentId: family,
      });
      await expect(
        db
          .update(industrialFamilies)
          .set({ parentId: child })
          .where(eq(industrialFamilies.id, family)),
      ).rejects.toThrow();
      await expect(
        createIndustrialFamily(db, other, { code: "STR", name: "Structure", parentId: family }),
      ).rejects.toMatchObject({ code: "industrial_catalogue_reference" });
      const unused = await createIndustrialFamily(db, actor, { code: "LOT", name: "Hors série" });
      const version = async (id: string) =>
        (await listIndustrialFamilies(db, actor)).find((f) => f.id === id)?.updatedAt.toISOString();
      const change = {
        id: unused,
        expectedUpdatedAt: await version(unused),
        target: "family",
        action: "rename",
        name: "Réserve",
        reason: "Essai",
      };
      await expect(editIndustrialDirectory(db, other, change)).rejects.toThrow();
      await expect(
        editIndustrialDirectory(db, { ...actor, siteId: randomUUID() }, change),
      ).rejects.toThrow();
      await editIndustrialDirectory(db, actor, change);
      await expect(editIndustrialDirectory(db, actor, change)).rejects.toMatchObject({
        code: "industrial_catalogue_conflict",
      });
      const retire = { ...change, action: "archive", expectedUpdatedAt: await version(unused) };
      await expect(
        editIndustrialDirectory(
          db,
          { ...actor, organizationPermissions: ["reference:define"] },
          retire,
        ),
      ).rejects.toMatchObject({ code: "forbidden" });
      await expect(
        editIndustrialDirectory(db, actor, {
          ...retire,
          id: family,
          expectedUpdatedAt: await version(family),
        }),
      ).rejects.toMatchObject({ code: "industrial_directory_used" });
      await editIndustrialDirectory(db, actor, retire);
      await expect(
        createIndustrialFamily(db, actor, { code: "SUB", name: "Enfant", parentId: unused }),
      ).rejects.toMatchObject({ code: "industrial_catalogue_reference" });
      const [article] = await db.select().from(products).where(eq(products.id, productId));
      if (!article) throw new Error("Missing article");
      const details = {
        productId,
        expectedUpdatedAt: article.updatedAt.toISOString(),
        familyId: child,
        sourcing: "make",
        unitCode: "pc",
      };
      await saveIndustrialArticleDetails(db, actor, details);
      await expect(saveIndustrialArticleDetails(db, actor, details)).rejects.toMatchObject({
        code: "industrial_catalogue_conflict",
      });
      await linkIndustrialArticleReference(db, actor, {
        productId,
        partyId: customer.id,
        reference: "EXT-001",
      });
      await expect(
        linkIndustrialArticleReference(db, actor, {
          productId,
          partyId: foreign.id,
          reference: "EXT-001",
        }),
      ).rejects.toMatchObject({ code: "industrial_catalogue_reference" });
      expect(await getIndustrialArticleDetails(db, actor, productId)).toMatchObject({
        familyId: child,
        references: [{ reference: "EXT-001" }],
      });
      const requirement = {
        customerId: customer.id,
        code: "PPAP-01",
        expectedVersion: 0,
        module: "ppap",
        title: "Dossier client",
        content: "Fournir la déclaration",
      };
      expect(await versionIndustrialCustomerRequirement(db, actor, requirement)).toMatchObject({
        version: 1,
      });
      await expect(
        versionIndustrialCustomerRequirement(db, actor, requirement),
      ).rejects.toMatchObject({ code: "industrial_catalogue_conflict" });
      await expect(
        versionIndustrialCustomerRequirement(db, actor, {
          ...requirement,
          customerId: supplier.id,
        }),
      ).rejects.toMatchObject({ code: "industrial_catalogue_reference" });
      await versionIndustrialCustomerRequirement(db, actor, {
        ...requirement,
        expectedVersion: 1,
        content: "Fournir aussi le plan",
      });
      expect(
        (await getIndustrialParty(db, actor, customer.id))?.requirements.map(
          (item) => item.version,
        ),
      ).toEqual([2, 1]);
      await archiveIndustrialParty(db, actor, {
        id: customer.id,
        expectedUpdatedAt: customer.updatedAt.toISOString(),
        reason: "Fin de relation",
      });
      expect((await getIndustrialArticleDetails(db, actor, productId))?.references).toHaveLength(1);
      const revision = await createProductRevision(db, actor, { productId, siteId, revision: "A" });
      const scopes = await db
        .select()
        .from(productRevisionContexts)
        .where(eq(productRevisionContexts.productRevisionId, revision.id));
      expect(scopes).toMatchObject([{ siteId, origin: "legacy" }]);
      expect(await db.select().from(productRevisionApplicabilities)).toEqual([]);
    } finally {
      await client.close();
    }
  });
});
