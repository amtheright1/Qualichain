import { randomUUID } from "node:crypto";
import { hashPassword } from "@qualichain/auth";
import type { Database } from "@qualichain/db/client";
import { auditEvents, memberships, projects, sites, tenants, users } from "@qualichain/db/schema";
import { createTestDatabase } from "@qualichain/db/test-utils";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createCharacteristic,
  createCustomerSymbol,
  createProcess,
  createProcessStep,
  createProduct,
  createProductRevision,
  createWorkElement,
  ensureReferenceCatalog,
  getCharacteristic,
  getReferenceOverview,
  linkCharacteristicToStep,
  listCharacteristicClasses,
  listCharacteristics,
  listCustomerSymbols,
  listLinkableProcessSteps,
  listProcesses,
  listProcessSteps,
  listProductRevisions,
  listProducts,
  listProjects,
  listWorkElementCategories,
  listWorkElements,
  unlinkCharacteristicFromStep,
} from "./reference-services";
import { type Actor, listSites } from "./services";

const PASSWORD = "Demo1234!";

let db: Database;
let close: () => Promise<void>;
let executeSql: (query: string) => Promise<unknown>;
let passwordHash: string;

type TenantFixture = {
  tenantId: string;
  siteId: string;
  adminId: string;
  operatorId: string;
  auditorId: string;
  adminEmail: string;
};

async function createTenantFixture(name: string, slug: string, siteCode: string) {
  const tenantId = randomUUID();
  const siteId = randomUUID();
  const adminId = randomUUID();
  const operatorId = randomUUID();
  const auditorId = randomUUID();
  const adminEmail = `${slug}.admin@example.test`;

  await db.insert(tenants).values({ id: tenantId, name, slug });
  await db.insert(sites).values({ id: siteId, tenantId, code: siteCode, name: `${name} site` });
  await db.insert(users).values([
    {
      id: adminId,
      email: adminEmail,
      displayName: `${name} Admin`,
      passwordHash,
    },
    {
      id: operatorId,
      email: `${slug}.operator@example.test`,
      displayName: `${name} Operator`,
      passwordHash,
    },
    {
      id: auditorId,
      email: `${slug}.auditor@example.test`,
      displayName: `${name} Auditor`,
      passwordHash,
    },
  ]);
  await db.insert(memberships).values([
    { id: randomUUID(), userId: adminId, tenantId, siteId: null, role: "admin_client" },
    { id: randomUUID(), userId: operatorId, tenantId, siteId, role: "operator" },
    { id: randomUUID(), userId: auditorId, tenantId, siteId: null, role: "auditor" },
  ]);
  await ensureReferenceCatalog(db, tenantId);

  return { tenantId, siteId, adminId, operatorId, auditorId, adminEmail };
}

function actorFor(
  fixture: TenantFixture,
  role: Actor["role"],
  kind: "admin" | "operator" | "auditor" = "admin",
): Actor {
  return {
    userId:
      kind === "admin"
        ? fixture.adminId
        : kind === "operator"
          ? fixture.operatorId
          : fixture.auditorId,
    tenantId: fixture.tenantId,
    role,
    siteId: kind === "operator" ? fixture.siteId : null,
  };
}

async function createChain(
  fixture: TenantFixture,
  suffix: string,
  siteId = fixture.siteId,
  projectId?: string,
) {
  const actor = actorFor(fixture, "admin_client");
  const product = await createProduct(db, actor, {
    code: `PRD-${suffix}`,
    name: `Produit ${suffix}`,
  });
  const revision = await createProductRevision(db, actor, {
    productId: product.id,
    revision: "A",
    siteId,
    projectId,
  });
  const process = await createProcess(db, actor, {
    productRevisionId: revision.id,
    code: `PROC-${suffix}`,
    name: `Processus ${suffix}`,
    siteId,
  });
  const step = await createProcessStep(db, actor, {
    processId: process.id,
    sequence: 10,
    code: `STEP-${suffix}`,
    name: `Étape ${suffix}`,
  });
  const categories = await listWorkElementCategories(db, actor);
  const classes = await listCharacteristicClasses(db, actor);
  const symbols = await listCustomerSymbols(db, actor);
  const category = categories.find((item) => item.code === "MACHINE");
  const characteristicClass = classes.find((item) => item.code === "CC");
  const symbol = symbols[0];

  if (!category || !characteristicClass) {
    throw new Error("Reference catalogue missing");
  }

  const element = await createWorkElement(db, actor, {
    processStepId: step.id,
    categoryId: category.id,
    name: `Centre d'usinage ${suffix}`,
  });
  const characteristic = await createCharacteristic(db, actor, {
    productRevisionId: revision.id,
    classId: characteristicClass.id,
    customerSymbolId: symbol?.id ?? null,
    code: `CH-${suffix}`,
    name: `Diamètre ${suffix}`,
    unit: "mm",
    nominalValue: 25,
    lowerLimit: 24.9,
    upperLimit: 25.1,
  });

  return { product, revision, process, step, element, characteristic };
}

