import { randomUUID } from "node:crypto";
import {
  industrialTaskEvents,
  memberships,
  projectDeliverables,
  projectGateReviews,
  projectPhases,
  projects,
  projectTeamMembers,
  sites,
  tenants,
  users,
} from "@qualichain/db/schema";
import { createTestDatabase } from "@qualichain/db/test-utils";
import { eq } from "drizzle-orm";
import { expect, it } from "vitest";
import {
  decideIndustrialTask,
  getIndustrialProjectWork,
  listIndustrialWork,
  listLinkedPlanningTasks,
  saveIndustrialTask,
} from "./industrial-work";
import type { Actor } from "./services";

it("restricts task assignment, prevents self-approval and records a staged review with immutable events", async () => {
  const { db, client } = await createTestDatabase();
  try {
    const tenantId = randomUUID(),
      otherTenant = randomUUID(),
      siteId = randomUUID(),
      otherSite = randomUUID(),
      projectId = randomUUID(),
      otherProject = randomUUID();
    await db.insert(tenants).values([
      { id: tenantId, slug: "mega-work", name: "MEGA INDUSTRIES" },
      { id: otherTenant, slug: "alt-work", name: "ALT INDUSTRIES" },
    ]);
    await db.insert(sites).values([
      { id: siteId, tenantId, code: "AA", name: "Site A" },
      { id: otherSite, tenantId, code: "BB", name: "Site B" },
    ]);
    await db.insert(projects).values([
      { id: projectId, tenantId, siteId, code: "WORK", name: "Projet principal" },
      { id: otherProject, tenantId, siteId: otherSite, code: "OTHER", name: "Autre projet" },
    ]);
    async function teamUser(role: Actor["role"], index: number, target?: string): Promise<Actor> {
      const userId = randomUUID(),
        membershipId = randomUUID();
      await db.insert(users).values({
        id: userId,
        email: `work-${index}@example.test`,
        displayName: `Membre ${index}`,
        passwordHash: "fixture-only",
      });
      await db.insert(memberships).values({ id: membershipId, tenantId, userId, siteId, role });
      if (target)
        await db
          .insert(projectTeamMembers)
          .values({ id: randomUUID(), tenantId, projectId: target, membershipId });
      return { userId, tenantId, siteId, role };
    }
    const manager = await teamUser("project_manager", 1, projectId),
      preparer = await teamUser("methods", 2, projectId),
      verifier = await teamUser("quality_engineer", 3, projectId),
      approver = await teamUser("quality_engineer", 4, projectId),
      outsider = await teamUser("methods", 5);
    const phase = randomUUID(),
      foreignPhase = randomUUID();
    const deliverableId = randomUUID(),
      foreignDeliverableId = randomUUID();
    await db.insert(projectPhases).values([
      { id: phase, tenantId, projectId, sequence: 1, name: "Phase de recette" },
      { id: foreignPhase, tenantId, projectId: otherProject, sequence: 1, name: "Autre phase" },
    ]);
    await db.insert(projectDeliverables).values([
      {
        id: deliverableId,
        tenantId,
        projectId,
        phaseId: phase,
        code: "WORK-01",
        title: "Étude de tolérance",
      },
      {
        id: foreignDeliverableId,
        tenantId,
        projectId: otherProject,
        phaseId: foreignPhase,
        code: "WORK-01",
        title: "Étude externe",
      },
    ]);
    const input = {
      projectId,
      title: "Comparer les tolérances",
      assigneeId: preparer.userId,
      verifierId: verifier.userId,
      approverId: approver.userId,
      priority: "high",
      deliverableId,
      dueOn: "2027-02-01",
    };
    await expect(saveIndustrialTask(db, preparer, input)).rejects.toMatchObject({
      code: "forbidden",
    });
    await expect(
      saveIndustrialTask(db, manager, { ...input, assigneeId: outsider.userId }),
    ).rejects.toMatchObject({ code: "industrial_task_member" });
    await expect(
      saveIndustrialTask(db, manager, { ...input, approverId: preparer.userId }),
    ).rejects.toThrow();
    await expect(
      saveIndustrialTask(db, manager, { ...input, projectId: otherProject }),
    ).rejects.toMatchObject({ code: "invalid_project" });
    await expect(
      saveIndustrialTask(db, manager, { ...input, deliverableId: foreignDeliverableId }),
    ).rejects.toMatchObject({ code: "industrial_task_deliverable", status: 404 });
    const task = await saveIndustrialTask(db, manager, input);
    expect(await listLinkedPlanningTasks(db, manager, projectId)).toMatchObject([
      { id: task.id, deliverableId, dueOn: "2027-02-01", status: "draft" },
    ]);
    expect(await listLinkedPlanningTasks(db, preparer, projectId)).toHaveLength(1);
    await expect(listLinkedPlanningTasks(db, outsider, projectId)).rejects.toThrow();
    const base = { id: task.id, expectedRevision: 1, reason: "Contrôle sur la gamme" };
    expect((await listIndustrialWork(db, preparer)).tasks).toHaveLength(1);
    expect((await listIndustrialWork(db, outsider)).tasks).toEqual([]);
    await expect(
      decideIndustrialTask(
        db,
        { ...approver, tenantId: otherTenant },
        { ...base, decision: "approve" },
      ),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      decideIndustrialTask(db, manager, { ...base, decision: "approve" }),
    ).rejects.toMatchObject({ code: "forbidden" });
    expect(await decideIndustrialTask(db, preparer, { ...base, decision: "submit" })).toMatchObject(
      { status: "verification" },
    );
    await expect(
      decideIndustrialTask(db, verifier, { ...base, decision: "verify" }),
    ).rejects.toMatchObject({ code: "industrial_task_conflict" });
    expect(
      await decideIndustrialTask(db, verifier, {
        ...base,
        expectedRevision: 2,
        decision: "verify",
      }),
    ).toMatchObject({ status: "approval" });
    await expect(
      decideIndustrialTask(db, verifier, { ...base, expectedRevision: 3, decision: "approve" }),
    ).rejects.toMatchObject({ code: "forbidden" });
    expect(
      await decideIndustrialTask(db, approver, {
        ...base,
        expectedRevision: 3,
        decision: "approve",
      }),
    ).toMatchObject({ status: "closed" });
    const result = await getIndustrialProjectWork(db, preparer, projectId);
    expect(result.events.map(({ event }) => event.decision)).toEqual([
      "approve",
      "verify",
      "submit",
      "assigned",
    ]);
    expect(new Set(result.events.map(({ event }) => event.contentHash)).size).toBe(4);
    await expect(
      db.delete(industrialTaskEvents).where(eq(industrialTaskEvents.taskId, task.id)),
    ).rejects.toThrow();

    await expect(
      saveIndustrialTask(db, manager, { ...input, preliminaryApprovers: [verifier.userId] }),
    ).rejects.toThrow();
    await expect(
      saveIndustrialTask(db, manager, { ...input, preliminaryApprovers: [outsider.userId] }),
    ).rejects.toMatchObject({ code: "industrial_task_member" });
    const gateReviewId = randomUUID();
    await db
      .insert(projectGateReviews)
      .values({
        id: gateReviewId,
        projectId,
        tenantId,
        phaseId: phase,
        decision: "go_with_conditions",
        comment: "Vérifier les écarts",
        checklistSnapshot: [],
        actorUserId: manager.userId,
        actorRole: manager.role,
        signatureIntent: "Accord conditionnel",
      });
    const reserve = await saveIndustrialTask(db, manager, {
      ...input,
      gateReviewId,
      predecessorId: task.id,
    });
    const next = await saveIndustrialTask(db, manager, { ...input, predecessorId: reserve.id });
    expect(
      (await listLinkedPlanningTasks(db, manager, projectId)).find((t) => t.id === reserve.id)
        ?.gateReviewId,
    ).toBe(gateReviewId);
    await expect(
      saveIndustrialTask(db, manager, {
        ...input,
        id: reserve.id,
        expectedRevision: 1,
        predecessorId: next.id,
      }),
    ).rejects.toMatchObject({ code: "task_dependency" });
    await expect(
      saveIndustrialTask(db, manager, { ...input, gateReviewId: randomUUID() }),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      decideIndustrialTask(db, preparer, { ...base, id: next.id, decision: "submit" }),
    ).rejects.toMatchObject({ code: "task_wait" });
    await decideIndustrialTask(db, preparer, { ...base, id: reserve.id, decision: "submit" });
    const staged = await saveIndustrialTask(db, manager, {
      ...input,
      title: "Approbation séquentielle",
      verifierId: undefined,
      preliminaryApprovers: [manager.userId, verifier.userId],
    });
    const decide = (actor: Actor, expectedRevision: number, decision: string) =>
      decideIndustrialTask(db, actor, { ...base, id: staged.id, expectedRevision, decision });
    await expect(decide(preparer, 1, "submit")).resolves.toMatchObject({ approvalIndex: 0 });
    await expect(decide(approver, 2, "approve")).rejects.toMatchObject({ status: 403 });
    expect((await listIndustrialWork(db, verifier)).tasks.map((item) => item.id)).toContain(
      staged.id,
    );
    await expect(decide(manager, 2, "approve")).resolves.toMatchObject({
      status: "approval",
      approvalIndex: 1,
    });
    await expect(decide(verifier, 3, "revise")).resolves.toMatchObject({
      status: "draft",
      approvalIndex: 0,
    });
    await decide(preparer, 4, "submit");
    await expect(decide(verifier, 5, "approve")).rejects.toMatchObject({ status: 403 });
    await decide(manager, 5, "approve");
    await decide(verifier, 6, "approve");
    await expect(decide(approver, 7, "approve")).resolves.toMatchObject({
      status: "closed",
      approvalIndex: 2,
    });
  } finally {
    await client.close();
  }
});
