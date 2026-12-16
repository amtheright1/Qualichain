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
  spcAttributeSubgroups,
  tenants,
  users,
} from "@qualichain/db/schema";
import { createTestDatabase } from "@qualichain/db/test-utils";
import {
  calculateCapability,
  calculateHistogram,
  calculateIndividuals,
  calculateNormality,
  calculateXbarR,
  calculateXbarS,
  evaluateSpcRules,
} from "@qualichain/quality";
import { eq } from "drizzle-orm";
import { PDFDocument } from "pdf-lib";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { readIndustrialSpreadsheet } from "./industrial-spreadsheet";
import {
  addCalibration,
  createInstrument,
  createMsaRuleSet,
  grantInstrumentDerogation,
  recordMsaStudy,
} from "./msa-services";
import type { Actor } from "./services";
import { createAnnotation, listAnnotations } from "./spc-annotation-services";
import { exportCapabilityStudy } from "./spc-capability-report";
import { importSpcCsv } from "./spc-import";
import {
  addReactionStep,
  createSpcRuleSet,
  deliverAlerts,
  evaluateChart,
  ingestAttributeSubgroup,
  ingestMeasurement,
  listAlerts,
  listAttributeSubgroups,
  listMeasurements,
  recordCapabilityStudy,
} from "./spc-services";

