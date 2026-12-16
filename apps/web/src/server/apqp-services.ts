import { randomUUID } from "node:crypto";
import type {
  ProjectDeliverableStatus,
  ProjectGateChecklistEntry,
  ProjectGateDecision,
  ProjectPhaseStatus,
} from "@qualichain/db/schema";
import {
  apqpDeliverableDependencies,
  apqpProjectDrafts,
  apqpProjectTemplates,
  apqpTemplateDeliverables,
  apqpTemplatePhases,
  characteristicClasses,
  characteristics,
  customerSymbols,
  memberships,
  productRevisions,
  products,
  projectDeliverables,
  projectGateReviews,
  projectPhases,
  projects,
  projectTeamMembers,
  sites,
  tenants,
  users,
} from "@qualichain/db/schema";
import { hasPermission, type Permission } from "@qualichain/domain";
import type {
  AssignProjectMemberInput,
  CreateApqpProjectInput,
  ProjectDeliverableUpdateInput,
  ProjectGateReviewInput,
  ProjectPhaseScheduleInput,
  ProjectPhaseStatusInput,
} from "@qualichain/validation";
import {
  activateApqpProjectDraftSchema,
  createApqpProjectSchema,
  projectDeliverableDependencySchema,
  saveApqpProjectDraftSchema,
} from "@qualichain/validation";
import { and, asc, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { scopedProjectIds } from "./project-role-access";
import {
  type Actor,
  assertPermission,
  type DbExecutor,
  isUniqueViolation,
  recordAudit,
  ServiceError,
} from "./services";

const ASSIGNABLE_ROLES = [
  "admin_client",
  "project_manager",
  "quality_engineer",
  "methods",
] as const;
const SIGNATURE_INTENT = "project_manager_gate_decision";

export type ApqpTemplateRow = {
  id: string;
  code: string;
  name: string;
  description: string | null;
  version: number;
  isDemo: boolean;
};

export type ProjectSummary = {
  id: string;
  code: string;
  name: string;
  status: string;
  siteId: string | null;
  siteCode: string | null;
  siteName: string | null;
  templateCode: string | null;
  templateName: string | null;
  templateVersion: number | null;
  isNonNormative: boolean | null;
  ownerName: string | null;
  phaseCount: number;
};

export type ProjectTeamMemberRow = {
  id: string;
  membershipId: string;
  userId: string;
  displayName: string;
  email: string;
  role: string;
  jobTitle?: string | null;
  roleManaged?: boolean;
  siteId: string | null;
  siteName: string | null;
};

export type ProjectDeliverableRow = {
  id: string;
  phaseId: string;
  code: string;
  title: string;
  description: string | null;
  status: ProjectDeliverableStatus;
  ownerUserId: string | null;
  ownerName: string | null;
  dueDate: string | null;
};

export type ProjectPhaseRow = {
  id: string;
  sequence: number;
  name: string;
  status: ProjectPhaseStatus;
  plannedStartDate: string | null;
  dueDate: string | null;
  latestGateDecision: ProjectGateDecision | null;
  deliverables: ProjectDeliverableRow[];
};

export type ProjectGateReviewRow = {
  id: string;
  phaseId: string;
  phaseSequence: number;
  decision: ProjectGateDecision;
  comment: string;
  checklistSnapshot: ProjectGateChecklistEntry[];
  actorUserId: string;
  actorName: string;
  actorRole: string;
  signatureIntent: string;
  reviewedAt: Date;
};

export type ProjectCharacteristicRow = {
  id: string;
  code: string;
  name: string;
  classCode: string;
  customerSymbolCode: string | null;
  productCode: string;
  revision: string;
  productRevisionId: string;
};

export type ApqpProjectDetail = ProjectSummary & {
  ownerUserId: string | null;
  teamMembers: ProjectTeamMemberRow[];
  phases: ProjectPhaseRow[];
  gateReviews: ProjectGateReviewRow[];
  characteristics: ProjectCharacteristicRow[];
};

export async function withAudit<T>(
  db: DbExecutor,
  mutation: (tx: DbExecutor) => Promise<T>,
  event: Parameters<typeof recordAudit>[1],
): Promise<T> {
  return db.transaction(async (tx) => {
    const result = await mutation(tx);
    await recordAudit(tx, event);
    return result;
  });
}

function activeProjectSiteScope(actor: Actor) {
  return and(
    eq(sites.tenantId, actor.tenantId),
    eq(sites.status, "active"),
    actor.siteId ? eq(sites.id, actor.siteId) : undefined,
  );
}

async function assertSite(db: DbExecutor, actor: Actor, siteId: string): Promise<void> {
  const [site] = await db
    .select({ id: sites.id })
    .from(sites)
    .where(and(eq(sites.id, siteId), activeProjectSiteScope(actor)))
    .limit(1);
  if (!site) {
    throw new ServiceError("invalid_site", 400);
  }
}

async function getProjectRow(
  db: DbExecutor,
  actor: Actor,
  projectId: string,
): Promise<{
  id: string;
  tenantId: string;
  siteId: string | null;
  apqpTemplateId: string | null;
  code: string;
  name: string;
  ownerUserId: string | null;
  status: string;
} | null> {
  const [project] = await db
    .select({
      id: projects.id,
      tenantId: projects.tenantId,
      siteId: projects.siteId,
      apqpTemplateId: projects.apqpTemplateId,
      code: projects.code,
      name: projects.name,
      ownerUserId: projects.ownerUserId,
      status: projects.status,
    })
    .from(projects)
    .innerJoin(tenants, and(eq(tenants.id, projects.tenantId), eq(tenants.status, "active")))
    .leftJoin(sites, and(eq(sites.id, projects.siteId), eq(sites.tenantId, projects.tenantId)))
    .where(
      and(
        eq(projects.id, projectId),
        eq(projects.tenantId, actor.tenantId),
        or(isNull(projects.siteId), eq(sites.status, "active")),
        ...(actor.siteId ? [eq(projects.siteId, actor.siteId)] : []),
      ),
    )
    .limit(1);
  return project ?? null;
}

async function isProjectMember(
  db: DbExecutor,
  actor: Actor,
  project: { id: string; siteId: string | null },
): Promise<boolean> {
  const rows = await db
    .select({ id: projectTeamMembers.id })
    .from(projectTeamMembers)
    .innerJoin(memberships, eq(memberships.id, projectTeamMembers.membershipId))
    .where(
      and(
        eq(projectTeamMembers.tenantId, actor.tenantId),
        eq(projectTeamMembers.projectId, project.id),
        eq(projectTeamMembers.roleManaged, false),
        eq(memberships.tenantId, actor.tenantId),
        eq(memberships.userId, actor.userId),
        eq(memberships.status, "active"),
        eq(memberships.scopeEnabled, true),
        eq(memberships.industrialAccess, true),
        ...(project.siteId
          ? [or(isNull(memberships.siteId), eq(memberships.siteId, project.siteId))]
          : [isNull(memberships.siteId)]),
        ...(actor.siteId
          ? [or(isNull(memberships.siteId), eq(memberships.siteId, actor.siteId))]
          : []),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

async function canReadLegacyProject(
  db: DbExecutor,
  actor: Actor,
  project: { id: string; siteId: string | null; apqpTemplateId: string | null },
) {
  if (hasPermission(actor.role, "apqp:read")) {
    if (actor.role === "admin_client" && actor.siteId === null) return true;
    if (
      !project.apqpTemplateId &&
      hasPermission(actor.role, "apqp:manage") &&
      !(await hasScopedTeamAssignment(db, actor, project.id))
    )
      return true;
    if (await isProjectMember(db, actor, project)) return true;
  }
  return false;
}

function scopedTeamCondition(actor: Actor) {
  return sql<boolean>`exists (
    select 1 from project_team_members tm
    join memberships member on member.id = tm.membership_id and member.tenant_id = tm.tenant_id
    where tm.tenant_id = ${actor.tenantId} and tm.project_id = projects.id and tm.role_managed
      and member.user_id = ${actor.userId}
      and (member.site_id is null or member.site_id = projects.site_id)
  )`;
}

async function hasScopedTeamAssignment(db: DbExecutor, actor: Actor, projectId: string) {
  const [row] = await db
    .select({ scoped: scopedTeamCondition(actor) })
    .from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.tenantId, actor.tenantId)));
  return row?.scoped ?? false;
}

async function canReadProject(
  db: DbExecutor,
  actor: Actor,
  project: { id: string; siteId: string | null; apqpTemplateId: string | null },
) {
  return (
    (await canReadLegacyProject(db, actor, project)) ||
    (await scopedProjectIds(db, actor, "apqp:read", project.id)).length > 0
  );
}

export async function assertProjectRead(db: DbExecutor, actor: Actor, projectId: string) {
  const project = await getProjectRow(db, actor, projectId);
  if (!project) throw new ServiceError("invalid_project", 404);
  if (!(await canReadProject(db, actor, project)))
    throw new ServiceError("project_access_denied", 403);
  return project;
}

export async function assertProjectModulePermission(
  db: DbExecutor,
  actor: Actor,
  projectId: string,
  permission: Permission,
  legacyTeamOnly = false,
) {
  const project = await getProjectRow(db, actor, projectId);
  if (!project) throw new ServiceError("invalid_project", 404);
  if (hasPermission(actor.role, permission)) {
    const hasLegacyAccess = legacyTeamOnly
      ? (actor.role === "admin_client" && !actor.siteId) ||
        (await isProjectMember(db, actor, project))
      : await canReadLegacyProject(db, actor, project);
    if (hasLegacyAccess) return project;
  }
  if ((await scopedProjectIds(db, actor, permission, projectId)).length) return project;
  // Existing full SPC writers retain these operations. Narrow grants never imply full write.
  if (permission === "quality:measure" || permission === "quality:capability") {
    if (
      (hasPermission(actor.role, "quality:write") &&
        (await canReadLegacyProject(db, actor, project))) ||
      (await scopedProjectIds(db, actor, "quality:write", projectId)).length
    )
      return project;
  }
  throw new ServiceError(
    hasPermission(actor.role, permission) ? "project_access_denied" : "forbidden",
    403,
  );
}

export async function canUseProjectModule(
  db: DbExecutor,
  actor: Actor,
  projectId: string,
  permission: Permission,
) {
  try {
    await assertProjectModulePermission(
      db,
      actor,
      projectId,
      permission,
      permission.startsWith("fmea:"),
    );
    return true;
  } catch (error) {
    if (error instanceof ServiceError && (error.status === 403 || error.status === 404))
      return false;
    throw error;
  }
}

export async function canManageApqpProject(
  db: DbExecutor,
  actor: Actor,
  project: { id: string; siteId: string | null },
) {
  if (
    hasPermission(actor.role, "apqp:manage") &&
    (actor.role === "admin_client" || (await isProjectMember(db, actor, project)))
  )
    return true;
  return (await scopedProjectIds(db, actor, "apqp:manage", project.id)).length > 0;
}

export async function assertProjectManage(db: DbExecutor, actor: Actor, projectId: string) {
  const project = await assertProjectRead(db, actor, projectId);
  if (!(await canManageApqpProject(db, actor, project))) {
    throw new ServiceError(
      hasPermission(actor.role, "apqp:manage") ? "project_access_denied" : "forbidden",
      403,
    );
  }
  return project;
}

async function validateTeamMemberships(
  db: DbExecutor,
  actor: Actor,
  siteId: string,
  membershipIds: string[],
): Promise<Array<{ id: string; userId: string; role: string }>> {
  const distinctIds = [...new Set(membershipIds)];
  const [actorMembership] = await db
    .select({ id: memberships.id, userId: memberships.userId, role: memberships.role })
    .from(memberships)
    .where(
      and(
        eq(memberships.tenantId, actor.tenantId),
        eq(memberships.userId, actor.userId),
        eq(memberships.status, "active"),
        eq(memberships.scopeEnabled, true),
        eq(memberships.role, actor.role),
        actor.siteId ? eq(memberships.siteId, actor.siteId) : isNull(memberships.siteId),
      ),
    )
    .limit(1);
  if (!actorMembership) {
    throw new ServiceError("project_membership_required", 403);
  }

  const requested = distinctIds.filter((id) => id !== actorMembership.id);
  const rows = requested.length
    ? await db
        .select({ id: memberships.id, userId: memberships.userId, role: memberships.role })
        .from(memberships)
        .innerJoin(users, eq(users.id, memberships.userId))
        .where(
          and(
            eq(memberships.tenantId, actor.tenantId),
            inArray(memberships.id, requested),
            eq(memberships.status, "active"),
            eq(memberships.scopeEnabled, true),
            eq(memberships.industrialAccess, true),
            eq(users.isActive, true),
            eq(users.platformAdmin, false),
            or(isNull(memberships.siteId), eq(memberships.siteId, siteId)),
            inArray(memberships.role, [...ASSIGNABLE_ROLES]),
          ),
        )
    : [];
  if (rows.length !== requested.length) {
    throw new ServiceError("invalid_project_member", 400);
  }
  return [actorMembership, ...rows];
}

export async function listApqpTemplates(db: DbExecutor, actor: Actor): Promise<ApqpTemplateRow[]> {
  assertPermission(actor, "apqp:read");
  return db
    .select({
      id: apqpProjectTemplates.id,
      code: apqpProjectTemplates.code,
      name: apqpProjectTemplates.name,
      description: apqpProjectTemplates.description,
      version: apqpProjectTemplates.version,
      isDemo: apqpProjectTemplates.isDemo,
    })
    .from(apqpProjectTemplates)
    .where(
      and(
        eq(apqpProjectTemplates.tenantId, actor.tenantId),
        eq(apqpProjectTemplates.isActive, true),
      ),
    )
    .orderBy(asc(apqpProjectTemplates.name), desc(apqpProjectTemplates.version));
}

export async function listAssignableProjectMemberships(
  db: DbExecutor,
  actor: Actor,
  siteId: string,
): Promise<ProjectTeamMemberRow[]> {
  assertPermission(actor, "apqp:manage");
  if (actor.siteId && actor.siteId !== siteId) {
    throw new ServiceError("invalid_site", 400);
  }
  await assertSite(db, actor, siteId);
  return db
    .select({
      id: memberships.id,
      membershipId: memberships.id,
      userId: users.id,
      displayName: users.displayName,
      email: users.email,
      role: memberships.role,
      siteId: memberships.siteId,
      siteName: sites.name,
    })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .leftJoin(sites, eq(sites.id, memberships.siteId))
    .where(
      and(
        eq(memberships.tenantId, actor.tenantId),
        or(isNull(memberships.siteId), eq(memberships.siteId, siteId)),
        inArray(memberships.role, [...ASSIGNABLE_ROLES]),
        eq(users.isActive, true),
      ),
    )
    .orderBy(asc(users.displayName), asc(memberships.siteId));
}

export async function assignProjectMember(
  db: DbExecutor,
  actor: Actor,
  input: AssignProjectMemberInput,
): Promise<void> {
  if (actor.role !== "admin_client" || actor.siteId !== null)
    throw new ServiceError("forbidden", 403);
  const project = await assertProjectManage(db, actor, input.projectId);
  if (!project.siteId) {
    throw new ServiceError("apqp_project_site_required", 400);
  }
  const members = await validateTeamMemberships(db, actor, project.siteId, [input.membershipId]);
  const member = members.find((item) => item.id === input.membershipId);
  if (!member) {
    throw new ServiceError("invalid_project_member", 400);
  }
  const existing = await db
    .select({ id: projectTeamMembers.id })
    .from(projectTeamMembers)
    .where(
      and(
        eq(projectTeamMembers.tenantId, actor.tenantId),
        eq(projectTeamMembers.projectId, project.id),
        eq(projectTeamMembers.membershipId, member.id),
      ),
    )
    .limit(1);
  if (existing.length > 0) {
    throw new ServiceError("project_member_duplicate", 409);
  }

  await withAudit(
    db,
    async (tx) => {
      await tx.insert(projectTeamMembers).values({
        id: randomUUID(),
        tenantId: actor.tenantId,
        projectId: project.id,
        membershipId: member.id,
        assignedByUserId: actor.userId,
      });
    },
    {
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      action: "apqp.project.member_assigned",
      entityType: "project",
      entityId: project.id,
      metadata: { membershipId: member.id, userId: member.userId, role: member.role },
    },
  );
}

export async function listApqpProjects(
  db: DbExecutor,
  actor: Actor,
  permission: Permission = "apqp:read",
): Promise<ProjectSummary[]> {
  const scopedIds = await scopedProjectIds(db, actor, permission);
  const teamOnly = permission.startsWith("fmea:");
  const legacyRead =
    hasPermission(actor.role, permission) && (teamOnly || hasPermission(actor.role, "apqp:read"));
  const isTenantAdmin = legacyRead && actor.role === "admin_client" && actor.siteId === null;
  const memberRows =
    isTenantAdmin || !legacyRead
      ? []
      : await db
          .select({ projectId: projectTeamMembers.projectId })
          .from(projectTeamMembers)
          .innerJoin(
            memberships,
            and(
              eq(memberships.id, projectTeamMembers.membershipId),
              eq(memberships.tenantId, actor.tenantId),
            ),
          )
          .innerJoin(
            projects,
            and(
              eq(projects.id, projectTeamMembers.projectId),
              eq(projects.tenantId, actor.tenantId),
            ),
          )
          .where(
            and(
              eq(projectTeamMembers.tenantId, actor.tenantId),
              eq(projectTeamMembers.roleManaged, false),
              eq(memberships.userId, actor.userId),
              eq(memberships.status, "active"),
              eq(memberships.scopeEnabled, true),
              eq(memberships.industrialAccess, true),
              or(isNull(memberships.siteId), eq(memberships.siteId, projects.siteId)),
            ),
          );
  const conditions = [
    eq(projects.tenantId, actor.tenantId),
    or(isNull(projects.siteId), eq(sites.status, "active")),
  ];
  if (actor.siteId) {
    conditions.push(eq(projects.siteId, actor.siteId));
  }
  if (isTenantAdmin) {
    // Tenant administrators can see all tenant projects.
  } else {
    const allowedIds = [...new Set([...memberRows.map((row) => row.projectId), ...scopedIds])];
    conditions.push(
      or(
        ...(allowedIds.length > 0 ? [inArray(projects.id, allowedIds)] : []),
        ...(legacyRead && !teamOnly && canInitializeProjects(actor)
          ? [and(isNull(projects.apqpTemplateId), sql`not (${scopedTeamCondition(actor)})`)]
          : []),
      ) ?? sql`false`,
    );
  }

  const rows = await db
    .select({
      id: projects.id,
      code: projects.code,
      name: projects.name,
      status: projects.status,
      siteId: projects.siteId,
      siteCode: sites.code,
      siteName: sites.name,
      templateCode: apqpProjectTemplates.code,
      templateName: apqpProjectTemplates.name,
      templateVersion: apqpProjectTemplates.version,
      isNonNormative: apqpProjectTemplates.isDemo,
      ownerName: users.displayName,
    })
    .from(projects)
    .innerJoin(tenants, and(eq(tenants.id, projects.tenantId), eq(tenants.status, "active")))
    .leftJoin(sites, and(eq(sites.id, projects.siteId), eq(sites.tenantId, actor.tenantId)))
    .leftJoin(apqpProjectTemplates, eq(apqpProjectTemplates.id, projects.apqpTemplateId))
    .leftJoin(users, eq(users.id, projects.ownerUserId))
    .where(and(...conditions))
    .orderBy(asc(projects.code));
  const phaseRows = await db
    .select({ projectId: projectPhases.projectId })
    .from(projectPhases)
    .where(eq(projectPhases.tenantId, actor.tenantId));
  const counts = new Map<string, number>();
  for (const phase of phaseRows) {
    counts.set(phase.projectId, (counts.get(phase.projectId) ?? 0) + 1);
  }
  return rows.map((row) => ({ ...row, phaseCount: counts.get(row.id) ?? 0 }));
}

function canInitializeProjects(actor: Actor): boolean {
  return hasPermission(actor.role, "apqp:manage");
}

async function copyTemplateToProject(
  tx: DbExecutor,
  actor: Actor,
  projectId: string,
  templateId: string,
): Promise<{ phaseIds: string[]; phaseCount: number; deliverableCount: number }> {
  const phases = await tx
    .select({
      id: apqpTemplatePhases.id,
      sequence: apqpTemplatePhases.sequence,
      name: apqpTemplatePhases.name,
    })
    .from(apqpTemplatePhases)
    .where(
      and(
        eq(apqpTemplatePhases.templateId, templateId),
        eq(apqpTemplatePhases.tenantId, actor.tenantId),
      ),
    )
    .orderBy(asc(apqpTemplatePhases.sequence));
  if (phases.length !== 5) {
    throw new ServiceError("apqp_template_invalid", 400);
  }
  const phaseIds: string[] = [];
  let deliverableCount = 0;
  for (const phase of phases) {
    const phaseId = randomUUID();
    phaseIds.push(phaseId);
    await tx.insert(projectPhases).values({
      id: phaseId,
      tenantId: actor.tenantId,
      projectId,
      templatePhaseId: phase.id,
      sequence: phase.sequence,
      name: phase.name,
      status: phase.sequence === 1 ? "in_progress" : "planned",
    });
    const deliverables = await tx
      .select({
        id: apqpTemplateDeliverables.id,
        code: apqpTemplateDeliverables.code,
        title: apqpTemplateDeliverables.title,
        description: apqpTemplateDeliverables.description,
      })
      .from(apqpTemplateDeliverables)
      .where(
        and(
          eq(apqpTemplateDeliverables.tenantId, actor.tenantId),
          eq(apqpTemplateDeliverables.templatePhaseId, phase.id),
        ),
      )
      .orderBy(asc(apqpTemplateDeliverables.code));
    for (const deliverable of deliverables) {
      await tx.insert(projectDeliverables).values({
        id: randomUUID(),
        tenantId: actor.tenantId,
        projectId,
        phaseId,
        templateDeliverableId: deliverable.id,
        code: deliverable.code,
        title: deliverable.title,
        description: deliverable.description,
        status: "pending",
      });
      deliverableCount += 1;
    }
  }
  return { phaseIds, phaseCount: phases.length, deliverableCount };
}

export async function createProjectFromTemplate(
  db: DbExecutor,
  actor: Actor,
  input: CreateApqpProjectInput,
): Promise<{ id: string; code: string }> {
  assertPermission(actor, "apqp:manage");
  await assertSite(db, actor, input.siteId);
  const [template] = await db
    .select({
      id: apqpProjectTemplates.id,
      code: apqpProjectTemplates.code,
      version: apqpProjectTemplates.version,
    })
    .from(apqpProjectTemplates)
    .where(
      and(
        eq(apqpProjectTemplates.id, input.templateId),
        eq(apqpProjectTemplates.tenantId, actor.tenantId),
        eq(apqpProjectTemplates.isActive, true),
      ),
    )
    .limit(1);
  if (!template) {
    throw new ServiceError("invalid_apqp_template", 400);
  }

  const code = input.code.trim().toUpperCase();
  const existing = await db
    .select({ id: projects.id })
    .from(projects)
    .where(and(eq(projects.tenantId, actor.tenantId), eq(projects.code, code)))
    .limit(1);
  if (existing.length > 0) {
    throw new ServiceError("project_duplicate", 409);
  }

  const members = await validateTeamMemberships(db, actor, input.siteId, input.teamMembershipIds);
  const projectId = randomUUID();
  try {
    await db.transaction(async (tx) => {
      await tx.insert(projects).values({
        id: projectId,
        tenantId: actor.tenantId,
        siteId: input.siteId,
        apqpTemplateId: template.id,
        ownerUserId: actor.userId,
        code,
        name: input.name.trim(),
        status: "active",
      });
      await tx.insert(projectTeamMembers).values(
        members.map((member) => ({
          id: randomUUID(),
          tenantId: actor.tenantId,
          projectId,
          membershipId: member.id,
          assignedByUserId: actor.userId,
        })),
      );
      const copied = await copyTemplateToProject(tx, actor, projectId, template.id);
      await recordAudit(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        action: "apqp.project.created",
        entityType: "project",
        entityId: projectId,
        metadata: {
          code,
          templateId: template.id,
          templateCode: template.code,
          templateVersion: template.version,
          phaseCount: copied.phaseCount,
          deliverableCount: copied.deliverableCount,
          teamMemberCount: members.length,
          siteId: input.siteId,
        },
      });
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new ServiceError("project_duplicate", 409);
    }
    throw error;
  }
  return { id: projectId, code };
}

function projectDraftScope(actor: Actor) {
  if (actor.industrialAccess === false) throw new ServiceError("forbidden", 403);
  assertPermission(actor, "apqp:manage");
  return and(
    eq(apqpProjectDrafts.tenantId, actor.tenantId),
    eq(apqpProjectDrafts.ownerUserId, actor.userId),
    actor.siteId ? eq(apqpProjectDrafts.siteId, actor.siteId) : undefined,
  );
}

export async function listApqpProjectDrafts(db: DbExecutor, actor: Actor) {
  return db
    .select()
    .from(apqpProjectDrafts)
    .where(and(projectDraftScope(actor), isNull(apqpProjectDrafts.activatedProjectId)))
    .orderBy(desc(apqpProjectDrafts.updatedAt))
    .limit(50);
}

export async function listApqpDraftSites(db: DbExecutor, actor: Actor) {
  projectDraftScope(actor);
  return db
    .select({ id: sites.id, code: sites.code, name: sites.name })
    .from(sites)
    .where(activeProjectSiteScope(actor))
    .orderBy(asc(sites.code));
}

export async function getApqpProjectDraft(db: DbExecutor, actor: Actor, id: string) {
  const [row] = await db
    .select()
    .from(apqpProjectDrafts)
    .where(and(projectDraftScope(actor), eq(apqpProjectDrafts.id, id)))
    .limit(1);
  return row ?? null;
}

export async function saveApqpProjectDraft(db: DbExecutor, actor: Actor, raw: unknown) {
  const scope = projectDraftScope(actor);
  const input = saveApqpProjectDraftSchema.parse(raw);
  const siteId = input.siteId ?? actor.siteId;
  const { id, expectedRevision, name, notes } = input;
  return db.transaction(async (tx) => {
    if (siteId) await assertSite(tx, actor, siteId);
    if (input.templateId) {
      const [template] = await tx
        .select({ id: apqpProjectTemplates.id })
        .from(apqpProjectTemplates)
        .where(
          and(
            eq(apqpProjectTemplates.id, input.templateId),
            eq(apqpProjectTemplates.tenantId, actor.tenantId),
            eq(apqpProjectTemplates.isActive, true),
          ),
        );
      if (!template) throw new ServiceError("invalid_apqp_template", 400);
    }
    const values = {
      name,
      notes,
      siteId,
      code: input.code ?? null,
      templateId: input.templateId ?? null,
    };
    const [row] =
      id && expectedRevision !== undefined
        ? await tx
            .update(apqpProjectDrafts)
            .set({ ...values, revision: expectedRevision + 1, updatedAt: new Date() })
            .where(
              and(
                scope,
                eq(apqpProjectDrafts.id, id),
                eq(apqpProjectDrafts.revision, expectedRevision),
                isNull(apqpProjectDrafts.activatedProjectId),
              ),
            )
            .returning()
        : await tx
            .insert(apqpProjectDrafts)
            .values({
              ...values,
              id: randomUUID(),
              tenantId: actor.tenantId,
              ownerUserId: actor.userId,
            })
            .returning();
    if (!row) throw new ServiceError("apqp_draft_conflict", 409);
    await recordAudit(tx, {
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      action: id ? "apqp.draft.updated" : "apqp.draft.created",
      entityType: "apqp_project_draft",
      entityId: row.id,
      metadata: {
        revision: row.revision,
        siteId: row.siteId,
        templateId: row.templateId,
        code: row.code,
      },
    });
    return row;
  });
}

export async function activateApqpProjectDraft(db: DbExecutor, actor: Actor, raw: unknown) {
  const scope = projectDraftScope(actor);
  const { id, expectedRevision } = activateApqpProjectDraftSchema.parse(raw);
  return db.transaction(async (tx) => {
    const [draft] = await tx
      .select()
      .from(apqpProjectDrafts)
      .where(and(scope, eq(apqpProjectDrafts.id, id)))
      .for("update");
    if (!draft) throw new ServiceError("apqp_draft_conflict", 404);
    if (draft.activatedProjectId) return draft.activatedProjectId;
    if (draft.revision !== expectedRevision) throw new ServiceError("apqp_draft_conflict", 409);
    const data = createApqpProjectSchema.safeParse(draft);
    if (!data.success) throw new ServiceError("apqp_draft_incomplete", 400);
    const project = await createProjectFromTemplate(tx, actor, data.data);
    await tx
      .update(apqpProjectDrafts)
      .set({ activatedProjectId: project.id, updatedAt: new Date() })
      .where(and(scope, eq(apqpProjectDrafts.id, id)));
    await recordAudit(tx, {
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      action: "apqp.draft.activated",
      entityType: "apqp_project_draft",
      entityId: id,
      metadata: { projectId: project.id, revision: draft.revision },
    });
    return project.id;
  });
}

export async function initializeProjectFromTemplate(
  db: DbExecutor,
  actor: Actor,
  input: { projectId: string; templateId: string; teamMembershipIds: string[] },
): Promise<void> {
  assertPermission(actor, "apqp:manage");
  if (input.teamMembershipIds.length && (actor.role !== "admin_client" || actor.siteId !== null))
    throw new ServiceError("forbidden", 403);
  const project = await getProjectRow(db, actor, input.projectId);
  if (!project) {
    throw new ServiceError("invalid_project", 404);
  }
  if (project.apqpTemplateId) {
    throw new ServiceError("apqp_project_already_initialized", 409);
  }
  if (!project.siteId) {
    throw new ServiceError("apqp_project_site_required", 400);
  }
  const members = await validateTeamMemberships(db, actor, project.siteId, input.teamMembershipIds);
  const [template] = await db
    .select({
      id: apqpProjectTemplates.id,
      code: apqpProjectTemplates.code,
      version: apqpProjectTemplates.version,
    })
    .from(apqpProjectTemplates)
    .where(
      and(
        eq(apqpProjectTemplates.id, input.templateId),
        eq(apqpProjectTemplates.tenantId, actor.tenantId),
        eq(apqpProjectTemplates.isActive, true),
      ),
    )
    .limit(1);
  if (!template) {
    throw new ServiceError("invalid_apqp_template", 400);
  }

  await db.transaction(async (tx) => {
    const [updated] = await tx
      .update(projects)
      .set({ apqpTemplateId: template.id, ownerUserId: actor.userId })
      .where(
        and(
          eq(projects.id, project.id),
          eq(projects.tenantId, actor.tenantId),
          isNull(projects.apqpTemplateId),
        ),
      )
      .returning({ id: projects.id });
    if (!updated) {
      throw new ServiceError("apqp_project_already_initialized", 409);
    }
    await tx.insert(projectTeamMembers).values(
      members.map((member) => ({
        id: randomUUID(),
        tenantId: actor.tenantId,
        projectId: project.id,
        membershipId: member.id,
        assignedByUserId: actor.userId,
      })),
    );
    const copied = await copyTemplateToProject(tx, actor, project.id, template.id);
    await recordAudit(tx, {
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      action: "apqp.project.initialized",
      entityType: "project",
      entityId: project.id,
      metadata: {
        templateCode: template.code,
        templateVersion: template.version,
        phaseCount: copied.phaseCount,
        deliverableCount: copied.deliverableCount,
      },
    });
  });
}

export async function getApqpProject(
  db: DbExecutor,
  actor: Actor,
  projectId: string,
): Promise<ApqpProjectDetail | null> {
  const project = await getProjectRow(db, actor, projectId);
  if (!project) return null;
  if (!(await canReadProject(db, actor, project))) {
    throw new ServiceError("project_access_denied", 403);
  }

  const [summary, memberRows, phaseRows, reviewRows, characteristicRows] = await Promise.all([
    db
      .select({
        id: projects.id,
        code: projects.code,
        name: projects.name,
        status: projects.status,
        siteId: projects.siteId,
        siteCode: sites.code,
        siteName: sites.name,
        templateCode: apqpProjectTemplates.code,
        templateName: apqpProjectTemplates.name,
        templateVersion: apqpProjectTemplates.version,
        isNonNormative: apqpProjectTemplates.isDemo,
        ownerUserId: projects.ownerUserId,
        ownerName: users.displayName,
      })
      .from(projects)
      .leftJoin(sites, and(eq(sites.id, projects.siteId), eq(sites.tenantId, actor.tenantId)))
      .leftJoin(
        apqpProjectTemplates,
        and(
          eq(apqpProjectTemplates.id, projects.apqpTemplateId),
          eq(apqpProjectTemplates.tenantId, actor.tenantId),
        ),
      )
      .leftJoin(users, eq(users.id, projects.ownerUserId))
      .where(and(eq(projects.id, project.id), eq(projects.tenantId, actor.tenantId)))
      .limit(1),
    db
      .select({
        id: projectTeamMembers.id,
        membershipId: memberships.id,
        userId: users.id,
        displayName: users.displayName,
        email: users.email,
        role: memberships.role,
        jobTitle: sql<string | null>`${users.profile}->>'jobTitle'`,
        roleManaged: projectTeamMembers.roleManaged,
        siteId: memberships.siteId,
        siteName: sites.name,
      })
      .from(projectTeamMembers)
      .innerJoin(
        memberships,
        and(
          eq(memberships.id, projectTeamMembers.membershipId),
          eq(memberships.tenantId, actor.tenantId),
        ),
      )
      .innerJoin(users, eq(users.id, memberships.userId))
      .leftJoin(sites, and(eq(sites.id, memberships.siteId), eq(sites.tenantId, actor.tenantId)))
      .where(
        and(
          eq(projectTeamMembers.tenantId, actor.tenantId),
          eq(projectTeamMembers.projectId, project.id),
          or(
            eq(projectTeamMembers.roleManaged, false),
            sql`exists (
            select 1 from project_team_roles tr
            where tr.tenant_id = ${projectTeamMembers.tenantId}
              and tr.team_member_id = ${projectTeamMembers.id}
          )`,
          ),
        ),
      )
      .orderBy(asc(users.displayName)),
    db
      .select({
        id: projectPhases.id,
        sequence: projectPhases.sequence,
        name: projectPhases.name,
        status: projectPhases.status,
        plannedStartDate: projectPhases.plannedStartDate,
        dueDate: projectPhases.dueDate,
      })
      .from(projectPhases)
      .where(
        and(eq(projectPhases.tenantId, actor.tenantId), eq(projectPhases.projectId, project.id)),
      )
      .orderBy(asc(projectPhases.sequence)),
    db
      .select({
        id: projectGateReviews.id,
        phaseId: projectGateReviews.phaseId,
        decision: projectGateReviews.decision,
        comment: projectGateReviews.comment,
        checklistSnapshot: projectGateReviews.checklistSnapshot,
        actorUserId: projectGateReviews.actorUserId,
        actorName: users.displayName,
        actorRole: projectGateReviews.actorRole,
        signatureIntent: projectGateReviews.signatureIntent,
        reviewedAt: projectGateReviews.reviewedAt,
      })
      .from(projectGateReviews)
      .innerJoin(users, eq(users.id, projectGateReviews.actorUserId))
      .where(
        and(
          eq(projectGateReviews.tenantId, actor.tenantId),
          eq(projectGateReviews.projectId, project.id),
        ),
      )
      .orderBy(asc(projectGateReviews.reviewedAt), asc(projectGateReviews.id)),
    db
      .select({
        id: characteristics.id,
        code: characteristics.code,
        name: characteristics.name,
        classCode: characteristicClasses.code,
        customerSymbolCode: customerSymbols.code,
        productCode: products.code,
        revision: productRevisions.revision,
        productRevisionId: productRevisions.id,
      })
      .from(productRevisions)
      .innerJoin(
        products,
        and(eq(products.id, productRevisions.productId), eq(products.tenantId, actor.tenantId)),
      )
      .innerJoin(characteristics, eq(characteristics.productRevisionId, productRevisions.id))
      .innerJoin(characteristicClasses, eq(characteristicClasses.id, characteristics.classId))
      .leftJoin(
        customerSymbols,
        and(
          eq(customerSymbols.id, characteristics.customerSymbolId),
          eq(customerSymbols.tenantId, actor.tenantId),
        ),
      )
      .where(
        and(
          eq(productRevisions.tenantId, actor.tenantId),
          eq(productRevisions.projectId, project.id),
          eq(characteristics.tenantId, actor.tenantId),
          eq(characteristicClasses.tenantId, actor.tenantId),
        ),
      )
      .orderBy(asc(characteristics.code)),
  ]);
  const [summaryRow] = summary;
  if (!summaryRow) {
    return null;
  }
  const allDeliverables = await db
    .select({
      id: projectDeliverables.id,
      phaseId: projectDeliverables.phaseId,
      code: projectDeliverables.code,
      title: projectDeliverables.title,
      description: projectDeliverables.description,
      status: projectDeliverables.status,
      ownerUserId: projectDeliverables.ownerUserId,
      ownerName: users.displayName,
      dueDate: projectDeliverables.dueDate,
    })
    .from(projectDeliverables)
    .leftJoin(users, eq(users.id, projectDeliverables.ownerUserId))
    .where(
      and(
        eq(projectDeliverables.tenantId, actor.tenantId),
        eq(projectDeliverables.projectId, project.id),
      ),
    )
    .orderBy(asc(projectDeliverables.code));
  const lastDecisionByPhase = new Map<string, ProjectGateDecision>();
  for (const review of reviewRows) {
    lastDecisionByPhase.set(review.phaseId, review.decision);
  }
  const phases = phaseRows.map((phase) => ({
    ...phase,
    latestGateDecision: lastDecisionByPhase.get(phase.id) ?? null,
    deliverables: allDeliverables.filter((deliverable) => deliverable.phaseId === phase.id),
  }));
  const phaseSequenceById = new Map(phases.map((phase) => [phase.id, phase.sequence]));

  return {
    ...summaryRow,
    phaseCount: phaseRows.length,
    teamMembers: memberRows,
    phases,
    gateReviews: reviewRows.map((review) => ({
      ...review,
      phaseSequence: phaseSequenceById.get(review.phaseId) ?? 0,
    })),
    characteristics: characteristicRows,
  };
}

export async function listProjectDeliverableDependencies(
  db: DbExecutor,
  actor: Actor,
  projectId: string,
) {
  await assertProjectRead(db, actor, projectId);
  return db
    .select({
      predecessorId: apqpDeliverableDependencies.predecessorId,
      successorId: apqpDeliverableDependencies.successorId,
    })
    .from(apqpDeliverableDependencies)
    .where(
      and(
        eq(apqpDeliverableDependencies.tenantId, actor.tenantId),
        eq(apqpDeliverableDependencies.projectId, projectId),
      ),
    );
}

export async function changeProjectDeliverableDependency(
  db: DbExecutor,
  actor: Actor,
  raw: unknown,
) {
  const { projectId, predecessorId, successorId, operation } =
    projectDeliverableDependencySchema.parse(raw);
  if (predecessorId === successorId) throw new ServiceError("apqp_dependency_cycle", 409);
  await db.transaction(async (tx) => {
    const project = await assertProjectManage(tx, actor, projectId);
    const [locked] = await tx
      .select({ status: projects.status })
      .from(projects)
      .where(and(eq(projects.tenantId, actor.tenantId), eq(projects.id, project.id)))
      .for("update");
    if (locked?.status !== "active") throw new ServiceError("invalid_project", 409);
    const parts = await tx
      .select({ id: projectDeliverables.id })
      .from(projectDeliverables)
      .where(
        and(
          eq(projectDeliverables.tenantId, actor.tenantId),
          eq(projectDeliverables.projectId, project.id),
          inArray(projectDeliverables.id, [predecessorId, successorId]),
        ),
      );
    if (parts.length !== 2) throw new ServiceError("invalid_project_deliverable", 404);
    const scope = and(
      eq(apqpDeliverableDependencies.tenantId, actor.tenantId),
      eq(apqpDeliverableDependencies.projectId, project.id),
    );
    const identity = {
      tenantId: actor.tenantId,
      projectId: project.id,
      predecessorId,
      successorId,
    };
    if (operation === "add") {
      const links = await tx.select().from(apqpDeliverableDependencies).where(scope);
      const successors = new Map<string, string[]>();
      for (const edge of links) {
        const children = successors.get(edge.predecessorId) ?? [];
        children.push(edge.successorId);
        successors.set(edge.predecessorId, children);
      }
      if (successors.get(predecessorId)?.includes(successorId)) return;
      const frontier = [successorId],
        visited = new Set<string>();
      for (const next of frontier) {
        if (next === predecessorId) throw new ServiceError("apqp_dependency_cycle", 409);
        if (visited.has(next)) continue;
        visited.add(next);
        frontier.push(...(successors.get(next) ?? []));
      }
      await tx.insert(apqpDeliverableDependencies).values(identity);
    } else {
      const [removed] = await tx
        .delete(apqpDeliverableDependencies)
        .where(
          and(
            scope,
            eq(apqpDeliverableDependencies.predecessorId, predecessorId),
            eq(apqpDeliverableDependencies.successorId, successorId),
          ),
        )
        .returning({ predecessorId: apqpDeliverableDependencies.predecessorId });
      if (!removed) return;
    }
    await recordAudit(tx, {
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      action: `apqp.dependency.${operation}`,
      entityType: "project_deliverable",
      entityId: successorId,
      metadata: identity,
    });
  });
}

export async function updateProjectDeliverable(
  db: DbExecutor,
  actor: Actor,
  input: ProjectDeliverableUpdateInput,
): Promise<void> {
  const project = await assertProjectManage(db, actor, input.projectId);
  let ownerUserId: string | null = null;
  if (input.assigneeMembershipId) {
    const [member] = await db
      .select({ userId: memberships.userId, id: projectTeamMembers.id })
      .from(projectTeamMembers)
      .innerJoin(memberships, eq(memberships.id, projectTeamMembers.membershipId))
      .where(
        and(
          eq(projectTeamMembers.tenantId, actor.tenantId),
          eq(projectTeamMembers.projectId, project.id),
          eq(projectTeamMembers.membershipId, input.assigneeMembershipId),
          eq(memberships.tenantId, actor.tenantId),
          inArray(memberships.role, [...ASSIGNABLE_ROLES]),
        ),
      )
      .limit(1);
    if (!member) {
      throw new ServiceError("invalid_project_member", 400);
    }
    ownerUserId = member.userId;
  }
  const [deliverable] = await db
    .select({
      id: projectDeliverables.id,
      phaseId: projectDeliverables.phaseId,
      status: projectDeliverables.status,
      dueDate: projectDeliverables.dueDate,
      ownerUserId: projectDeliverables.ownerUserId,
    })
    .from(projectDeliverables)
    .where(
      and(
        eq(projectDeliverables.id, input.deliverableId),
        eq(projectDeliverables.projectId, project.id),
        eq(projectDeliverables.tenantId, actor.tenantId),
      ),
    )
    .limit(1);
  if (!deliverable || deliverable.phaseId !== input.phaseId) {
    throw new ServiceError("invalid_project_deliverable", 404);
  }

  await withAudit(
    db,
    async (tx) => {
      await tx
        .update(projectDeliverables)
        .set({ status: input.status, ownerUserId, dueDate: input.dueDate, updatedAt: new Date() })
        .where(eq(projectDeliverables.id, deliverable.id));
    },
    {
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      action: "apqp.deliverable.updated",
      entityType: "project_deliverable",
      entityId: deliverable.id,
      metadata: {
        projectId: project.id,
        phaseId: input.phaseId,
        status: input.status,
        previousStatus: deliverable.status,
        ownerUserId,
        previousOwnerUserId: deliverable.ownerUserId,
        dueDate: input.dueDate,
        previousDueDate: deliverable.dueDate,
        comment: input.comment.trim(),
      },
    },
  );
}

export async function setProjectPhaseStatus(
  db: DbExecutor,
  actor: Actor,
  input: ProjectPhaseStatusInput,
): Promise<void> {
  const project = await assertProjectManage(db, actor, input.projectId);
  const [phase] = await db
    .select({
      id: projectPhases.id,
      sequence: projectPhases.sequence,
      status: projectPhases.status,
    })
    .from(projectPhases)
    .where(
      and(
        eq(projectPhases.id, input.phaseId),
        eq(projectPhases.projectId, project.id),
        eq(projectPhases.tenantId, actor.tenantId),
      ),
    )
    .limit(1);
  if (!phase) {
    throw new ServiceError("invalid_project_phase", 404);
  }

  if (input.status === "in_progress") {
    if (phase.status !== "planned") {
      throw new ServiceError("apqp_phase_invalid_transition", 409);
    }
    if (phase.sequence > 1) {
      const [previous] = await db
        .select({ id: projectPhases.id, status: projectPhases.status })
        .from(projectPhases)
        .where(
          and(
            eq(projectPhases.projectId, project.id),
            eq(projectPhases.tenantId, actor.tenantId),
            eq(projectPhases.sequence, phase.sequence - 1),
          ),
        )
        .limit(1);
      if (previous?.status !== "complete") {
        throw new ServiceError("apqp_previous_phase_incomplete", 409);
      }
      const [latestReview] = await db
        .select({ decision: projectGateReviews.decision })
        .from(projectGateReviews)
        .where(
          and(
            eq(projectGateReviews.projectId, project.id),
            eq(projectGateReviews.phaseId, previous.id),
            eq(projectGateReviews.tenantId, actor.tenantId),
          ),
        )
        .orderBy(desc(projectGateReviews.reviewedAt), desc(projectGateReviews.id))
        .limit(1);
      if (!latestReview) {
        throw new ServiceError("apqp_gate_review_required", 409);
      }
      if (latestReview.decision === "stop") {
        throw new ServiceError("project_gate_stopped", 409);
      }
    }
  } else if (input.status === "complete" && phase.status !== "in_progress") {
    throw new ServiceError("apqp_phase_invalid_transition", 409);
  }

  await withAudit(
    db,
    async (tx) => {
      await tx
        .update(projectPhases)
        .set({ status: input.status, updatedAt: new Date() })
        .where(eq(projectPhases.id, phase.id));
    },
    {
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      action: "apqp.phase.status_changed",
      entityType: "project_phase",
      entityId: phase.id,
      metadata: {
        projectId: project.id,
        sequence: phase.sequence,
        fromStatus: phase.status,
        toStatus: input.status,
        comment: input.comment.trim(),
      },
    },
  );
}

export async function updateProjectPhaseSchedule(
  db: DbExecutor,
  actor: Actor,
  input: ProjectPhaseScheduleInput,
): Promise<void> {
  const project = await assertProjectManage(db, actor, input.projectId);
  if (input.plannedStartDate && input.dueDate && input.plannedStartDate > input.dueDate) {
    throw new ServiceError("apqp_schedule_invalid", 400);
  }
  const [phase] = await db
    .select({
      id: projectPhases.id,
      plannedStartDate: projectPhases.plannedStartDate,
      dueDate: projectPhases.dueDate,
    })
    .from(projectPhases)
    .where(
      and(
        eq(projectPhases.id, input.phaseId),
        eq(projectPhases.projectId, project.id),
        eq(projectPhases.tenantId, actor.tenantId),
      ),
    )
    .limit(1);
  if (!phase) {
    throw new ServiceError("invalid_project_phase", 404);
  }
  await withAudit(
    db,
    async (tx) => {
      await tx
        .update(projectPhases)
        .set({
          plannedStartDate: input.plannedStartDate,
          dueDate: input.dueDate,
          updatedAt: new Date(),
        })
        .where(eq(projectPhases.id, phase.id));
    },
    {
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      action: "apqp.phase.schedule_updated",
      entityType: "project_phase",
      entityId: phase.id,
      metadata: {
        projectId: project.id,
        plannedStartDate: input.plannedStartDate,
        previousPlannedStartDate: phase.plannedStartDate,
        dueDate: input.dueDate,
        previousDueDate: phase.dueDate,
        comment: input.comment.trim(),
      },
    },
  );
}

export async function recordProjectGateReview(
  db: DbExecutor,
  actor: Actor,
  input: ProjectGateReviewInput,
): Promise<void> {
  assertPermission(actor, "apqp:manage");
  const project = await assertProjectManage(db, actor, input.projectId);
  if (actor.role !== "project_manager" && actor.role !== "admin_client") {
    throw new ServiceError("forbidden", 403);
  }
  if (!input.confirmed) {
    throw new ServiceError("apqp_gate_confirmation_required", 400);
  }
  const [phase] = await db
    .select({
      id: projectPhases.id,
      status: projectPhases.status,
      sequence: projectPhases.sequence,
    })
    .from(projectPhases)
    .where(
      and(
        eq(projectPhases.id, input.phaseId),
        eq(projectPhases.projectId, project.id),
        eq(projectPhases.tenantId, actor.tenantId),
      ),
    )
    .limit(1);
  if (!phase) {
    throw new ServiceError("invalid_project_phase", 404);
  }
  if (phase.status !== "complete") {
    throw new ServiceError("apqp_gate_phase_incomplete", 409);
  }

  await db.transaction(async (tx) => {
    const checklist = await tx
      .select({
        deliverableId: projectDeliverables.id,
        code: projectDeliverables.code,
        title: projectDeliverables.title,
        status: projectDeliverables.status,
        ownerUserId: projectDeliverables.ownerUserId,
        dueDate: projectDeliverables.dueDate,
      })
      .from(projectDeliverables)
      .where(
        and(
          eq(projectDeliverables.projectId, project.id),
          eq(projectDeliverables.phaseId, phase.id),
          eq(projectDeliverables.tenantId, actor.tenantId),
        ),
      )
      .orderBy(asc(projectDeliverables.code));
    const reviewId = randomUUID();
    await tx.insert(projectGateReviews).values({
      id: reviewId,
      tenantId: actor.tenantId,
      projectId: project.id,
      phaseId: phase.id,
      decision: input.decision,
      comment: input.comment.trim(),
      checklistSnapshot: checklist,
      actorUserId: actor.userId,
      actorRole: actor.role,
      signatureIntent: SIGNATURE_INTENT,
    });
    await recordAudit(tx, {
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      action: "apqp.gate_review.recorded",
      entityType: "project_gate_review",
      entityId: reviewId,
      metadata: {
        projectId: project.id,
        phaseId: phase.id,
        sequence: phase.sequence,
        decision: input.decision,
        comment: input.comment.trim(),
        signatureIntent: SIGNATURE_INTENT,
        checklistCount: checklist.length,
      },
    });
  });
}
