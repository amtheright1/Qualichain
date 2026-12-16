import {
  memberships,
  projects,
  projectTeamMembers,
  projectTeamRoles,
  sites,
  tenantRoles,
  tenants,
  users,
} from "@qualichain/db/schema";
import type { Permission } from "@qualichain/domain";
import { and, eq, isNull, or } from "drizzle-orm";
import type { Actor, DbExecutor } from "./services";

export async function projectRoleGrants(db: DbExecutor, actor: Actor, projectId?: string) {
  return db
    .select({
      projectId: projects.id,
      projectName: projects.name,
      roleId: tenantRoles.id,
      roleName: tenantRoles.name,
      permissions: tenantRoles.permissions,
    })
    .from(projectTeamRoles)
    .innerJoin(
      tenantRoles,
      and(
        eq(tenantRoles.tenantId, projectTeamRoles.tenantId),
        eq(tenantRoles.id, projectTeamRoles.roleId),
      ),
    )
    .innerJoin(
      projectTeamMembers,
      and(
        eq(projectTeamMembers.tenantId, projectTeamRoles.tenantId),
        eq(projectTeamMembers.id, projectTeamRoles.teamMemberId),
      ),
    )
    .innerJoin(
      projects,
      and(
        eq(projects.tenantId, projectTeamMembers.tenantId),
        eq(projects.id, projectTeamMembers.projectId),
      ),
    )
    .innerJoin(
      memberships,
      and(
        eq(memberships.tenantId, projectTeamMembers.tenantId),
        eq(memberships.id, projectTeamMembers.membershipId),
      ),
    )
    .leftJoin(sites, and(eq(sites.tenantId, projects.tenantId), eq(sites.id, projects.siteId)))
    .innerJoin(users, eq(users.id, memberships.userId))
    .innerJoin(tenants, eq(tenants.id, projects.tenantId))
    .where(
      and(
        eq(projectTeamRoles.tenantId, actor.tenantId),
        eq(tenants.status, "active"),
        eq(tenantRoles.status, "active"),
        eq(tenantRoles.scope, "project"),
        eq(memberships.userId, actor.userId),
        eq(users.isActive, true),
        eq(users.platformAdmin, false),
        eq(memberships.status, "active"),
        eq(memberships.scopeEnabled, true),
        eq(memberships.industrialAccess, true),
        or(isNull(memberships.siteId), eq(memberships.siteId, projects.siteId)),
        or(isNull(projects.siteId), eq(sites.status, "active")),
        ...(actor.siteId ? [eq(projects.siteId, actor.siteId)] : []),
        ...(projectId ? [eq(projects.id, projectId)] : []),
      ),
    );
}

export async function scopedProjectIds(
  db: DbExecutor,
  actor: Actor,
  permission: Permission,
  projectId?: string,
) {
  const grants = await projectRoleGrants(db, actor, projectId);
  return [
    ...new Set(
      grants
        .filter((grant) => grant.permissions.includes(permission))
        .map((grant) => grant.projectId),
    ),
  ];
}