// DÉMO — non normatives : données arithmétiques, aucune constante ou limite validée.
describe("SPC incrément 11", () => {
  it("places boundary values once and conserves the histogram sample", () => {
    expect(calculateHistogram([0, 1, 2, 2, 3, 4, 5, 6, 6])).toEqual([
      { lower: 0, upper: 2, count: 2 },
      { lower: 2, upper: 4, count: 3 },
      { lower: 4, upper: 6, count: 4 },
    ]);
    expect(calculateHistogram([2, 2, 2])).toEqual([{ lower: 2, upper: 2, count: 3 }]);
    expect(() => calculateHistogram([NaN])).toThrow();
  });
  it("reproduces independent X̄/S limits with subgroup deviations of 1 and 2", () => {
    const constants = { c4: 0.8, sigmaMultiplier: 2, subgroupSize: 3 };
    const chart = calculateXbarS({
      subgroups: [
        [1, 2, 3],
        [4, 6, 8],
      ],
      constants,
    });
    expect(chart.points.map((point) => point.standardDeviation)).toEqual([1, 2]);
    expect(chart.centerline).toEqual(4);
    expect(chart.sigma).toEqual(1.875);
    expect(chart.lcl).toBeCloseTo(1.83493649054, 10);
    expect(chart.ucl).toBeCloseTo(6.16506350946, 10);
    expect(chart.secondary.centerline).toEqual(1.5);
    expect(chart.secondary.lcl).toBe(0);
    expect(chart.secondary.ucl).toBeCloseTo(3.75, 10);
    expect(() =>
      calculateXbarS({
        subgroups: [
          [1, 2, 3],
          [4, 6],
        ],
        constants,
      }),
    ).toThrow("invalid_xbar_s_study");
  });

  it("calcule cartes, signaux, capabilité et normalité sans verdict normatif", () => {
    const xbar = calculateXbarR({
      subgroups: [
        [9.9, 10.0],
        [10.0, 10.1],
        [10.1, 10.2],
      ],
      constants: { a2: 1.88, d2: 1.128, d3: 0, d4: 3.267 },
    });
    expect(xbar.centerline).toBeCloseTo(10.05);
    expect(xbar.ucl).toBeGreaterThan(xbar.centerline);
    expect(xbar.conclusion).toBe("unvalidated");
    const individuals = calculateIndividuals({
      values: [9.9, 10.0, 10.1, 10.2, 10.0],
      constants: { e2: 2.66, d2: 1.128, d3: 0, d4: 3.267 },
    });
    expect(individuals.sigma).toBeGreaterThan(0);
    expect(individuals.conclusion).toBe("unvalidated");
    const signals = evaluateSpcRules({
      values: [10.1, 10.2, 10.3, 10.0],
      centerline: 10.0,
      sigma: 0.1,
      ucl: 10.3,
      lcl: 9.7,
      rules: [
        { id: "r1", kind: "same_side", params: { runLength: 3 } },
        { id: "r2", kind: "trend", params: { runLength: 3 } },
      ],
    });
    expect(signals.signals.length).toBeGreaterThan(0);
    expect(signals.conclusion).toBe("unvalidated");
    const capability = calculateCapability({
      values: [9.9, 10.0, 10.1, 10.2, 9.8],
      lowerSpec: 9.5,
      upperSpec: 10.5,
      sigmaWithin: 0.1,
    });
    expect(capability.cpk).not.toBeNull();
    expect(capability.conclusion).toBe("unvalidated");
    const normality = calculateNormality({ values: [9.9, 10.0, 10.1, 10.2, 9.8] });
    expect(normality.method).toBe("jarque_bera");
    expect(normality.pValue).not.toBeNull();
    expect(normality.conclusion).toBe("unvalidated");
  });

  let testDb: Awaited<ReturnType<typeof createTestDatabase>>;
  let engineer: Actor, admin: Actor, otherTenant: Actor;
  let characteristicId: string, instrumentId: string, ruleSetId: string, msaRuleSetId: string;

  beforeAll(async () => {
    testDb = await createTestDatabase();
    const tenantId = randomUUID(),
      siteId = randomUUID(),
      otherId = randomUUID();
    const ids = [randomUUID(), randomUUID(), randomUUID()];
    const passwordHash = await hashPassword("Demo1234!");
    await testDb.db.insert(tenants).values([
      { id: tenantId, slug: "spc-test", name: "SPC test" },
      { id: otherId, slug: "spc-other", name: "Other" },
    ]);
    await testDb.db.insert(sites).values({ id: siteId, tenantId, code: "S", name: "Site" });
    await testDb.db.insert(users).values(
      ids.map((id, index) => ({
        id,
        email: `spc${index}@test.local`,
        displayName: `SPC ${index}`,
        passwordHash,
      })),
    );
    let engineerMembershipId = "";
    for (const [index, role] of [
      "quality_engineer",
      "admin_client",
      "quality_engineer",
    ].entries()) {
      const userId = ids[index];
      if (!userId) throw new Error("missing demo user");
      const membershipId = randomUUID();
      if (index === 0) engineerMembershipId = membershipId;
      await testDb.db.insert(memberships).values({
        id: membershipId,
        tenantId: index === 2 ? otherId : tenantId,
        userId,
        siteId: index === 0 ? siteId : null,
        role: role as Actor["role"],
      });
    }
    const [engineerId, adminId, otherUserId] = ids;
    if (!engineerId || !adminId || !otherUserId) throw new Error("missing demo users");
    engineer = { tenantId, siteId, userId: engineerId, role: "quality_engineer" };
    admin = { tenantId, siteId: null, userId: adminId, role: "admin_client" };
    otherTenant = {
      tenantId: otherId,
      siteId: null,
      userId: otherUserId,
      role: "quality_engineer",
    };
    const projectId = randomUUID(),
      productId = randomUUID(),
      revisionId = randomUUID(),
      classId = randomUUID();
    characteristicId = randomUUID();
    await testDb.db.insert(projects).values({
      id: projectId,
      tenantId,
      siteId,
      code: "SPC-PROJECT",
      name: "SPC study project",
    });
    await testDb.db.insert(products).values({
      id: productId,
      tenantId,
      code: "SPC-PRODUCT",
      name: "SPC product",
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
      code: "SPC-CC-01",
      name: "DÉMO — caractéristique non normative",
      unit: "mm",
      lowerLimit: 9.5,
      upperLimit: 10.5,
    });
    const instrument = await createInstrument(testDb.db, engineer, {
      code: "DEMO-SPC-01",
      name: "DÉMO — instrument non normatif",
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
      code: "SPC-MSA-RULES",
      version: 1,
      provenance: "FOURNI PAR LE CLIENT — TEST",
      validated: true,
      ndcFactor: 1.41,
      maxPercentRr: 100,
      minKappa: 0.5,
      allowDerogation: true,
    });
    msaRuleSetId = msaRule.id;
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
    const ruleSet = await createSpcRuleSet(testDb.db, engineer, {
      code: "DEMO-SPC-IND",
      version: 1,
      chartKind: "individuals",
      validated: false,
      constants: { e2: 2.66, d2: 1.128, d3: 0, d4: 3.267 },
      rules: [
        { id: "r1", kind: "beyond_limits", params: {} },
        { id: "r2", kind: "same_side", params: { runLength: 3 } },
        { id: "r3", kind: "trend", params: { runLength: 3 } },
        { id: "r4", kind: "beyond_sigma", params: { n: 2, m: 3, sigmaMultiple: 1 } },
      ],
    });
    ruleSetId = ruleSet.id;
  }, 30_000);
  afterAll(async () => testDb?.client.close());

  it("ingère des mesures brutes idempotentes et bloque un instrument invalide hors dérogation", async () => {
    const { db } = testDb;
    const siteId = engineer.siteId;
    if (!siteId) throw new Error("missing demo site");
    const base = new Date(Date.now() + 60_000);
    const values = [9.9, 10.0, 10.1, 10.2, 10.3, 10.4, 9.8, 9.9, 10.0, 10.1, 10.2, 10.3];
    for (const [index, value] of values.entries()) {
      await ingestMeasurement(db, engineer, {
        characteristicId,
        instrumentId,
        value,
        unit: "mm",
        precision: 0.01,
        lot: "LOT-DEMO",
        measuredAt: new Date(base.getTime() + index * 1_000),
        source: "manual",
        clientMutationId: `spc-mutation-${index}`,
        metadata: { demo: true },
      });
    }
    const duplicate = await ingestMeasurement(db, engineer, {
      characteristicId,
      instrumentId,
      value: values[0] ?? 0,
      unit: "mm",
      precision: 0.01,
      lot: "LOT-DEMO",
      measuredAt: new Date(base.getTime()),
      source: "manual",
      clientMutationId: "spc-mutation-0",
      metadata: { demo: true },
    });
    expect(duplicate.duplicate).toBe(true);
    await expect(
      ingestMeasurement(db, engineer, {
        characteristicId,
        instrumentId,
        value: 99,
        unit: "mm",
        precision: 0.01,
        lot: "LOT-DEMO",
        measuredAt: new Date(base.getTime()),
        source: "manual",
        clientMutationId: "spc-mutation-0",
        metadata: { demo: true },
      }),
    ).rejects.toThrow();
    await expect(
      ingestMeasurement(db, otherTenant, {
        characteristicId,
        instrumentId,
        value: 10,
        unit: "mm",
        precision: 0.01,
        lot: "LOT-OTHER",
        measuredAt: base,
        source: "manual",
        clientMutationId: "spc-other-mutation",
      }),
    ).rejects.toThrow();
    const uncalibrated = await createInstrument(db, engineer, {
      code: "DEMO-SPC-NO-CAL",
      name: "DÉMO — sans étalonnage",
      siteId,
      resolution: 0.01,
      unit: "mm",
    });
    await expect(
      ingestMeasurement(db, engineer, {
        characteristicId,
        instrumentId: uncalibrated.id,
        value: 10,
        unit: "mm",
        precision: 0.01,
        lot: "LOT-NO-CAL",
        measuredAt: base,
        source: "manual",
        clientMutationId: "spc-no-cal-mutation",
      }),
    ).rejects.toThrow();
    await grantInstrumentDerogation(db, admin, {
      instrumentId: uncalibrated.id,
      ruleSetId: msaRuleSetId,
      reason: "DÉMO — dérogation non normative",
      expiresAt: new Date(Date.now() + 86_400_000),
    });
    const allowed = await ingestMeasurement(db, engineer, {
      characteristicId,
      instrumentId: uncalibrated.id,
      value: 10,
      unit: "mm",
      precision: 0.01,
      lot: "LOT-DEROGATION",
      measuredAt: base,
      source: "manual",
      clientMutationId: "spc-derogation-mutation",
    });
    expect(allowed.duplicate).toBe(false);
  }, 30_000);

  it("évalue une carte, déduplique les alertes et clôt après réaction complète", async () => {
    const { db } = testDb;
    const first = await evaluateChart(db, engineer, {
      ownerId: engineer.userId,
      characteristicId,
      instrumentId,
      ruleSetId,
    });
    const id = first.alerts[0]?.id;
    if (!id) throw new Error("Expected signal");
    expect(send).toHaveBeenCalledTimes(1);
    await expect(deliverAlerts(db, engineer, [id], otherTenant.userId)).rejects.toMatchObject({
      status: 403,
    });
    await expect(deliverAlerts(db, engineer, [id], engineer.userId)).resolves.toBe("sent");
    await expect(deliverAlerts(db, engineer, [id], engineer.userId)).resolves.toBe("unchanged");
    expect(send).toHaveBeenCalledTimes(2);
    expect(first.signals.length).toBeGreaterThan(0);
    expect(first.alerts.length).toBeGreaterThan(0);
    const second = await evaluateChart(db, engineer, {
      characteristicId,
      instrumentId,
      ruleSetId,
    });
    expect(second.alerts.length).toBe(0);
    const xbarSRule = await createSpcRuleSet(db, engineer, {
      code: "TEST-XBAR-S",
      version: 1,
      chartKind: "xbar_s",
      validated: false,
      constants: { c4: 0.8, subgroupSize: 3, sigmaMultiplier: 0.1 },
      rules: [{ id: "test-limits", kind: "beyond_limits", params: {} }],
    });
    const input = { characteristicId, instrumentId, ruleSetId: xbarSRule.id };
    await expect(evaluateChart(db, engineer, { ...input, subgroupSize: 2 })).rejects.toMatchObject({
      code: "spc_invalid_subgroup",
    });
    const grouped = await evaluateChart(db, engineer, input);
    expect(grouped.chart).toMatchObject({ method: "xbar_s", constants: { subgroupSize: 3 } });
    expect(grouped.chart.points).toHaveLength(4);
    expect(grouped.alerts.length).toBeGreaterThan(0);
    expect(grouped.alerts[0]?.signalKey.split(",")).toHaveLength(3);
    expect((await evaluateChart(db, engineer, input)).alerts).toHaveLength(0);
    const rangeRules = await createSpcRuleSet(db, engineer, {
      code: "TEST-RANGE-SIGNAL",
      version: 1,
      chartKind: "xbar_r",
      validated: false,
      constants: { d2: 1.1, d3: 0, d4: 0.1, a2: 0.5 },
      rules: [{ id: "fixture-outside", kind: "beyond_limits", params: {} }],
    });
    const rangeInput = { ...input, ruleSetId: rangeRules.id, subgroupSize: 3 };
    const rangeChart = await evaluateChart(db, engineer, rangeInput);
    expect(rangeChart.signals.some((signal) => signal.component === "dispersion")).toBe(true);
    expect(
      rangeChart.alerts
        .find((alert) => alert.signalKey.endsWith(":dispersion"))
        ?.signalKey.split(","),
    ).toHaveLength(3);
    expect((await evaluateChart(db, engineer, rangeInput)).alerts).toHaveLength(0);
    const open = await listAlerts(db, engineer, { status: "open" });
    const alert = open[0];
    if (!alert) throw new Error("missing open alert");
    const containment = await addReactionStep(db, engineer, {
      alertId: alert.id,
      kind: "containment",
      notes: "DÉMO — containment non normatif",
    });
    expect(containment.closed).toBe(false);
    const stillOpen = await listAlerts(db, engineer, { status: "open" });
    expect(stillOpen.some((row) => row.id === alert.id)).toBe(true);
    const closureInput = {
      alertId: alert.id,
      kind: "closure" as const,
      notes: "DÉMO — clôture non normative",
    };
    await expect(addReactionStep(db, engineer, closureInput)).rejects.toMatchObject({
      code: "spc_reaction_verification_required",
    });
    await addReactionStep(db, engineer, {
      alertId: alert.id,
      kind: "verification",
      notes: "Vérification des mesures après la mise en sécurité",
    });
    const outcomes = await Promise.allSettled([
      addReactionStep(db, engineer, closureInput),
      addReactionStep(db, engineer, closureInput),
    ]);
    const closure = outcomes.find((result) => result.status === "fulfilled")?.value;
    expect(outcomes.find((result) => result.status === "rejected")).toMatchObject({
      reason: { code: "spc_alert_closed" },
    });
    expect(closure?.closed).toBe(true);
    await expect(
      addReactionStep(db, engineer, {
        alertId: alert.id,
        kind: "closure",
        notes: "DÉMO — seconde clôture",
      }),
    ).rejects.toThrow();
  }, 30_000);

  it("enregistre une capabilité exploratoire avec test de normalité", async () => {
    const study = await recordCapabilityStudy(testDb.db, engineer, {
      characteristicId,
      instrumentId,
      ruleSetId,
      d2: 1.128,
    });
    expect(study.result.cpk).not.toBeNull();
    expect(study.result.conclusion).toBe("unvalidated");
    expect(study.normality.method).toBe("jarque_bera");
    expect(study.normality.conclusion).toBe("unvalidated");
    const pdf = await exportCapabilityStudy(testDb.db, engineer, study.id, "pdf", "fr");
    expect((await PDFDocument.load(pdf)).getTitle()).toBe("QualiChain · Étude de capabilité SPC");
    const xlsx = await exportCapabilityStudy(testDb.db, engineer, study.id, "xlsx", "en");
    const rows = (await readIndustrialSpreadsheet("capability.xlsx", xlsx)).rows;
    const sampleCount = rows
      .filter((row) => row.values[0] === "Histogramme / Histogram")
      .reduce((sum, row) => sum + Number(row.values[2]), 0);
    expect(sampleCount).toBe(study.result.sampleSize);
    await expect(
      exportCapabilityStudy(testDb.db, otherTenant, study.id, "pdf", "fr"),
    ).rejects.toMatchObject({ status: 404 });
  }, 30_000);

  it("records validated-scope attribute samples and deduplicates alerts without changing variable measurements", async () => {
    const { db } = testDb;
    const variableBefore = await listMeasurements(db, engineer, { characteristicId });
    const base = Date.now() + 60_000;
    const sample = {
      characteristicId,
      instrumentId,
      countKind: "nonconforming" as const,
      count: 3,
      sampleSize: 100,
      lot: "ATTRIBUTES",
      clientMutationId: "attr-1",
      measuredAt: new Date(base),
    };
    const first = await ingestAttributeSubgroup(db, engineer, sample);
    expect((await ingestAttributeSubgroup(db, engineer, sample)).id).toBe(first.id);
    await expect(
      ingestAttributeSubgroup(db, engineer, { ...sample, count: 5 }),
    ).rejects.toMatchObject({ code: "spc_idempotency_conflict" });
    await expect(
      ingestAttributeSubgroup(db, engineer, {
        ...sample,
        count: 101,
        clientMutationId: "attr-invalid",
      }),
    ).rejects.toMatchObject({ code: "spc_invalid_attribute_subgroup" });
    await expect(ingestAttributeSubgroup(db, otherTenant, sample)).rejects.toMatchObject({
      status: 404,
    });
    await ingestAttributeSubgroup(db, engineer, {
      ...sample,
      count: 45,
      clientMutationId: "attr-2",
      measuredAt: new Date(base + 1000),
    });
    await expect(
      db
        .update(spcAttributeSubgroups)
        .set({ count: 0 })
        .where(eq(spcAttributeSubgroups.id, first.id)),
    ).rejects.toThrow();
    expect(await listAttributeSubgroups(db, engineer, { characteristicId })).toHaveLength(2);
    const rule = await createSpcRuleSet(db, engineer, {
      code: "TEST-ATTR-P",
      version: 1,
      chartKind: "p",
      validated: false,
      constants: { sigmaMultiplier: 3 },
      rules: [{ id: "limits", kind: "beyond_limits", params: {} }],
    });
    const input = { characteristicId, instrumentId, ruleSetId: rule.id };
    const evaluation = await evaluateChart(db, engineer, input);
    expect(evaluation.chart).toMatchObject({ method: "p", pooledRate: 0.24 });
    expect(evaluation.alerts).toHaveLength(2);
    expect((await evaluateChart(db, engineer, input)).alerts).toEqual([]);
    expect(await listMeasurements(db, engineer, { characteristicId })).toEqual(variableBefore);
  }, 30_000);

  it("imports CSV measurements and counts atomically under the normal scope and MSA gate", async () => {
    const { db } = testDb;
    const measuredAt = new Date(Date.now() + 75_000).toISOString();
    const header = "id;measuredAt;lot;value;precision;unit";
    const row = `source-1;${measuredAt};CSV;10.1;0.01;mm`;
    const file = (...rows: string[]) => new File([rows.join("\n")], "series.csv");
    const input = { characteristicId, instrumentId, kind: "variable" };
    await expect(importSpcCsv(db, otherTenant, file(header, row), input)).rejects.toMatchObject({
      status: 404,
    });
    await expect(importSpcCsv(db, engineer, file(header, row, row), input)).rejects.toMatchObject({
      row: 3,
      code: "spc_import_duplicate",
    });
    await expect(
      importSpcCsv(
        db,
        engineer,
        file(header, row, `source-2;${measuredAt};CSV;10.2;0.01;kg`),
        input,
      ),
    ).rejects.toMatchObject({ row: 3 });
    expect(
      (await listMeasurements(db, engineer, { characteristicId })).filter(
        (item) => item.lot === "CSV",
      ),
    ).toEqual([]);
    expect(await importSpcCsv(db, engineer, file(header, row), input)).toEqual({
      imported: 1,
      duplicates: 0,
    });
    expect(await importSpcCsv(db, engineer, file(header, row), input)).toEqual({
      imported: 0,
      duplicates: 1,
    });
    await expect(
      importSpcCsv(db, engineer, file(header, row.replace("10.1", "10.3")), input),
    ).rejects.toMatchObject({ row: 2, code: "spc_idempotency_conflict" });
    const counter = file(
      "id;measuredAt;lot;count;sampleSize;countKind",
      `counter-1;${measuredAt};CSV;4;20;nonconforming`,
    );
    expect(await importSpcCsv(db, engineer, counter, { ...input, kind: "attribute" })).toEqual({
      imported: 1,
      duplicates: 0,
    });
    expect(
      (await listAttributeSubgroups(db, engineer, { characteristicId })).find(
        (item) => item.lot === "CSV",
      ),
    ).toMatchObject({ count: 4, sampleSize: 20 });
  });

  it("annote la carte (SPC-06) sans modifier la valeur brute", async () => {
    const { db } = testDb;
    const measurements = await listMeasurements(db, engineer, { characteristicId, limit: 5 });
    const measurement = measurements[0];
    if (!measurement) throw new Error("missing demo measurement");
    const created = await createAnnotation(db, engineer, {
      characteristicId,
      measurementId: measurement.id,
      kind: "lot",
      label: "DÉMO — lot non normatif",
      notes: "DÉMO — annotation non normative",
      annotatedAt: measurement.measuredAt,
    });
    expect(created.id).toBeTruthy();
    const rows = await listAnnotations(db, engineer, { characteristicId });
    const row = rows.find((entry) => entry.annotation.id === created.id);
    expect(row?.annotation.kind).toBe("lot");
    expect(row?.measurementValue).toBe(measurement.value);
    const after = await listMeasurements(db, engineer, { characteristicId, limit: 5 });
    expect(after.find((entry) => entry.id === measurement.id)?.value).toBe(measurement.value);
    await expect(
      createAnnotation(db, engineer, {
        characteristicId,
        measurementId: measurement.id,
        kind: "invalid",
        label: "",
        annotatedAt: measurement.measuredAt,
      }),
    ).rejects.toThrow();
    await expect(listAnnotations(db, otherTenant, { characteristicId })).rejects.toThrow();
  }, 30_000);
});

const send = vi.hoisted(() => vi.fn().mockResolvedValueOnce("failed").mockResolvedValue("sent"));
vi.mock("./governance-mail", () => ({ sendGovernanceMail: send }));
it("detects central and two-sided runs at configured distances", () => {
  const input = {
    values: [0, 1, -1, 3, -2, 4],
    centerline: 0,
    sigma: 1,
    rules: (["inside_sigma", "outside_sigma"] as const).map((kind) => ({
      id: kind,
      kind,
      params: { runLength: 3, sigmaMultiple: 1 },
    })),
  };
  expect(evaluateSpcRules(input).signals.map((s) => s.indices)).toEqual([
    [0, 1, 2],
    [3, 4, 5],
  ]);
  expect(evaluateSpcRules({ ...input, sigma: 0 }).signals).toHaveLength(0);
});
