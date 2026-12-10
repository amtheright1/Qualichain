import { randomUUID } from "node:crypto";
import { hashPassword } from "@qualichain/auth";
import {
  auditEvents,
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
import {
  calculateAttributeAgreement,
  calculateBias,
  calculateLinearity,
  calculateStability,
  calculateVariableRr,
} from "@qualichain/quality";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  addCalibration,
  assessInstrumentForSpc,
  createInstrument,
  createMsaRuleSet,
  grantInstrumentDerogation,
  recordMsaStudy,
} from "./msa-services";
import type { Actor } from "./services";

// DÉMO — non normatives : données arithmétiques, aucune limite qualité validée.
describe("MSA incrément 9", () => {
  it("calcule des résultats déterministes sans conclusion normative", () => {
    const variables = calculateVariableRr({
      method: "anova",
      ndcFactor: 1.41,
      observations: [
        { part: "A", appraiser: "X", values: [1, 1] },
        { part: "B", appraiser: "X", values: [2, 2] },
        { part: "A", appraiser: "Y", values: [1, 1] },
        { part: "B", appraiser: "Y", values: [2, 2] },
      ],
    });
    expect(variables.percentRr).toBe(0);
    expect(variables.ndc).toBeNull();
    expect(() =>
      calculateVariableRr({
        method: "average_range",
        ndcFactor: 1.41,
        observations: [{ part: "A", appraiser: "X", values: [1, 2] }],
      }),
    ).toThrow();
    const attributes = calculateAttributeAgreement([
      { part: "A", appraiser: "X", trial: 1, reference: "yes", result: "yes" },
      { part: "B", appraiser: "X", trial: 1, reference: "no", result: "no" },
    ]);
    expect(attributes.kappa).toBe(1);
    expect(attributes.agreement).toBe(1);
    expect(
      calculateAttributeAgreement([
        { part: "A", appraiser: "X", trial: 1, reference: "yes", result: "yes" },
      ]).kappa,
    ).toBeNull();
    const averageRange = calculateVariableRr({
      method: "average_range",
      ndcFactor: 1.41,
      rangeConstants: { repeatability: 1, reproducibility: 1, partVariation: 1 },
      observations: [
        { part: "A", appraiser: "X", values: [1, 1.2] },
        { part: "B", appraiser: "X", values: [2, 2.2] },
        { part: "A", appraiser: "Y", values: [1.1, 1.3] },
        { part: "B", appraiser: "Y", values: [2.1, 2.3] },
      ],
    });
    expect(averageRange.percentRr).not.toBeNull();
    const bias = calculateBias({ reference: 10, measurements: [9.9, 10.1] });
    expect(bias.bias).toBeCloseTo(0);
    expect(bias.tStatistic).toBe(0);
    expect(() => calculateBias({ reference: 10, measurements: [10] })).toThrow();
    const linearity = calculateLinearity({
      references: [
        { reference: 10, measurements: [10.1, 10.0] },
        { reference: 20, measurements: [20.2, 20.1] },
        { reference: 30, measurements: [30.3, 30.3] },
      ],
    });
    expect(linearity.slope).toBeGreaterThan(0);
    expect(linearity.rSquared).not.toBeNull();
    expect(() =>
      calculateLinearity({
        references: [
          { reference: 10, measurements: [10] },
          { reference: 10, measurements: [10] },
        ],
      }),
    ).toThrow();
    const stability = calculateStability({
      series: [
        { at: "2026-12-01T00:00:00Z", measurements: [10] },
        { at: "2026-12-03T00:00:00Z", measurements: [10.2] },
      ],
    });
    expect(stability.slope).toBeCloseTo(0.1);
    expect(() =>
      calculateStability({
        series: [
          { at: "2026-12-03T00:00:00Z", measurements: [10] },
          { at: "2026-12-03T00:00:00Z", measurements: [10] },
        ],
      }),
    ).toThrow();
  });

  let testDb: Awaited<ReturnType<typeof createTestDatabase>>;
  let engineer: Actor, admin: Actor, otherTenant: Actor, operator: Actor;
  let characteristicId: string;
  beforeAll(async () => {
    testDb = await createTestDatabase();
    const tenantId = randomUUID(),
      siteId = randomUUID(),
      otherId = randomUUID();
    const ids = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
    const passwordHash = await hashPassword("Demo1234!");
    await testDb.db.insert(tenants).values([
      { id: tenantId, slug: "msa-test", name: "MSA test" },
      { id: otherId, slug: "msa-other", name: "Other" },
    ]);
    await testDb.db.insert(sites).values({ id: siteId, tenantId, code: "S", name: "Site" });
    await testDb.db.insert(users).values(
      ids.map((id, index) => ({
        id,
        email: `msa${index}@test.local`,
        displayName: `MSA ${index}`,
        passwordHash,
      })),
    );
    let engineerMembershipId = "";
    for (const [index, role] of [
      "quality_engineer",
      "admin_client",
      "quality_engineer",
      "operator",
    ].entries()) {
      const userId = ids[index];
      if (!userId) throw new Error("missing demo user");
      const membershipId = randomUUID();
      if (index === 0) engineerMembershipId = membershipId;
      await testDb.db.insert(memberships).values({
        id: membershipId,
        tenantId: index === 2 ? otherId : tenantId,
        userId,
        siteId: index === 0 || index === 3 ? siteId : null,
        role: role as Actor["role"],
      });
    }
    const [engineerId, adminId, otherUserId, operatorId] = ids;
    if (!engineerId || !adminId || !otherUserId || !operatorId)
      throw new Error("missing demo users");
    engineer = { tenantId, siteId, userId: engineerId, role: "quality_engineer" };
    admin = { tenantId, siteId: null, userId: adminId, role: "admin_client" };
    otherTenant = {
      tenantId: otherId,
      siteId: null,
      userId: otherUserId,
      role: "quality_engineer",
    };
    operator = { tenantId, siteId, userId: operatorId, role: "operator" };
    const projectId = randomUUID(),
      productId = randomUUID(),
      revisionId = randomUUID(),
      classId = randomUUID();
    characteristicId = randomUUID();
    await testDb.db.insert(projects).values({
      id: projectId,
      tenantId,
      siteId,
      code: "MSA-PROJECT",
      name: "MSA study project",
    });
    await testDb.db.insert(products).values({
      id: productId,
      tenantId,
      code: "MSA-PRODUCT",
      name: "MSA product",
    });
    await testDb.db.insert(projectTeamMembers).values({
      id: randomUUID(),
      tenantId,
      projectId,
      membershipId: engineerMembershipId,
      assignedByUserId: adminId,
    });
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
      code: "MSA-CC-01",
      name: "DÉMO — caractéristique non normative",
      unit: "mm",
    });
  });
  afterAll(async () => testDb?.client.close());

  it("borne le parc au tenant/site, trace étalonnage et refuse la mesure sans MSA acceptable", async () => {
    const { db } = testDb;
    const siteId = engineer.siteId;
    if (!siteId) throw new Error("missing demo site");
    const instrument = await createInstrument(db, engineer, {
      code: "DEMO-MSA-01",
      name: "DÉMO — non normatif",
      siteId,
      resolution: 0.01,
      unit: "mm",
    });
    await expect(
      assessInstrumentForSpc(db, otherTenant, {
        instrumentId: instrument.id,
        at: new Date("2026-12-10T12:00:00Z"),
      }),
    ).rejects.toThrow();
    await expect(
      createInstrument(db, operator, {
        code: "x",
        name: "x",
        siteId,
        resolution: 1,
        unit: "mm",
      }),
    ).rejects.toThrow();
    await addCalibration(db, engineer, {
      instrumentId: instrument.id,
      performedAt: "2026-12-01",
      dueAt: "2027-01-01",
      certificate: "DEMO — non normatif",
      passed: true,
    });
    const result = await assessInstrumentForSpc(db, engineer, {
      instrumentId: instrument.id,
      at: new Date("2026-12-10T12:00:00Z"),
    });
    expect(result.allowed).toBe(false);
    expect(result.reasons).toContain("msa_unverified");
    const rules = await createMsaRuleSet(db, admin, {
      code: "DEMO — non normatif",
      version: 1,
      validated: false,
      ndcFactor: 1.41,
    });
    await recordMsaStudy(db, engineer, {
      instrumentId: instrument.id,
      ruleSetId: rules.id,
      kind: "attribute",
      observations: [
        { part: "A", appraiser: "X", trial: 1, reference: "yes", result: "yes" },
        { part: "B", appraiser: "X", trial: 1, reference: "no", result: "no" },
      ],
    });
    expect(
      (
        await assessInstrumentForSpc(db, engineer, {
          instrumentId: instrument.id,
          at: new Date("2026-12-10T12:00:00Z"),
        })
      ).allowed,
    ).toBe(false);
    await expect(
      grantInstrumentDerogation(db, engineer, {
        instrumentId: instrument.id,
        reason: "test",
        expiresAt: new Date("2026-12-11"),
      }),
    ).rejects.toThrow();
    expect(
      (await db.select().from(auditEvents).where(eq(auditEvents.tenantId, engineer.tenantId)))
        .length,
    ).toBeGreaterThan(0);
  });

  it("enregistre les études de biais, linéarité et stabilité comme exploratoires", async () => {
    const { db } = testDb;
    const siteId = engineer.siteId;
    if (!siteId) throw new Error("missing demo site");
    const instrument = await createInstrument(db, engineer, {
      code: "DEMO-MSA-04",
      name: "DÉMO — non normatif",
      siteId,
      resolution: 0.01,
      unit: "mm",
    });
    const rules = await createMsaRuleSet(db, admin, {
      code: "DEMO-MSA-04-RULES",
      version: 1,
      validated: false,
      ndcFactor: 1.41,
    });
    const bias = await recordMsaStudy(db, engineer, {
      instrumentId: instrument.id,
      characteristicId,
      ruleSetId: rules.id,
      kind: "bias",
      observations: { reference: 10, measurements: [9.9, 10.1] },
    });
    expect(bias.acceptable).toBeNull();
    expect(bias.result.conclusion).toBe("unvalidated");
    const linearity = await recordMsaStudy(db, engineer, {
      instrumentId: instrument.id,
      characteristicId,
      ruleSetId: rules.id,
      kind: "linearity",
      observations: {
        references: [
          { reference: 10, measurements: [10.1, 10] },
          { reference: 20, measurements: [20.2, 20.1] },
        ],
      },
    });
    expect(linearity.acceptable).toBeNull();
    const stability = await recordMsaStudy(db, engineer, {
      instrumentId: instrument.id,
      characteristicId,
      ruleSetId: rules.id,
      kind: "stability",
      observations: {
        series: [
          { at: "2026-12-01T00:00:00Z", measurements: [10] },
          { at: "2026-12-03T00:00:00Z", measurements: [10.1] },
        ],
      },
    });
    expect(stability.acceptable).toBeNull();
    await expect(
      recordMsaStudy(db, engineer, {
        instrumentId: instrument.id,
        ruleSetId: rules.id,
        kind: "bias",
        observations: { reference: 10, measurements: [9.9, 10.1] },
      }),
    ).rejects.toThrow();
    expect(
      (
        await assessInstrumentForSpc(db, engineer, {
          instrumentId: instrument.id,
          at: new Date("2026-12-10T12:00:00Z"),
        })
      ).allowed,
    ).toBe(false);
  });

  it("n'autorise une dérogation qu'avec une politique configurée et un administrateur, puis expire", async () => {
    const { db } = testDb;
    const siteId = engineer.siteId;
    if (!siteId) throw new Error("missing demo site");
    const instrument = await createInstrument(db, admin, {
      code: "DEMO-EXCEPTION",
      name: "DÉMO — non normatif",
      siteId,
      resolution: 0.01,
      unit: "mm",
    });
    await expect(
      createMsaRuleSet(db, admin, {
        code: "DÉMO — non normatives",
        version: 2,
        provenance: "DÉMO — non normatives",
        validated: true,
        ndcFactor: 1.41,
        maxPercentRr: 30,
        minKappa: 0.8,
      }),
    ).rejects.toThrow();
    const rules = await createMsaRuleSet(db, admin, {
      code: "CLIENT-ATTESTED",
      version: 3,
      provenance: "Client: validation métier attestée",
      validated: true,
      ndcFactor: 1.41,
      maxPercentRr: 30,
      minKappa: 0.8,
      allowDerogation: true,
    });
    await expect(
      grantInstrumentDerogation(db, engineer, {
        instrumentId: instrument.id,
        ruleSetId: rules.id,
        reason: "test",
        expiresAt: new Date(Date.now() + 60_000),
      }),
    ).rejects.toThrow();
    const grant = await grantInstrumentDerogation(db, admin, {
      instrumentId: instrument.id,
      ruleSetId: rules.id,
      reason: "Exception documentée",
      expiresAt: new Date(Date.now() + 60_000),
    });
    const during = await assessInstrumentForSpc(db, engineer, {
      instrumentId: instrument.id,
      at: new Date(Date.now() + 1000),
    });
    expect(during).toMatchObject({
      allowed: true,
      derogationId: grant.id,
      reasons: ["calibration_invalid", "msa_unverified"],
    });
    expect(
      (
        await assessInstrumentForSpc(db, engineer, {
          instrumentId: instrument.id,
          at: new Date(Date.now() + 120_000),
        })
      ).allowed,
    ).toBe(false);
  });
});
