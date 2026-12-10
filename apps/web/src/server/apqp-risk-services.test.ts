import { randomUUID } from "node:crypto";
import { hashPassword } from "@qualichain/auth";
import { ensureApqpDemoTemplate } from "@qualichain/db/apqp-template";
import type { Database } from "@qualichain/db/client";
import { auditEvents, memberships, sites, tenants, users } from "@qualichain/db/schema";
import { createTestDatabase } from "@qualichain/db/test-utils";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createProjectRisk,
  createRiskRatingProfile,
  getProgramMetrics,
  listProjectRisks,
  listRiskRatingProfiles,
  updateProjectRisk,
} from "./apqp-risk-services";
import { createProjectFromTemplate, listApqpTemplates } from "./apqp-services";
import { ensureReferenceCatalog } from "./reference-services";
import type { Actor } from "./services";

let db: Database;
let close: () => Promise<void>;
let passwordHash: string;

type Fixture = {
  tenantId: string;
  siteId: string;
  adminId: string;
  managerId: string;
  managerMembershipId: string;
  qualityId: string;
  qualityMembershipId: string;
  operatorId: string;
  outsiderId: string;
  outsiderMembershipId: string;
  projectId: string;
};

function actor(
  fixture: Fixture,
  userId: string,
  role: Actor["role"],
  siteId: string | null = null,
): Actor {
  return { userId, tenantId: fixture.tenantId, role, siteId };
}

async function createFixture(slug: string): Promise<Fixture> {
  const tenantId = randomUUID();
  const siteId = randomUUID();
  const adminId = randomUUID();
  const managerId = randomUUID();
  const qualityId = randomUUID();
  const operatorId = randomUUID();
  const outsiderId = randomUUID();
  const managerMembershipId = randomUUID();
  const qualityMembershipId = randomUUID();
  const outsiderMembershipId = randomUUID();

  await db.insert(tenants).values({ id: tenantId, name: slug, slug });
  await db.insert(sites).values({ id: siteId, tenantId, code: "RSK", name: `${slug} site` });
  await db.insert(users).values([
    { id: adminId, email: `${slug}.admin@example.test`, displayName: "Admin", passwordHash },
    { id: managerId, email: `${slug}.pm@example.test`, displayName: "Manager", passwordHash },
    {
      id: qualityId,
      email: `${slug}.quality@example.test`,
      displayName: "Quality",
      passwordHash,
    },
    {
      id: operatorId,
      email: `${slug}.operator@example.test`,
      displayName: "Operator",
      passwordHash,
    },
    {
      id: outsiderId,
      email: `${slug}.outsider@example.test`,
      displayName: "Outsider",
      passwordHash,
    },
  ]);
  await db.insert(memberships).values([
    { id: randomUUID(), userId: adminId, tenantId, siteId: null, role: "admin_client" },
    { id: managerMembershipId, userId: managerId, tenantId, siteId, role: "project_manager" },
    { id: qualityMembershipId, userId: qualityId, tenantId, siteId, role: "quality_engineer" },
    { id: randomUUID(), userId: operatorId, tenantId, siteId, role: "operator" },
    { id: outsiderMembershipId, userId: outsiderId, tenantId, siteId, role: "methods" },
  ]);
  await ensureReferenceCatalog(db, tenantId);
  await ensureApqpDemoTemplate(db, tenantId);

  const manager: Actor = { userId: managerId, tenantId, role: "project_manager", siteId };
  const template = (await listApqpTemplates(db, manager))[0];
  if (!template) {
    throw new Error("missing template");
  }
  const project = await createProjectFromTemplate(db, manager, {
    code: "RISK-001",
    name: "Risk project",
    siteId,
    templateId: template.id,
    teamMembershipIds: [qualityMembershipId],
  });
  return {
    tenantId,
    siteId,
    adminId,
    managerId,
    managerMembershipId,
    qualityId,
    qualityMembershipId,
    operatorId,
    outsiderId,
    outsiderMembershipId,
    projectId: project.id,
  };
}