beforeAll(async () => {
  const testDb = await createTestDatabase();
  db = testDb.db;
  close = () => testDb.client.close();
  executeSql = (query) => testDb.client.exec(query);
  passwordHash = await hashPassword(PASSWORD);
});

afterAll(async () => {
  await close();
});

describe("reference catalogue", () => {
  it("seeds configurable classes and 4M categories for a tenant", async () => {
    const fixture = await createTenantFixture("Catalogue", "catalogue", "CAT");
    const actor = actorFor(fixture, "admin_client");

    const classes = await listCharacteristicClasses(db, actor);
    const categories = await listWorkElementCategories(db, actor);
    const symbols = await listCustomerSymbols(db, actor);

    expect(classes.map((item) => item.code)).toEqual(["CC", "SC", "KC"]);
    expect(categories.map((item) => item.code)).toEqual(["MAN", "MACHINE", "MATERIAL", "METHOD"]);
    expect(symbols).toHaveLength(0);
  });

  it("is idempotent when the catalogue already exists", async () => {
    const fixture = await createTenantFixture("Catalogue idem", "catalogue-idem", "CTI");
    await ensureReferenceCatalog(db, fixture.tenantId);

    const classes = await listCharacteristicClasses(db, actorFor(fixture, "admin_client"));
    expect(classes).toHaveLength(3);
  });
});

describe("product, process and characteristic chain", () => {
  it("creates the chain and keeps one stable characteristic identity", async () => {
    const fixture = await createTenantFixture("Chaîne", "chaine", "CHN");
    const chain = await createChain(fixture, "001");
    const actor = actorFor(fixture, "admin_client");

    await linkCharacteristicToStep(db, actor, {
      characteristicId: chain.characteristic.id,
      processStepId: chain.step.id,
    });

    const detail = await getCharacteristic(db, actor, chain.characteristic.id);
    expect(detail?.id).toBe(chain.characteristic.id);
    expect((await listCharacteristics(db, actor)).find((item) => item.code === "CH-001")?.id).toBe(
      chain.characteristic.id,
    );
    expect(detail?.code).toBe("CH-001");
    expect(detail?.productRevisionId).toBe(chain.revision.id);
    expect(detail?.links).toHaveLength(1);
    expect(detail?.links[0]?.processStepId).toBe(chain.step.id);

    const linkable = await listLinkableProcessSteps(db, actor, chain.characteristic.id);
    expect(linkable).toHaveLength(0);

    const products = await listProducts(db, actor);
    expect(products.map((item) => item.code)).toContain("PRD-001");

    const processes = await listProcesses(db, actor);
    expect(processes.map((item) => item.code)).toContain("PROC-001");

    const audit = await db
      .select()
      .from(auditEvents)
      .where(eq(auditEvents.tenantId, fixture.tenantId));
    expect(audit.map((row) => row.action)).toEqual(
      expect.arrayContaining([
        "product.created",
        "product_revision.created",
        "process.created",
        "process_step.created",
        "work_element.created",
        "characteristic.created",
        "characteristic.linked",
      ]),
    );
  });

  it("unlinks without deleting the characteristic", async () => {
    const fixture = await createTenantFixture("Déliaison", "deliaison", "DLN");
    const chain = await createChain(fixture, "002");
    const actor = actorFor(fixture, "admin_client");

    await linkCharacteristicToStep(db, actor, {
      characteristicId: chain.characteristic.id,
      processStepId: chain.step.id,
    });
    await unlinkCharacteristicFromStep(db, actor, {
      characteristicId: chain.characteristic.id,
      processStepId: chain.step.id,
    });

    const detail = await getCharacteristic(db, actor, chain.characteristic.id);
    expect(detail?.links).toHaveLength(0);

    const audit = await db
      .select()
      .from(auditEvents)
      .where(eq(auditEvents.tenantId, fixture.tenantId));
    expect(audit.map((row) => row.action)).toContain("characteristic.unlinked");
  });

  it("refuses duplicate stable codes within a tenant", async () => {
    const fixture = await createTenantFixture("Doublon", "doublon", "DBL");
    const chain = await createChain(fixture, "003");
    const actor = actorFor(fixture, "admin_client");

    await expect(
      createProduct(db, actor, { code: chain.product.code, name: "Doublon" }),
    ).rejects.toMatchObject({ code: "product_duplicate", status: 409 });

    await expect(
      createCharacteristic(db, actor, {
        productRevisionId: chain.revision.id,
        classId: (await listCharacteristicClasses(db, actor))[0]?.id ?? "",
        code: chain.characteristic.code,
        name: "Doublon",
      }),
    ).rejects.toMatchObject({ code: "characteristic_duplicate", status: 409 });
  });

  it("refuses an inverted tolerance and a cross-revision link", async () => {
    const fixture = await createTenantFixture("Contrôles", "controles", "CTL");
    const chain = await createChain(fixture, "004");
    const actor = actorFor(fixture, "admin_client");
    const classes = await listCharacteristicClasses(db, actor);

    await expect(
      createCharacteristic(db, actor, {
        productRevisionId: chain.revision.id,
        classId: classes[0]?.id ?? "",
        code: "CH-BAD",
        name: "Tolérance inversée",
        lowerLimit: 10,
        upperLimit: 5,
      }),
    ).rejects.toMatchObject({ code: "characteristic_limits_invalid", status: 400 });

    const revisionB = await createProductRevision(db, actor, {
      productId: chain.product.id,
      revision: "B",
    });
    const processB = await createProcess(db, actor, {
      productRevisionId: revisionB.id,
      code: "PROC-B",
      name: "Processus B",
    });
    const stepB = await createProcessStep(db, actor, {
      processId: processB.id,
      sequence: 10,
      code: "STEP-B",
      name: "Étape B",
    });

    await expect(
      linkCharacteristicToStep(db, actor, {
        characteristicId: chain.characteristic.id,
        processStepId: stepB.id,
      }),
    ).rejects.toMatchObject({ code: "characteristic_step_revision_mismatch", status: 400 });
  });
});

