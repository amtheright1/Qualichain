import { createHash, randomUUID } from "node:crypto";
import {
  fmeaActions,
  fmeas,
  industrialTaskEvents,
  industrialTasks,
  memberships,
  projectDeliverables,
  projectGateReviews,
  projects,
  projectTeamMembers,
  users,
} from "@qualichain/db/schema";
import { industrialTaskDecisionSchema, industrialTaskSchema } from "@qualichain/validation";
import { and, asc, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import {
  assertProjectManage,
  assertProjectRead,
  canManageApqpProject,
  listApqpProjects,
} from "./apqp-services";
import { type Actor, type DbExecutor, recordAudit, ServiceError } from "./services";

type Task = typeof industrialTasks.$inferSelect;

function activeIndustrialUser(actor: Actor) {
  if (actor.industrialAccess === false) throw new ServiceError("forbidden", 403);
}

async function eligibleTeam(
  db: DbExecutor,
  actor: Actor,
  project: { id: string; siteId: string | null },
) {
  const rows = await db
    .select({
      id: users.id,
      name: users.displayName,
      role: memberships.role,
      siteId: memberships.siteId,
    })
    .from(projectTeamMembers)
    .innerJoin(
      memberships,
      and(
        eq(memberships.tenantId, projectTeamMembers.tenantId),
        eq(memberships.id, projectTeamMembers.membershipId),
      ),
    )
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(
      and(
        eq(projectTeamMembers.tenantId, actor.tenantId),
        eq(projectTeamMembers.projectId, project.id),
        eq(memberships.status, "active"),
        eq(memberships.scopeEnabled, true),
        eq(memberships.industrialAccess, true),
        eq(users.isActive, true),
        eq(users.platformAdmin, false),
        project.siteId
          ? or(isNull(memberships.siteId), eq(memberships.siteId, project.siteId))
          : isNull(memberships.siteId),
      ),
    )
    .orderBy(asc(users.displayName));
  const eligible = new Map<string, { id: string; name: string }>();
  for (const person of rows) {
    if (eligible.has(person.id)) continue;
    try {
      await assertProjectRead(
        db,
        { tenantId: actor.tenantId, userId: person.id, role: person.role, siteId: person.siteId },
        project.id,
      );
      eligible.set(person.id, { id: person.id, name: person.name });
    } catch (error) {
      if (!(error instanceof ServiceError && [403, 404].includes(error.status))) throw error;
    }
  }
  return [...eligible.values()];
}

async function taskEvent(db: DbExecutor, actor: Actor, task: Task, decision: string, reason = "") {
  const { deliverableId, predecessorId, gateReviewId, ...legacyTask } = task;
  const links = {
    ...(deliverableId ? { deliverableId } : {}),
    ...(predecessorId ? { predecessorId } : {}),
    ...(gateReviewId ? { gateReviewId } : {}),
  };
  const contentHash = createHash("sha256")
    .update(JSON.stringify({ ...legacyTask, ...links }))
    .digest("hex");
  const entityId = task.id;
  await db.insert(industrialTaskEvents).values({
    id: randomUUID(),
    tenantId: actor.tenantId,
    taskId: entityId,
    actorUserId: actor.userId,
    revision: task.revision,
    decision,
    reason,
    contentHash,
  });
  await recordAudit(db, {
    tenantId: actor.tenantId,
    actorUserId: actor.userId,
    action: `work.task_${decision}`,
    entityType: "industrial_task",
    entityId,
    metadata: {
      projectId: task.projectId,
      ...links,
      revision: task.revision,
      status: task.status,
      contentHash,
    },
  });
}

export async function listIndustrialTaskCandidates(
  db: DbExecutor,
  actor: Actor,
  projectId: string,
) {
  activeIndustrialUser(actor);
  const project = await assertProjectManage(db, actor, projectId);
  return project.status === "active" ? eligibleTeam(db, actor, project) : [];
}

export async function saveIndustrialTask(db: DbExecutor, actor: Actor, raw: unknown) {
  activeIndustrialUser(actor);
  const { id, expectedRevision, projectId, dueOn, verifierId, deliverableId, ...fields } =
    industrialTaskSchema.parse(raw);
  return db.transaction(async (tx) => {
    const project = await assertProjectManage(tx, actor, projectId);
    if (project.status !== "active") throw new ServiceError("industrial_task_conflict", 409);
    if (fields.predecessorId) {
      await tx
        .select({ id: projects.id })
        .from(projects)
        .where(and(eq(projects.id, projectId), eq(projects.tenantId, actor.tenantId)))
        .for("update");
      const rows = await tx
        .select({
          id: industrialTasks.id,
          prev: industrialTasks.predecessorId,
          status: industrialTasks.status,
        })
        .from(industrialTasks)
        .where(
          and(
            eq(industrialTasks.tenantId, actor.tenantId),
            eq(industrialTasks.projectId, projectId),
          ),
        );
      const graph = new Map(rows.map((r) => [r.id, r]));
      const seen = new Set<string>(id ? [id] : []);
      let cursor: string | null = fields.predecessorId;
      while (cursor) {
        const node = graph.get(cursor);
        if (!node || seen.has(cursor) || node.status === "obsolete")
          throw new ServiceError("task_dependency", 409);
        seen.add(cursor);
        cursor = node.prev;
      }
    }
    if (fields.gateReviewId) {
      const [gate] = await tx
        .select({ id: projectGateReviews.id })
        .from(projectGateReviews)
        .where(
          and(
            eq(projectGateReviews.tenantId, actor.tenantId),
            eq(projectGateReviews.projectId, projectId),
            eq(projectGateReviews.id, fields.gateReviewId),
            eq(projectGateReviews.decision, "go_with_conditions"),
          ),
        );
      if (!gate) throw new ServiceError("industrial_task_deliverable", 404);
    }
    if (deliverableId) {
      const [deliverable] = await tx
        .select({ id: projectDeliverables.id })
        .from(projectDeliverables)
        .where(
          and(
            eq(projectDeliverables.tenantId, actor.tenantId),
            eq(projectDeliverables.projectId, project.id),
            eq(projectDeliverables.id, deliverableId),
          ),
        );
      if (!deliverable) throw new ServiceError("industrial_task_deliverable", 404);
    }
    const eligible = await eligibleTeam(tx, actor, project);
    if (
      [
        fields.assigneeId,
        fields.approverId,
        ...fields.preliminaryApprovers,
        ...(verifierId ? [verifierId] : []),
      ].some((userId) => !eligible.some((candidate) => candidate.id === userId))
    )
      throw new ServiceError("industrial_task_member", 403);
    const values = {
      ...fields,
      dueOn: dueOn ?? null,
      verifierId: verifierId ?? null,
      deliverableId,
    };
    const [task] =
      id && expectedRevision
        ? await tx
            .update(industrialTasks)
            .set({ ...values, revision: expectedRevision + 1 })
            .where(
              and(
                eq(industrialTasks.tenantId, actor.tenantId),
                eq(industrialTasks.projectId, projectId),
                eq(industrialTasks.id, id),
                eq(industrialTasks.status, "draft"),
                eq(industrialTasks.revision, expectedRevision),
              ),
            )
            .returning()
        : id
          ? []
          : await tx
              .insert(industrialTasks)
              .values({
                ...values,
                id: randomUUID(),
                tenantId: actor.tenantId,
                projectId,
                creatorId: actor.userId,
              })
              .returning();
    if (!task) throw new ServiceError("industrial_task_conflict", 409);
    await taskEvent(tx, actor, task, id ? "edited" : "assigned");
    return task;
  });
}

export function assignedTaskTo(userId: string) {
  return or(
    eq(industrialTasks.assigneeId, userId),
    eq(industrialTasks.verifierId, userId),
    eq(industrialTasks.approverId, userId),
    sql`${userId}::uuid = ANY(${industrialTasks.preliminaryApprovers})`,
  );
}

export async function listLinkedPlanningTasks(db: DbExecutor, actor: Actor, projectId: string) {
  activeIndustrialUser(actor);
  const project = await assertProjectRead(db, actor, projectId);
  const manage = project.status === "active" && (await canManageApqpProject(db, actor, project));
  return db
    .select({
      id: industrialTasks.id,
      title: industrialTasks.title,
      status: industrialTasks.status,
      dueOn: industrialTasks.dueOn,
      assignee: users.displayName,
      gateReviewId: industrialTasks.gateReviewId,
      predecessorId: industrialTasks.predecessorId,
      deliverableId: projectDeliverables.id,
      deliverable: projectDeliverables.title,
    })
    .from(industrialTasks)
    .innerJoin(users, eq(users.id, industrialTasks.assigneeId))
    .leftJoin(
      projectDeliverables,
      and(
        eq(projectDeliverables.tenantId, actor.tenantId),
        eq(projectDeliverables.projectId, project.id),
        eq(projectDeliverables.id, industrialTasks.deliverableId),
      ),
    )
    .where(
      and(
        eq(industrialTasks.tenantId, actor.tenantId),
        eq(industrialTasks.projectId, project.id),
        manage ? undefined : assignedTaskTo(actor.userId),
      ),
    )
    .orderBy(asc(industrialTasks.dueOn), asc(industrialTasks.title));
}

export function industrialTaskChoices(task: Task, userId: string, canManage: boolean) {
  if (task.status === "draft" && task.assigneeId === userId) return ["submit"] as const;
  if (task.status === "verification" && task.verifierId === userId)
    return ["verify", "revise"] as const;
  if (
    task.status === "approval" &&
    (task.preliminaryApprovers[task.approvalIndex] ?? task.approverId) === userId
  )
    return ["approve", "revise"] as const;
  if (task.status === "closed" && canManage) return ["obsolete"] as const;
  return [];
}

export async function decideIndustrialTask(db: DbExecutor, actor: Actor, raw: unknown) {
  activeIndustrialUser(actor);
  const { id, expectedRevision, decision, reason } = industrialTaskDecisionSchema.parse(raw);
  return db.transaction(async (tx) => {
    const [prior] = await tx
      .select()
      .from(industrialTasks)
      .where(and(eq(industrialTasks.tenantId, actor.tenantId), eq(industrialTasks.id, id)))
      .for("update");
    if (!prior) throw new ServiceError("industrial_task_conflict", 404);
    const project = await assertProjectRead(tx, actor, prior.projectId);
    if (project.status !== "active") throw new ServiceError("industrial_task_conflict", 409);
    const canManage = decision === "obsolete" && (await canManageApqpProject(tx, actor, project));
    const choices: readonly string[] = industrialTaskChoices(prior, actor.userId, canManage);
    if (!choices.includes(decision)) throw new ServiceError("forbidden", 403);
    if (prior.revision !== expectedRevision)
      throw new ServiceError("industrial_task_conflict", 409);
    if (prior.predecessorId && decision !== "revise" && decision !== "obsolete") {
      const [dependency] = await tx
        .select({ status: industrialTasks.status })
        .from(industrialTasks)
        .where(
          and(
            eq(industrialTasks.id, prior.predecessorId),
            eq(industrialTasks.projectId, prior.projectId),
            eq(industrialTasks.tenantId, actor.tenantId),
          ),
        )
        .for("share");
      if (dependency?.status !== "closed") throw new ServiceError("task_wait", 409);
    }
    const intermediate = prior.approvalIndex < prior.preliminaryApprovers.length;
    const statuses = {
      submit: prior.verifierId ? "verification" : "approval",
      verify: "approval",
      approve: intermediate ? "approval" : "closed",
      revise: "draft",
      obsolete: "obsolete",
    } as const;
    const [task] = await tx
      .update(industrialTasks)
      .set({
        status: statuses[decision],
        revision: prior.revision + 1,
        preparation: decision === "submit" ? reason : prior.preparation,
        approvalIndex:
          decision === "revise"
            ? 0
            : decision === "approve" && intermediate
              ? prior.approvalIndex + 1
              : prior.approvalIndex,
      })
      .where(
        and(
          eq(industrialTasks.id, id),
          eq(industrialTasks.tenantId, actor.tenantId),
          eq(industrialTasks.revision, prior.revision),
        ),
      )
      .returning();
    if (!task) throw new ServiceError("industrial_task_conflict", 409);
    await taskEvent(tx, actor, task, decision, reason);
    return task;
  });
}

export async function getIndustrialProjectWork(db: DbExecutor, actor: Actor, projectId: string) {
  activeIndustrialUser(actor);
  const project = await assertProjectRead(db, actor, projectId);
  const canManage = project.status === "active" && (await canManageApqpProject(db, actor, project));
  const [tasks, team, deliverables] = await Promise.all([
    db
      .select()
      .from(industrialTasks)
      .where(
        and(
          eq(industrialTasks.tenantId, actor.tenantId),
          eq(industrialTasks.projectId, projectId),
          canManage ? undefined : assignedTaskTo(actor.userId),
        ),
      )
      .orderBy(asc(industrialTasks.dueOn), asc(industrialTasks.title)),
    canManage ? eligibleTeam(db, actor, project) : [],
    canManage
      ? db
          .select({
            id: projectDeliverables.id,
            code: projectDeliverables.code,
            title: projectDeliverables.title,
          })
          .from(projectDeliverables)
          .where(
            and(
              eq(projectDeliverables.tenantId, actor.tenantId),
              eq(projectDeliverables.projectId, project.id),
            ),
          )
          .orderBy(asc(projectDeliverables.code))
      : [],
  ]);
  const events = tasks.length
    ? await db
        .select({ event: industrialTaskEvents, author: users.displayName })
        .from(industrialTaskEvents)
        .innerJoin(users, eq(users.id, industrialTaskEvents.actorUserId))
        .where(
          and(
            eq(industrialTaskEvents.tenantId, actor.tenantId),
            inArray(
              industrialTaskEvents.taskId,
              tasks.map((task) => task.id),
            ),
          ),
        )
        .orderBy(desc(industrialTaskEvents.revision))
    : [];
  const gates = await db
    .select({
      id: projectGateReviews.id,
      comment: projectGateReviews.comment,
      date: projectGateReviews.reviewedAt,
    })
    .from(projectGateReviews)
    .where(
      and(
        eq(projectGateReviews.tenantId, actor.tenantId),
        eq(projectGateReviews.projectId, projectId),
        eq(projectGateReviews.decision, "go_with_conditions"),
      ),
    )
    .orderBy(desc(projectGateReviews.reviewedAt));
  return { project, tasks, team, events, canManage, deliverables, gates };
}

export async function listIndustrialWork(db: DbExecutor, actor: Actor) {
  activeIndustrialUser(actor);
  const [projects, fmeaProjects] = await Promise.all([
    listApqpProjects(db, actor),
    listApqpProjects(db, actor, "fmea:read"),
  ]);
  const projectIds = projects.map((project) => project.id);
  const [tasks, deliverables, actions] = await Promise.all([
    projectIds.length
      ? db
          .select()
          .from(industrialTasks)
          .where(
            and(
              eq(industrialTasks.tenantId, actor.tenantId),
              inArray(industrialTasks.projectId, projectIds),
              assignedTaskTo(actor.userId),
            ),
          )
          .orderBy(asc(industrialTasks.dueOn))
      : [],
    projectIds.length
      ? db
          .select()
          .from(projectDeliverables)
          .where(
            and(
              eq(projectDeliverables.tenantId, actor.tenantId),
              inArray(projectDeliverables.projectId, projectIds),
              eq(projectDeliverables.ownerUserId, actor.userId),
            ),
          )
          .orderBy(asc(projectDeliverables.dueDate))
      : [],
    fmeaProjects.length
      ? db
          .select({ action: fmeaActions, projectId: fmeas.projectId })
          .from(fmeaActions)
          .innerJoin(
            fmeas,
            and(eq(fmeas.tenantId, fmeaActions.tenantId), eq(fmeas.id, fmeaActions.fmeaId)),
          )
          .where(
            and(
              eq(fmeaActions.tenantId, actor.tenantId),
              eq(fmeaActions.ownerUserId, actor.userId),
              inArray(
                fmeas.projectId,
                fmeaProjects.map((project) => project.id),
              ),
            ),
          )
          .orderBy(asc(fmeaActions.dueDate))
      : [],
  ]);
  return { projects, tasks, deliverables, actions };
}
