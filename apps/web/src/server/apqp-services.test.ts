import { randomUUID } from "node:crypto";
import { hashPassword } from "@qualichain/auth";
import { ensureApqpDemoTemplate } from "@qualichain/db/apqp-template";
import type { Database } from "@qualichain/db/client";
import {
  auditEvents,
  memberships,
  projectGateReviews,
  sites,
  tenants,
  users,
} from "@qualichain/db/schema";
import { createTestDatabase } from "@qualichain/db/test-utils";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  activateApqpProjectDraft,
  changeProjectDeliverableDependency,
  createProjectFromTemplate,
  getApqpProject,
  getApqpProjectDraft,
  listApqpProjects,
  listApqpTemplates,
  listProjectDeliverableDependencies,
  recordProjectGateReview,
  saveApqpProjectDraft,
  setProjectPhaseStatus,
  updateProjectDeliverable,
  updateProjectPhaseSchedule,
} from "./apqp-services";
import { readApqpTemplate, saveApqpTemplate } from "./apqp-template-services";
import {
  createCharacteristic,
  createProduct,
  createProductRevision,
  ensureReferenceCatalog,
  listCharacteristicClasses,
} from "./reference-services";
import type { Actor } from "./services";

let db: Database;
let close: () => Promise<void>;
let passwordHash: string;

type Fixture = {
  tenantId: string;
  siteId: string;
  managerId: string;
  managerMembershipId: string;
  qualityId: string;
  qualityMembershipId: string;
  methodsId: string;
  methodsMembershipId: string;
  operatorId: string;
  operatorMembershipId: string;
  outsiderMethodsId: string;
};

function actor(
  fixture: Fixture,
  userId: string,
  role: Actor["role"],
  siteId: string | null = null,
): Actor {
  return { userId, tenantId: fixture.tenantId, role, siteId };
}

async function createFixture(slug: string, siteCode = "APQ") {
  const tenantId = randomUUID();
  const siteId = randomUUID();
  const managerId = randomUUID();
  const qualityId = randomUUID();
  const methodsId = randomUUID();
  const operatorId = randomUUID();
  const outsiderMethodsId = randomUUID();
  const managerMembershipId = randomUUID();
  const qualityMembershipId = randomUUID();
  const methodsMembershipId = randomUUID();
  const operatorMembershipId = randomUUID();

  await db.insert(tenants).values({ id: tenantId, name: slug, slug });
  await db.insert(sites).values({ id: siteId, tenantId, code: siteCode, name: `${slug} site` });
  await db.insert(users).values([
    {
      id: managerId,
      email: `${slug}.pm@example.test`,
      displayName: "Project Manager",
      passwordHash,
    },
    {
      id: qualityId,
      email: `${slug}.quality@example.test`,
      displayName: "Quality Engineer",
      passwordHash,
    },
    { id: methodsId, email: `${slug}.methods@example.test`, displayName: "Methods", passwordHash },
    {
      id: operatorId,
      email: `${slug}.operator@example.test`,
      displayName: "Operator",
      passwordHash,
    },
    {
      id: outsiderMethodsId,
      email: `${slug}.outsider-methods@example.test`,
      displayName: "Unassigned Methods",
      passwordHash,
    },
  ]);
  await db.insert(memberships).values([
    { id: managerMembershipId, userId: managerId, tenantId, siteId, role: "project_manager" },
    { id: qualityMembershipId, userId: qualityId, tenantId, siteId, role: "quality_engineer" },
    { id: methodsMembershipId, userId: methodsId, tenantId, siteId, role: "methods" },
    { id: operatorMembershipId, userId: operatorId, tenantId, siteId, role: "operator" },
    { id: randomUUID(), userId: outsiderMethodsId, tenantId, siteId, role: "methods" },
  ]);
  await ensureReferenceCatalog(db, tenantId);
  await ensureApqpDemoTemplate(db, tenantId);

  return {
    tenantId,
    siteId,
    managerId,
    managerMembershipId,
    qualityId,
    qualityMembershipId,
    methodsId,
    methodsMembershipId,
    operatorId,
    operatorMembershipId,
    outsiderMethodsId,
  } satisfies Fixture;
}