beforeAll(async () => {
  const testDb = await createTestDatabase();
  db = testDb.db;
  close = () => testDb.client.close();
  passwordHash = await hashPassword("Demo1234!");
});

afterAll(async () => {
  await close();
});

describe("APQP risk register and program metrics", () => {
  it("creates risks with the demo profile, validates owner/score and audits revisions", async () => {
    const fixture = await createFixture("risk-a");
    const manager = actor(fixture, fixture.managerId, "project_manager", fixture.siteId);
    const quality = actor(fixture, fixture.qualityId, "quality_engineer", fixture.siteId);
    const outsider = actor(fixture, fixture.outsiderId, "methods", fixture.siteId);

    const profiles = await listRiskRatingProfiles(db, quality);
    const demoProfile = profiles.find((profile) => profile.isDemo);
    expect(demoProfile?.scaleMax).toBe(5);
    expect(demoProfile?.bands).toHaveLength(0);

    const risk = await createProjectRisk(db, manager, {
      projectId: fixture.projectId,
      profileId: demoProfile?.id ?? "",
      code: "R-001",
      title: "Risque de démonstration",
      description: "Risque fictif.",
      category: "Planning",
      probability: 4,
      severity: 5,
      ownerUserId: fixture.qualityId,
      dueDate: "2027-03-01",
      mitigationPlan: "Plan fictif.",
    });
    await expect(
      createProjectRisk(db, manager, {
        projectId: fixture.projectId,
        profileId: demoProfile?.id ?? "",
        code: "R-001",
        title: "Doublon",
        description: null,
        category: null,
        probability: 1,
        severity: 1,
        ownerUserId: fixture.qualityId,
        dueDate: "2027-03-01",
        mitigationPlan: null,
      }),
    ).rejects.toThrow("risk_duplicate");
    await expect(
      createProjectRisk(db, manager, {
        projectId: fixture.projectId,
        profileId: demoProfile?.id ?? "",
        code: "R-002",
        title: "Score invalide",
        description: null,
        category: null,
        probability: 6,
        severity: 1,
        ownerUserId: fixture.qualityId,
        dueDate: "2027-03-01",
        mitigationPlan: null,
      }),
    ).rejects.toThrow("invalid_risk_score");
    await expect(
      createProjectRisk(db, manager, {
        projectId: fixture.projectId,
        profileId: demoProfile?.id ?? "",
        code: "R-003",
        title: "Responsable externe",
        description: null,
        category: null,
        probability: 1,
        severity: 1,
        ownerUserId: fixture.outsiderId,
        dueDate: "2027-03-01",
        mitigationPlan: null,
      }),
    ).rejects.toThrow("invalid_risk_owner");
    await expect(
      createProjectRisk(db, outsider, {
        projectId: fixture.projectId,
        profileId: demoProfile?.id ?? "",
        code: "R-004",
        title: "Non autorisé",
        description: null,
        category: null,
        probability: 1,
        severity: 1,
        ownerUserId: fixture.outsiderId,
        dueDate: "2027-03-01",
        mitigationPlan: null,
      }),
    ).rejects.toThrow();

    const risks = await listProjectRisks(db, quality, fixture.projectId);
    expect(risks).toHaveLength(1);
    expect(risks[0]).toMatchObject({
      id: risk.id,
      score: 20,
      bandLabel: null,
      ownerName: "Quality",
      status: "open",
    });

    await updateProjectRisk(db, manager, {
      projectId: fixture.projectId,
      riskId: risk.id,
      title: "Risque de démonstration",
      description: "Risque fictif.",
      category: "Planning",
      probability: 2,
      severity: 3,
      status: "mitigating",
      ownerUserId: fixture.qualityId,
      dueDate: "2027-03-01",
      mitigationPlan: "Plan mis à jour.",
      comment: "Revue de démonstration.",
    });
    const updated = await listProjectRisks(db, manager, fixture.projectId);
    expect(updated[0]).toMatchObject({ score: 6, status: "mitigating" });

    const audit = await db
      .select({ action: auditEvents.action })
      .from(auditEvents)
      .where(and(eq(auditEvents.tenantId, fixture.tenantId), eq(auditEvents.entityId, risk.id)));
    expect(audit.map((row) => row.action)).toEqual(["apqp.risk.created", "apqp.risk.updated"]);
  });

  it("keeps custom risk bands tenant-configured and isolates other tenants", async () => {
    const fixture = await createFixture("risk-b");
    const admin = actor(fixture, fixture.adminId, "admin_client", null);
    const manager = actor(fixture, fixture.managerId, "project_manager", fixture.siteId);
    const custom = await createRiskRatingProfile(db, admin, {
      code: "CUSTOM-3",
      name: "Cotation client 1–3",
      version: 1,
      scaleMin: 1,
      scaleMax: 3,
      bands: [
        { sequence: 1, minScore: 0, maxScore: 4, label: "Faible (configuré)" },
        { sequence: 2, minScore: 5, maxScore: 9, label: "Élevé (configuré)" },
      ],
    });
    await expect(
      createRiskRatingProfile(db, manager, {
        code: "CUSTOM-3",
        name: "Cotation refusée",
        version: 1,
        scaleMin: 1,
        scaleMax: 3,
        bands: [],
      }),
    ).rejects.toThrow("forbidden");
    await expect(
      createRiskRatingProfile(db, admin, {
        code: "CUSTOM-OVERLAP",
        name: "Chevauchement",
        version: 1,
        scaleMin: 1,
        scaleMax: 3,
        bands: [
          { sequence: 1, minScore: 0, maxScore: 5, label: "A" },
          { sequence: 2, minScore: 5, maxScore: 9, label: "B" },
        ],
      }),
    ).rejects.toThrow("risk_bands_overlap");

    await createProjectRisk(db, manager, {
      projectId: fixture.projectId,
      profileId: custom.id,
      code: "R-010",
      title: "Risque coté",
      description: null,
      category: null,
      probability: 2,
      severity: 2,
      ownerUserId: fixture.qualityId,
      dueDate: "2027-04-01",
      mitigationPlan: null,
    });
    const risks = await listProjectRisks(db, manager, fixture.projectId);
    expect(risks[0]?.bandLabel).toBe("Faible (configuré)");

    const other = await createFixture("risk-c");
    const otherManager = actor(other, other.managerId, "project_manager", other.siteId);
    await expect(listProjectRisks(db, otherManager, fixture.projectId)).rejects.toThrow(
      "invalid_project",
    );
  });

  it("computes program metrics from accessible projects only", async () => {
    const fixture = await createFixture("risk-d");
    const manager = actor(fixture, fixture.managerId, "project_manager", fixture.siteId);
    const profile = (await listRiskRatingProfiles(db, manager)).find((row) => row.isDemo);
    await createProjectRisk(db, manager, {
      projectId: fixture.projectId,
      profileId: profile?.id ?? "",
      code: "R-020",
      title: "Risque en retard",
      description: null,
      category: null,
      probability: 3,
      severity: 2,
      ownerUserId: fixture.qualityId,
      dueDate: "2027-01-01",
      mitigationPlan: null,
    });
    await createProjectRisk(db, manager, {
      projectId: fixture.projectId,
      profileId: profile?.id ?? "",
      code: "R-021",
      title: "Risque clos",
      description: null,
      category: null,
      probability: 5,
      severity: 5,
      ownerUserId: fixture.qualityId,
      dueDate: "2027-06-01",
      mitigationPlan: null,
    });
    const metrics = await getProgramMetrics(db, manager, { asOf: "2027-02-01" });
    expect(metrics.projectsTotal).toBe(1);
    expect(metrics.phasesTotal).toBe(5);
    expect(metrics.deliverablesTotal).toBe(5);
    expect(metrics.risksTotal).toBe(2);
    expect(metrics.risksOpen).toBe(2);
    expect(metrics.risksOverdue).toBe(1);
    expect(metrics.averageOpenRiskScore).toBe(15.5);

    const operator = actor(fixture, fixture.operatorId, "operator", fixture.siteId);
    await expect(getProgramMetrics(db, operator)).rejects.toThrow("forbidden");
  });
});
