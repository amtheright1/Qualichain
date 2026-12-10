import { randomUUID } from "node:crypto";
import { hashPassword } from "@qualichain/auth";
import {
  characteristicClasses,
  characteristics,
  memberships,
  productRevisions,
  products,
  projects,
  projectTeamMembers,
  sites,
  tenants,
  users,
} from "@qualichain/db/schema";
import { createTestDatabase } from "@qualichain/db/test-utils";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { generateMobileWorkPackage, syncMobileMutations } from "./mobile-sync-services";
import { addCalibration, createInstrument, createMsaRuleSet, recordMsaStudy } from "./msa-services";
import type { Actor } from "./services";
import { listMeasurements } from "./spc-services";

// DÉMO — non normatives : paquet mobile et synchronisation, aucune valeur qualité validée.
describe("Mobile incrément 13", () => {
  let testDb: Awaited<ReturnType<typeof createTestDatabase>>;
  let engineer: Actor, operator: Actor, otherTenant: Actor, admin: Actor;
  let projectId: string, characteristicId: string, instrumentId: string;

  beforeAll(async () => {
    testDb = await createTestDatabase();
    const tenantId = randomUUID(),
      siteId = randomUUID(),
      otherId = randomUUID();
    const [engineerId, operatorId, otherUserId, adminId] = [
      randomUUID(),
      randomUUID(),
      randomUUID(),
      randomUUID(),
    ];
    const passwordHash = await hashPassword("Demo1234!");
    await testDb.db.insert(tenants).values([
      { id: tenantId, slug: "mobile-test", name: "Mobile test" },
      { id: otherId, slug: "mobile-other", name: "Other" },
    ]);
    await testDb.db.insert(sites).values({ id: siteId, tenantId, code: "M", name: "Mobile site" });
    await testDb.db.insert(users).values([
      {
        id: engineerId,
        email: "mobile-engineer@test.local",
        displayName: "Engineer",
        passwordHash,
      },
      {
        id: operatorId,
        email: "mobile-operator@test.local",
        displayName: "Operator",
        passwordHash,
      },
      {
        id: otherUserId,
        email: "mobile-other@test.local",
        displayName: "Other",
        passwordHash,
      },
      {
        id: adminId,
        email: "mobile-admin@test.local",
        displayName: "Admin",
        passwordHash,
      },
    ]);
    const engineerMembershipId = randomUUID(),
      operatorMembershipId = randomUUID();
    await testDb.db.insert(memberships).values([
      {
        id: engineerMembershipId,
        tenantId,
        userId: engineerId,
        siteId,
        role: "quality_engineer",
      },
      { id: operatorMembershipId, tenantId, userId: operatorId, siteId, role: "operator" },
      {
        id: randomUUID(),
        tenantId: otherId,
        userId: otherUserId,
        siteId: null,
        role: "quality_engineer",
      },
      { id: randomUUID(), tenantId, userId: adminId, siteId: null, role: "admin_client" },
    ]);
    engineer = { tenantId, siteId, userId: engineerId, role: "quality_engineer" };
    operator = { tenantId, siteId, userId: operatorId, role: "operator" };
    admin = { tenantId, siteId: null, userId: adminId, role: "admin_client" };
    otherTenant = {
      tenantId: otherId,
      siteId: null,
      userId: otherUserId,
      role: "quality_engineer",
    };

    projectId = randomUUID();
    const productId = randomUUID(),
      revisionId = randomUUID(),
      classId = randomUUID();
    characteristicId = randomUUID();
    await testDb.db.insert(projects).values({
      id: projectId,
      tenantId,
      siteId,
      code: "MOB-PROJECT",
      name: "Mobile project",
    });
    await testDb.db.insert(products).values({
      id: productId,
      tenantId,
      code: "MOB-PRODUCT",
      name: "Mobile product",
    });
    await testDb.db.insert(projectTeamMembers).values([
      {
        id: randomUUID(),
        tenantId,
        projectId,
        membershipId: engineerMembershipId,
        assignedByUserId: engineerId,
      },
      {
        id: randomUUID(),
        tenantId,
        projectId,
        membershipId: operatorMembershipId,
        assignedByUserId: engineerId,
      },
    ]);
    await testDb.db.insert(productRevisions).values({
      id: revisionId,
      tenantId,
      siteId,
      productId,
      projectId,
      revision: "A",
      status: "draft",
    });
    await testDb.db.insert(characteristicClasses).values({
      id: classId,
      tenantId,
      code: "CC",
      label: "Critical",
    });
    await testDb.db.insert(characteristics).values({
      id: characteristicId,
      tenantId,
      productRevisionId: revisionId,
      classId,
      code: "MOB-CC-01",
      name: "DÉMO — caractéristique mobile non normative",
      unit: "mm",
      lowerLimit: 9.5,
      upperLimit: 10.5,
    });
    const instrument = await createInstrument(testDb.db, engineer, {
      code: "DEMO-MOB-01",
      name: "DÉMO — instrument mobile non normatif",
      siteId,
      resolution: 0.01,
      unit: "mm",
    });
    instrumentId = instrument.id;
    await addCalibration(testDb.db, engineer, {
      instrumentId,
      performedAt: "2026-12-01",
      dueAt: "2027-12-01",
      passed: true,
      certificate: "DÉMO — certificat non normatif",
    });
    const msaRule = await createMsaRuleSet(testDb.db, admin, {
      code: "MOB-MSA-RULES",
      version: 1,
      provenance: "FOURNI PAR LE CLIENT — TEST",
      validated: true,
      ndcFactor: 1.41,
      maxPercentRr: 100,
      minKappa: 0.5,
      allowDerogation: true,
    });
    await recordMsaStudy(testDb.db, engineer, {
      instrumentId,
      characteristicId,
      ruleSetId: msaRule.id,
      kind: "anova",
      observations: [
        { part: "A", appraiser: "X", values: [9.8, 9.9] },
        { part: "B", appraiser: "X", values: [10.1, 10.2] },
        { part: "A", appraiser: "Y", values: [9.8, 9.9] },
        { part: "B", appraiser: "Y", values: [10.1, 10.2] },
      ],
    });
  }, 30_000);
  afterAll(async () => testDb?.client.close());

  it("génère un paquet de travail borné, versionné et idempotent", async () => {
    const workPackage = await generateMobileWorkPackage(testDb.db, operator, { projectId });
    expect(workPackage.etag).toHaveLength(64);
    expect(workPackage.demo).toBe(true);
    expect(workPackage.publishable).toBe(false);
    expect(workPackage.characteristics.some((row) => row.id === characteristicId)).toBe(true);
    expect(workPackage.instruments.some((row) => row.id === instrumentId)).toBe(true);
    const again = await generateMobileWorkPackage(testDb.db, operator, { projectId });
    expect(again.id).toBe(workPackage.id);
    expect(again.etag).toBe(workPackage.etag);
    await expect(
      generateMobileWorkPackage(testDb.db, otherTenant, { projectId }),
    ).rejects.toThrow();
  }, 30_000);

  it("synchronise en lot, rejoue sans doublon et signale un contenu divergent", async () => {
    const { db } = testDb;
    const workPackage = await generateMobileWorkPackage(db, engineer, { projectId });
    const measurement = {
      characteristicId,
      instrumentId,
      value: 10,
      unit: "mm",
      precision: 0.01,
      lot: "LOT-OFFLINE",
      measuredAt: new Date(Date.now() + 60_000),
    };
    const first = await syncMobileMutations(db, engineer, {
      packageEtag: workPackage.etag,
      deviceId: "TAB-DEMO-01",
      mutations: [{ clientMutationId: "offline-1", kind: "measurement", measurement }],
    });
    expect(first.summary.synced).toBe(1);
    const replay = await syncMobileMutations(db, engineer, {
      packageEtag: workPackage.etag,
      deviceId: "TAB-DEMO-01",
      mutations: [{ clientMutationId: "offline-1", kind: "measurement", measurement }],
    });
    expect(replay.results[0]?.status).toBe("synced");
    const mismatch = await syncMobileMutations(db, engineer, {
      mutations: [
        {
          clientMutationId: "offline-1",
          kind: "measurement",
          measurement: { ...measurement, value: 99 },
        },
      ],
    });
    expect(mismatch.results[0]?.status).toBe("conflict");
    expect(mismatch.results[0]?.errorCode).toBe("mobile_payload_mismatch");
    const rows = await listMeasurements(db, engineer, { characteristicId, limit: 200 });
    expect(rows.filter((row) => row.lot === "LOT-OFFLINE")).toHaveLength(1);
    await expect(
      syncMobileMutations(db, engineer, { packageEtag: "unknown-etag", mutations: [] }),
    ).rejects.toThrow();
  }, 30_000);

  it("refuse un instrument non vérifié et une clé dupliquée dans le lot", async () => {
    const { db } = testDb;
    const uncalibrated = await createInstrument(db, engineer, {
      code: "DEMO-MOB-NO-CAL",
      name: "DÉMO — sans étalonnage",
      siteId: engineer.siteId ?? "",
      resolution: 0.01,
      unit: "mm",
    });
    const base = {
      characteristicId,
      value: 10,
      unit: "mm",
      precision: 0.01,
      lot: "LOT-NO-CAL",
      measuredAt: new Date(Date.now() + 120_000),
    };
    const rejected = await syncMobileMutations(db, engineer, {
      mutations: [
        {
          clientMutationId: "offline-2",
          kind: "measurement",
          measurement: { ...base, instrumentId: uncalibrated.id },
        },
      ],
    });
    expect(rejected.results[0]?.status).toBe("rejected");
    expect(rejected.results[0]?.errorCode).toBe("spc_instrument_invalid");
    const duplicateBatch = await syncMobileMutations(db, engineer, {
      mutations: [
        {
          clientMutationId: "offline-3",
          kind: "measurement",
          measurement: { ...base, instrumentId },
        },
        {
          clientMutationId: "offline-3",
          kind: "measurement",
          measurement: { ...base, instrumentId },
        },
      ],
    });
    expect(duplicateBatch.results[1]?.errorCode).toBe("mobile_duplicate_key_in_batch");
  }, 30_000);
});