async function createDemoProject(fixture: Fixture, code = "APQP-001") {
  const manager = actor(fixture, fixture.managerId, "project_manager", fixture.siteId);
  const template = (await listApqpTemplates(db, manager))[0];
  if (!template) {
    throw new Error("APQP demo template missing");
  }
  const created = await createProjectFromTemplate(db, manager, {
    code,
    name: `Projet ${code}`,
    siteId: fixture.siteId,
    templateId: template.id,
    teamMembershipIds: [fixture.qualityMembershipId, fixture.methodsMembershipId],
  });
  const detail = await getApqpProject(db, manager, created.id);
  if (!detail) {
    throw new Error("Created APQP project was not readable by its manager");
  }
  return detail;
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

describe("APQP project lifecycle", () => {
  it("versions tenant-defined phases and checklists while preserving projects created from older templates", async () => {
    const fixture = await createFixture("apqp-template-org");
    const other = await createFixture("apqp-template-other");
    const admin = actor(fixture, fixture.qualityId, "admin_client");
    const manager = actor(fixture, fixture.managerId, "project_manager", fixture.siteId);
    const stranger = actor(other, other.qualityId, "admin_client");
    const phases = Array.from({ length: 5 }, (_, index) => ({
      name: `Étape client ${index + 1}`,
      deliverables: [{ code: `LIV-${index + 1}`, title: `Point de contrôle ${index + 1}` }],
    }));
    const specification = { code: "CUSTOM", name: "Modèle client fictif", version: 1, phases };
    await expect(saveApqpTemplate(db, manager, specification)).rejects.toMatchObject({
      status: 403,
    });
    const version = await saveApqpTemplate(db, admin, specification);
    await expect(readApqpTemplate(db, stranger, version.id)).rejects.toMatchObject({ status: 404 });
    const project = await createProjectFromTemplate(db, manager, {
      code: "APQP-CUSTOM",
      name: "Projet personnalisé",
      siteId: fixture.siteId,
      templateId: version.id,
      teamMembershipIds: [],
    });
    const v2phases = phases.map((phase) => ({ ...phase, name: `${phase.name} v2` }));
    const attempts = await Promise.allSettled([
      saveApqpTemplate(db, admin, { ...specification, version: 2, phases: v2phases }),
      saveApqpTemplate(db, admin, { ...specification, version: 2, phases: v2phases }),
    ]);
    expect(attempts.filter((attempt) => attempt.status === "fulfilled")).toHaveLength(1);
    expect(attempts.find((attempt) => attempt.status === "rejected")).toMatchObject({
      reason: { code: "apqp_template_version_conflict" },
    });
    const detail = await getApqpProject(db, manager, project.id);
    const phase = detail?.phases[0];
    const item = phase?.deliverables[0];
    if (!phase || !item) throw new Error("Missing customized project plan");
    expect(phase.name).toBe("Étape client 1");
    await updateProjectDeliverable(db, manager, {
      projectId: project.id,
      phaseId: phase.id,
      deliverableId: item.id,
      status: "complete",
      assigneeMembershipId: null,
      dueDate: null,
      comment: "Preuve de recette examinée.",
    });
    await setProjectPhaseStatus(db, manager, {
      projectId: project.id,
      phaseId: phase.id,
      status: "complete",
      comment: "Fin de phase.",
    });
    await recordProjectGateReview(db, manager, {
      projectId: project.id,
      phaseId: phase.id,
      decision: "go",
      comment: "Point client couvert.",
      confirmed: true,
    });
    expect(
      (await getApqpProject(db, manager, project.id))?.gateReviews[0]?.checklistSnapshot,
    ).toMatchObject([{ code: "LIV-1", title: "Point de contrôle 1", status: "complete" }]);
  });

  it("keeps incomplete drafts private and activates a complete revision exactly once", async () => {
    const fixture = await createFixture("apqp-draft");
    const other = await createFixture("foreign-apqp-draft");
    const manager = actor(fixture, fixture.managerId, "project_manager", fixture.siteId);
    const foreign = actor(other, other.managerId, "project_manager", other.siteId);
    const draft = await saveApqpProjectDraft(db, manager, { name: "Caractériser le périmètre" });
    expect(draft).toMatchObject({
      siteId: fixture.siteId,
      templateId: null,
      code: null,
      revision: 1,
    });
    expect(await listApqpProjects(db, manager)).toEqual([]);
    expect(await getApqpProjectDraft(db, foreign, draft.id)).toBeNull();
    await expect(
      activateApqpProjectDraft(db, foreign, { id: draft.id, expectedRevision: 1 }),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      activateApqpProjectDraft(db, manager, { id: draft.id, expectedRevision: 1 }),
    ).rejects.toMatchObject({ code: "apqp_draft_incomplete" });
    const [template] = await listApqpTemplates(db, manager);
    const complete = {
      id: draft.id,
      expectedRevision: 1,
      name: draft.name,
      code: "DRAFT-01",
      templateId: template?.id,
    };
    await expect(
      saveApqpProjectDraft(db, manager, { ...complete, siteId: other.siteId }),
    ).rejects.toMatchObject({ code: "invalid_site" });
    const saved = await saveApqpProjectDraft(db, manager, complete);
    await expect(saveApqpProjectDraft(db, manager, complete)).rejects.toMatchObject({
      code: "apqp_draft_conflict",
    });
    await expect(
      activateApqpProjectDraft(db, manager, { id: draft.id, expectedRevision: 1 }),
    ).rejects.toMatchObject({ code: "apqp_draft_conflict" });
    const projectId = await activateApqpProjectDraft(db, manager, {
      id: draft.id,
      expectedRevision: saved.revision,
    });
    expect(
      await activateApqpProjectDraft(db, manager, {
        id: draft.id,
        expectedRevision: saved.revision,
      }),
    ).toBe(projectId);
    expect((await getApqpProject(db, manager, projectId))?.phases).toHaveLength(5);
    expect(await listApqpProjects(db, manager)).toHaveLength(1);
    await expect(
      saveApqpProjectDraft(db, manager, { ...complete, expectedRevision: saved.revision }),
    ).rejects.toMatchObject({ code: "apqp_draft_conflict" });
  });
  it("creates a five-phase project from a tenant demo template with a scoped team and deliverables", async () => {
    const fixture = await createFixture("apqp-create");
    const manager = actor(fixture, fixture.managerId, "project_manager", fixture.siteId);
    const project = await createDemoProject(fixture);
    const firstPhase = project.phases[0];
    if (!firstPhase) {
      throw new Error("First APQP phase missing");
    }
    await updateProjectPhaseSchedule(db, manager, {
      projectId: project.id,
      phaseId: firstPhase.id,
      plannedStartDate: "2027-01-01",
      dueDate: "2027-02-01",
      comment: "Planning dates for the demo Gantt.",
    });

    const detail = await getApqpProject(db, manager, project.id);
    expect(detail).toMatchObject({
      code: "APQP-001",
      templateCode: "DEMO-GENERIC-5",
      isNonNormative: true,
      teamMembers: expect.arrayContaining([
        expect.objectContaining({ role: "project_manager" }),
        expect.objectContaining({ role: "quality_engineer" }),
        expect.objectContaining({ role: "methods" }),
      ]),
    });
    expect(detail?.phases).toHaveLength(5);
    expect(detail?.phases.map((phase) => phase.sequence)).toEqual([1, 2, 3, 4, 5]);
    expect(detail?.phases[0]?.status).toBe("in_progress");
    expect(detail?.phases[0]).toMatchObject({
      plannedStartDate: "2027-01-01",
      dueDate: "2027-02-01",
    });
    expect(detail?.phases.reduce((count, phase) => count + phase.deliverables.length, 0)).toBe(5);
    expect((await listApqpProjects(db, manager)).map((item) => item.id)).toContain(project.id);
  });

  it("enforces project and site membership on reads and mutations", async () => {
    const fixture = await createFixture("apqp-scope-a", "SITEA");
    const siteB = randomUUID();
    await db.insert(sites).values({
      id: siteB,
      tenantId: fixture.tenantId,
      code: "SITEB",
      name: "Autre site",
    });
    const project = await createDemoProject(fixture);
    const outsider = actor(fixture, fixture.outsiderMethodsId, "methods", fixture.siteId);
    const otherSite = actor(fixture, fixture.managerId, "project_manager", siteB);

    await expect(getApqpProject(db, outsider, project.id)).rejects.toMatchObject({
      code: "project_access_denied",
      status: 403,
    });
    await expect(getApqpProject(db, otherSite, project.id)).resolves.toBeNull();
    expect((await listApqpProjects(db, outsider)).map((item) => item.id)).not.toContain(project.id);
  });

  it("keeps deliverable dependencies in the project and prevents multi-edge and concurrent cycles", async () => {
    const fixture = await createFixture("apqp-dependencies");
    const other = await createFixture("apqp-dependency-foreign");
    const manager = actor(fixture, fixture.managerId, "project_manager", fixture.siteId);
    const outsider = actor(fixture, fixture.outsiderMethodsId, "methods", fixture.siteId);
    const foreign = actor(other, other.managerId, "project_manager", other.siteId);
    const project = await createDemoProject(fixture);
    const foreignProject = await createDemoProject(other);
    const [a, b, c, d, e] =
      (await getApqpProject(db, manager, project.id))?.phases.flatMap(
        (phase) => phase.deliverables,
      ) ?? [];
    const [foreignItem] =
      (await getApqpProject(db, foreign, foreignProject.id))?.phases.flatMap(
        (phase) => phase.deliverables,
      ) ?? [];
    if (!a || !b || !c || !d || !e || !foreignItem) throw new Error("Missing deliverable fixtures");
    const change = (
      predecessorId: string,
      successorId: string,
      operation = "add",
      actorForChange = manager,
    ) =>
      changeProjectDeliverableDependency(db, actorForChange, {
        projectId: project.id,
        predecessorId,
        successorId,
        operation,
      });
    await change(a.id, b.id);
    await change(b.id, c.id);
    await expect(change(c.id, a.id)).rejects.toMatchObject({ code: "apqp_dependency_cycle" });
    await expect(change(a.id, foreignItem.id)).rejects.toMatchObject({ status: 404 });
    await expect(change(a.id, c.id, "add", outsider)).rejects.toMatchObject({ status: 403 });
    const concurrent = await Promise.allSettled([change(d.id, e.id), change(e.id, d.id)]);
    expect(concurrent.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const rejected = concurrent.find((result) => result.status === "rejected");
    expect(rejected?.reason).toMatchObject({ code: "apqp_dependency_cycle" });
    await change(a.id, b.id);
    expect(await listProjectDeliverableDependencies(db, manager, project.id)).toHaveLength(3);
    await change(a.id, b.id, "remove");
    await change(c.id, a.id);
    expect(await listProjectDeliverableDependencies(db, manager, project.id)).toHaveLength(3);
  });

  it("snapshots gate checklist, audits the decision, and blocks the next phase after stop", async () => {
    const fixture = await createFixture("apqp-gates");
    const manager = actor(fixture, fixture.managerId, "project_manager", fixture.siteId);
    const project = await createDemoProject(fixture);
    const phase1 = project.phases[0];
    const phase2 = project.phases[1];
    const deliverable = phase1?.deliverables[0];
    if (!phase1 || !phase2 || !deliverable) {
      throw new Error("Five-phase template did not provide the first gate checklist");
    }

    await updateProjectDeliverable(db, manager, {
      projectId: project.id,
      phaseId: phase1.id,
      deliverableId: deliverable.id,
      status: "complete",
      assigneeMembershipId: fixture.methodsMembershipId,
      dueDate: "2027-02-01",
      comment: "Livrable démo terminé.",
    });
    await setProjectPhaseStatus(db, manager, {
      projectId: project.id,
      phaseId: phase1.id,
      status: "complete",
      comment: "Fin de la phase de démonstration.",
    });
    await recordProjectGateReview(db, manager, {
      projectId: project.id,
      phaseId: phase1.id,
      decision: "stop",
      comment: "Décision démo : corriger avant de poursuivre.",
      confirmed: true,
    });

    await expect(
      setProjectPhaseStatus(db, manager, {
        projectId: project.id,
        phaseId: phase2.id,
        status: "in_progress",
        comment: "Tentative de progression.",
      }),
    ).rejects.toMatchObject({ code: "project_gate_stopped", status: 409 });

    await recordProjectGateReview(db, manager, {
      projectId: project.id,
      phaseId: phase1.id,
      decision: "go_with_conditions",
      comment: "Reprise de la revue après actions.",
      confirmed: true,
    });
    await setProjectPhaseStatus(db, manager, {
      projectId: project.id,
      phaseId: phase2.id,
      status: "in_progress",
      comment: "Phase suivante autorisée après décision conditionnelle.",
    });

    const detail = await getApqpProject(db, manager, project.id);
    expect(detail?.gateReviews[0]).toMatchObject({
      decision: "stop",
      actorUserId: fixture.managerId,
      signatureIntent: "project_manager_gate_decision",
      checklistSnapshot: [
        expect.objectContaining({ deliverableId: deliverable.id, status: "complete" }),
      ],
    });
    expect(detail?.gateReviews[1]?.decision).toBe("go_with_conditions");
    const audit = await db
      .select({ action: auditEvents.action, entityId: auditEvents.entityId })
      .from(auditEvents)
      .where(
        and(
          eq(auditEvents.action, "apqp.gate_review.recorded"),
          eq(auditEvents.tenantId, fixture.tenantId),
        ),
      );
    expect(audit).toHaveLength(2);
    expect(audit.map((item) => item.entityId)).toEqual(
      detail?.gateReviews.map((review) => review.id),
    );
    const latestReviewId = detail?.gateReviews[1]?.id;
    if (!latestReviewId) {
      throw new Error("Gate review history missing");
    }
    await expect(
      db
        .update(projectGateReviews)
        .set({ comment: "Altération" })
        .where(eq(projectGateReviews.id, latestReviewId)),
    ).rejects.toThrow();
  });

  it("exposes the same stable characteristic ID without copying it into APQP", async () => {
    const fixture = await createFixture("apqp-characteristic");
    const manager = actor(fixture, fixture.managerId, "project_manager", fixture.siteId);
    const project = await createDemoProject(fixture);
    const template = (await listApqpTemplates(db, manager))[0];
    if (!template) {
      throw new Error("APQP demo template missing");
    }
    const product = await createProduct(db, manager, { code: "APQP-CHAR", name: "Produit lié" });
    const revision = await createProductRevision(db, manager, {
      productId: product.id,
      revision: "A",
      siteId: fixture.siteId,
      projectId: project.id,
    });
    const characteristicClass = (await listCharacteristicClasses(db, manager)).find(
      (item) => item.code === "CC",
    );
    if (!characteristicClass) {
      throw new Error("CC demo class missing");
    }
    const characteristic = await createCharacteristic(db, manager, {
      productRevisionId: revision.id,
      classId: characteristicClass.id,
      code: "APQP-CC-1",
      name: "Dimension démo",
      unit: "mm",
    });

    const detail = await getApqpProject(db, manager, project.id);
    expect(detail?.characteristics).toEqual([
      expect.objectContaining({ id: characteristic.id, code: "APQP-CC-1" }),
    ]);
  });
});