describe("reference isolation and permissions", () => {
  it("never leaks another tenant's reference data", async () => {
    const alpha = await createTenantFixture("Alpha ref", "alpha-ref", "ALR");
    const beta = await createTenantFixture("Beta ref", "beta-ref", "BTR");
    const chain = await createChain(alpha, "ALPHA");
    const betaActor = actorFor(beta, "admin_client");

    expect((await listProducts(db, betaActor)).map((item) => item.code)).not.toContain("PRD-ALPHA");
    expect((await listCharacteristics(db, betaActor)).map((item) => item.code)).not.toContain(
      "CH-ALPHA",
    );
    await expect(getCharacteristic(db, betaActor, chain.characteristic.id)).resolves.toBeNull();
    await expect(
      createProcess(db, betaActor, {
        productRevisionId: chain.revision.id,
        code: "CROSS",
        name: "Croisé",
      }),
    ).rejects.toMatchObject({ code: "invalid_product_revision", status: 400 });
    await expect(
      linkCharacteristicToStep(db, betaActor, {
        characteristicId: chain.characteristic.id,
        processStepId: chain.step.id,
      }),
    ).rejects.toMatchObject({ code: "invalid_characteristic", status: 404 });
  });

  it("limits reference data and project operations to the active site", async () => {
    const fixture = await createTenantFixture("Portée site", "portee-site", "PSA");
    const siteB = randomUUID();
    const projectA = randomUUID();
    const projectB = randomUUID();
    await db.insert(sites).values({
      id: siteB,
      tenantId: fixture.tenantId,
      code: "PSB",
      name: "Site B",
    });
    await db.insert(projects).values([
      {
        id: projectA,
        tenantId: fixture.tenantId,
        siteId: fixture.siteId,
        code: "PROJECT-A",
        name: "Projet A",
      },
      {
        id: projectB,
        tenantId: fixture.tenantId,
        siteId: siteB,
        code: "PROJECT-B",
        name: "Projet B",
      },
    ]);

    const chainA = await createChain(fixture, "SITE-A", fixture.siteId, projectA);
    const chainB = await createChain(fixture, "SITE-B", siteB, projectB);
    const actor = { ...actorFor(fixture, "admin_client"), siteId: fixture.siteId };

    expect((await listSites(db, actor)).map((item) => item.id)).toEqual([fixture.siteId]);
    expect((await listProjects(db, actor)).map((item) => item.id)).toEqual([projectA]);
    expect((await listProductRevisions(db, actor)).map((item) => item.id)).toEqual([
      chainA.revision.id,
    ]);
    expect(
      (await listProducts(db, actor)).flatMap((item) =>
        item.revisions.map((revision) => revision.id),
      ),
    ).toEqual([chainA.revision.id]);
    expect((await listProcesses(db, actor)).map((item) => item.id)).toEqual([chainA.process.id]);
    expect((await listProcessSteps(db, actor)).map((item) => item.id)).toEqual([chainA.step.id]);
    expect((await listWorkElements(db, actor)).map((item) => item.id)).toEqual([chainA.element.id]);
    expect((await listCharacteristics(db, actor)).map((item) => item.id)).toEqual([
      chainA.characteristic.id,
    ]);
    await expect(getCharacteristic(db, actor, chainB.characteristic.id)).resolves.toBeNull();
    await expect(getReferenceOverview(db, actor)).resolves.toMatchObject({
      products: 1,
      revisions: 1,
      processes: 1,
      steps: 1,
      characteristics: 1,
    });

    await expect(
      createProcess(db, actor, {
        productRevisionId: chainB.revision.id,
        code: "CROSS-SITE",
        name: "Processus hors portée",
      }),
    ).rejects.toMatchObject({ code: "invalid_product_revision" });
    await expect(
      createProductRevision(db, actor, {
        productId: chainA.product.id,
        projectId: projectB,
        revision: "B",
        siteId: siteB,
      }),
    ).rejects.toMatchObject({ code: "invalid_project" });
    await expect(
      linkCharacteristicToStep(db, actor, {
        characteristicId: chainA.characteristic.id,
        processStepId: chainB.step.id,
      }),
    ).rejects.toMatchObject({ code: "invalid_process_step" });
  });

  it("rolls back a reference mutation when its audit write fails", async () => {
    const fixture = await createTenantFixture("Audit atomique", "audit-atomique", "AAT");
    const actor = actorFor(fixture, "admin_client");
    const triggerSql = `
      CREATE OR REPLACE FUNCTION test_fail_reference_audit() RETURNS trigger AS $$
      BEGIN
        IF NEW.action = 'product.created' THEN
          RAISE EXCEPTION 'forced audit failure';
        END IF;
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql;
      CREATE TRIGGER test_fail_reference_audit_trigger
      BEFORE INSERT ON audit_events FOR EACH ROW
      EXECUTE FUNCTION test_fail_reference_audit();
    `;
    await executeSql(triggerSql);

    try {
      await expect(
        createProduct(db, actor, { code: "ROLLBACK", name: "Audit en échec" }),
      ).rejects.toThrow();
      expect((await listProducts(db, actor)).map((item) => item.code)).not.toContain("ROLLBACK");
    } finally {
      await executeSql(
        "DROP TRIGGER test_fail_reference_audit_trigger ON audit_events; DROP FUNCTION test_fail_reference_audit();",
      );
    }
  });

  it("allows auditors to read but not write, and refuses operators", async () => {
    const fixture = await createTenantFixture("Permissions ref", "perm-ref", "PMR");
    const chain = await createChain(fixture, "PERM");
    const auditor = actorFor(fixture, "auditor", "auditor");
    const operator = actorFor(fixture, "operator", "operator");

    await expect(listCharacteristics(db, auditor)).resolves.toHaveLength(1);
    await expect(
      createProduct(db, auditor, { code: "AUD", name: "Auditeur" }),
    ).rejects.toMatchObject({ code: "forbidden", status: 403 });

    await expect(listProducts(db, operator)).rejects.toMatchObject({
      code: "forbidden",
      status: 403,
    });
    await expect(getCharacteristic(db, operator, chain.characteristic.id)).rejects.toMatchObject({
      code: "forbidden",
      status: 403,
    });
  });

  it("requires an existing customer symbol from the same tenant", async () => {
    const alpha = await createTenantFixture("Symboles A", "symboles-a", "SYA");
    const beta = await createTenantFixture("Symboles B", "symboles-b", "SYB");
    const actor = actorFor(alpha, "admin_client");
    const betaActor = actorFor(beta, "admin_client");
    const betaSymbol = await createCustomerSymbol(db, betaActor, {
      code: "SYM-B",
      label: "Symbole B",
    });
    const chain = await createChain(alpha, "SYM");
    const classes = await listCharacteristicClasses(db, actor);

    await expect(
      createCharacteristic(db, actor, {
        productRevisionId: chain.revision.id,
        classId: classes[0]?.id ?? "",
        customerSymbolId: betaSymbol.id,
        code: "CH-CROSS-SYM",
        name: "Symbole croisé",
      }),
    ).rejects.toMatchObject({ code: "invalid_customer_symbol", status: 400 });
  });
});
