import { randomUUID } from "node:crypto";
import { hashPassword } from "@qualichain/auth";
import type { Database } from "@qualichain/db/client";
import {
  characteristicClasses,
  characteristics,
  fmeaActions,
  fmeaCauses,
  fmeaFailureChains,
  fmeaFailureModes,
  fmeaFunctions,
  fmeas,
  memberships,
  msaInstruments,
  ppapClientProfiles,
  ppapLevelRules,
  ppapSubmissions,
  productRevisions,
  products,
  projectDeliverables,
  projectPhases,
  projects,
  projectTeamMembers,
  sites,
  spcAlerts,
  spcCapabilityStudies,
  spcEvaluations,
  spcRuleSets,
  tenants,
  users,
} from "@qualichain/db/schema";
import { createTestDatabase } from "@qualichain/db/test-utils";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getOperationalDashboard } from "./dashboard-services";
import type { Actor } from "./services";

let db: Database;
let close: () => Promise<void>;
let passwordHash: string;
const at = new Date("2026-12-10T12:00:00Z");

async function addProject(tenantId: string, siteId: string, ownerId: string, code: string) {
  const projectId = randomUUID(),
    productId = randomUUID(),
    revisionId = randomUUID();
  const characteristicId = randomUUID(),
    instrumentId = randomUUID();
  await db.insert(projects).values({ id: projectId, tenantId, siteId, code, name: code });
  const phaseId = randomUUID();
  await db.insert(projectPhases).values({
    id: phaseId,
    tenantId,
    projectId,
    sequence: 1,
    name: "Demo",
    status: "complete",
  });
  await db.insert(projectDeliverables).values({
    id: randomUUID(),
    tenantId,
    projectId,
    phaseId,
    code: "D1",
    title: "Demo",
    status: "complete",
  });
  await db.insert(products).values({ id: productId, tenantId, code, name: code });
  await db.insert(productRevisions).values({
    id: revisionId,
    tenantId,
    productId,
    projectId,
    siteId,
    revision: "A",
  });
  const classId = randomUUID();
  await db.insert(characteristicClasses).values({
    id: classId,
    tenantId,
    code: `CLASS-${code}`,
    label: "Demo",
  });
  await db.insert(characteristics).values({
    id: characteristicId,
    tenantId,
    productRevisionId: revisionId,
    classId,
    code: `CHAR-${code}`,
    name: code,
    unit: "mm",
  });
  const fmeaId = randomUUID(),
    functionId = randomUUID(),
    chainId = randomUUID();
  const modeId = randomUUID(),
    causeId = randomUUID();
  await db.insert(fmeas).values({
    id: fmeaId,
    tenantId,
    projectId,
    code: `F-${code}`,
    name: code,
    createdByUserId: ownerId,
  });
  await db.insert(fmeaFunctions).values({
    id: functionId,
    tenantId,
    fmeaId,
    functionText: "Demo",
    sequence: 1,
  });
  await db.insert(fmeaFailureChains).values({
    id: chainId,
    tenantId,
    fmeaId,
    functionId,
    effect: "Demo",
    severity: 1,
  });
  await db.insert(fmeaFailureModes).values({
    id: modeId,
    tenantId,
    fmeaId,
    failureChainId: chainId,
    modeText: "Demo",
    sequence: 1,
  });
  await db.insert(fmeaCauses).values({
    id: causeId,
    tenantId,
    fmeaId,
    failureModeId: modeId,
    causeText: "Demo",
    sequence: 1,
    occurrence: 1,
    detection: 1,
  });
  await db.insert(fmeaActions).values([
    {
      id: randomUUID(),
      tenantId,
      fmeaId,
      causeId,
      actionType: "prevention",
      description: "Open",
      ownerUserId: ownerId,
      createdByUserId: ownerId,
      dueDate: "2026-12-09",
      status: "open",
    },
    {
      id: randomUUID(),
      tenantId,
      fmeaId,
      causeId,
      actionType: "prevention",
      description: "Done",
      ownerUserId: ownerId,
      createdByUserId: ownerId,
      dueDate: "2026-12-09",
      status: "completed",
    },
  ]);
  await db.insert(msaInstruments).values({
    id: instrumentId,
    tenantId,
    siteId,
    code,
    name: code,
    resolution: 0.1,
    unit: "mm",
    createdByUserId: ownerId,
  });
  const ruleId = randomUUID(),
    evaluationId = randomUUID();
  await db.insert(spcRuleSets).values({
    id: ruleId,
    tenantId,
    code,
    version: 1,
    chartKind: "individuals",
    provenance: "DEMO",
    constants: {},
    rules: [],
    createdByUserId: ownerId,
  });
  await db.insert(spcEvaluations).values({
    id: evaluationId,
    tenantId,
    characteristicId,
    instrumentId,
    ruleSetId: ruleId,
    chartKind: "individuals",
    inputs: {},
    result: {},
    ruleValidated: false,
    createdByUserId: ownerId,
  });
  await db.insert(spcAlerts).values({
    id: randomUUID(),
    tenantId,
    evaluationId,
    characteristicId,
    instrumentId,
    ruleSetId: ruleId,
    ruleId: "demo",
    ruleKind: "beyond_limits",
    signalKey: code,
    status: "open",
  });
  await db.insert(spcCapabilityStudies).values([
    {
      id: randomUUID(),
      tenantId,
      characteristicId,
      instrumentId,
      inputs: {},
      result: { capability: { cpk: 1.1, conclusion: "unvalidated" } },
      createdByUserId: ownerId,
      createdAt: new Date("2026-12-08T00:00:00Z"),
    },
    {
      id: randomUUID(),
      tenantId,
      characteristicId,
      instrumentId,
      inputs: {},
      result: { capability: { cpk: 1.2, conclusion: "unvalidated" } },
      createdByUserId: ownerId,
      createdAt: new Date("2026-12-09T00:00:00Z"),
    },
  ]);
  const profileId = randomUUID(),
    levelRuleId = randomUUID();
  await db.insert(ppapClientProfiles).values({
    id: profileId,
    tenantId,
    code,
    name: code,
    version: 1,
    provenance: "DEMO",
    createdByUserId: ownerId,
  });
  await db.insert(ppapLevelRules).values({
    id: levelRuleId,
    tenantId,
    profileId,
    level: 1,
    label: "Demo",
    provenance: "DEMO",
    createdByUserId: ownerId,
  });
  await db.insert(ppapSubmissions).values({
    id: randomUUID(),
    tenantId,
    projectId,
    productRevisionId: revisionId,
    profileId,
    levelRuleId,
    code,
    level: 1,
    status: "draft",
    createdByUserId: ownerId,
  });
  return { projectId, characteristicId };
}

beforeAll(async () => {
  const test = await createTestDatabase();
  db = test.db;
  close = () => test.client.close();
  passwordHash = await hashPassword("Demo1234!");
}, 30_000);
afterAll(async () => close());

describe("increment 17 — read-only scoped dashboard", () => {
  it("counts visible sources once, excludes completed actions and keeps latest unvalidated Cpk", async () => {
    const tenantId = randomUUID(),
      otherTenantId = randomUUID();
    const siteId = randomUUID(),
      otherSiteId = randomUUID(),
      foreignSiteId = randomUUID();
    const adminId = randomUUID(),
      memberId = randomUUID(),
      foreignId = randomUUID();
    await db.insert(tenants).values([
      { id: tenantId, name: "dashboard-a", slug: "dashboard-a" },
      { id: otherTenantId, name: "dashboard-b", slug: "dashboard-b" },
    ]);
    await db.insert(sites).values([
      { id: siteId, tenantId, code: "A", name: "A" },
      { id: otherSiteId, tenantId, code: "B", name: "B" },
      { id: foreignSiteId, tenantId: otherTenantId, code: "C", name: "C" },
    ]);
    await db.insert(users).values([
      { id: adminId, email: "dash-admin@example.test", displayName: "Admin", passwordHash },
      { id: memberId, email: "dash-member@example.test", displayName: "Member", passwordHash },
      { id: foreignId, email: "dash-foreign@example.test", displayName: "Foreign", passwordHash },
    ]);
    const membershipId = randomUUID();
    await db.insert(memberships).values([
      { id: randomUUID(), tenantId, userId: adminId, role: "admin_client" },
      { id: membershipId, tenantId, userId: memberId, siteId, role: "consultant" },
      { id: randomUUID(), tenantId: otherTenantId, userId: foreignId, role: "admin_client" },
    ]);
    const first = await addProject(tenantId, siteId, adminId, "A");
    const second = await addProject(tenantId, otherSiteId, adminId, "B");
    await addProject(otherTenantId, foreignSiteId, foreignId, "C");
    await db.insert(projectTeamMembers).values({
      id: randomUUID(),
      tenantId,
      projectId: first.projectId,
      membershipId,
    });
    const scoped: Actor = { tenantId, siteId, userId: memberId, role: "consultant" };
    const dashboard = await getOperationalDashboard(db, scoped, at);
    expect(dashboard.projects.map((row) => row.code)).toEqual(["A"]);
    expect(dashboard.apqp?.deliverablesComplete).toBe(1);
    expect(dashboard.fmea).toEqual({ open: 1, overdue: 1 });
    expect(dashboard.spc?.openAlerts).toBe(1);
    expect(dashboard.spc?.capability.map((row) => [row.code, row.cpk])).toEqual([["CHAR-A", 1.2]]);
    expect(dashboard.ppap).toEqual({ total: 1, signed: 0, draft: 1 });
    const admin: Actor = { tenantId, siteId: null, userId: adminId, role: "admin_client" };
    const all = await getOperationalDashboard(db, admin, at);
    expect(all.projects.map((row) => row.code)).toEqual(["A", "B"]);
    expect(all.fmea?.open).toBe(2);
    expect(all.ppap).toEqual({ total: 2, signed: 0, draft: 2 });
    expect(all.spc).toBeNull(); // admin_client has no quality:read permission
    const withoutTeam: Actor = {
      tenantId,
      siteId: otherSiteId,
      userId: memberId,
      role: "consultant",
    };
    const denied = await getOperationalDashboard(db, withoutTeam, at);
    expect(denied.projects).toEqual([]);
    expect(denied.fmea?.open).toBe(0);
    expect(denied.spc?.capability).toEqual([]);
    expect(denied.ppap?.total).toBe(0);
    const foreign: Actor = {
      tenantId: otherTenantId,
      siteId: null,
      userId: foreignId,
      role: "admin_client",
    };
    expect(
      (await getOperationalDashboard(db, foreign, at)).projects.map((row) => row.code),
    ).toEqual(["C"]);
    expect(second.projectId).not.toBe(first.projectId);
  }, 30_000);
});
