import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import path from "node:path";
import type { Database } from "@qualichain/db/client";
import {
  type AccessStatus,
  memberships,
  type OrganizationProfile,
  type PersonProfile,
  projects,
  projectTeamMembers,
  projectTeamRoles,
  sites,
  tenantRoles,
  tenants,
  users,
} from "@qualichain/db/schema";
import {
  ORGANIZATION_PERMISSION_GROUP,
  type Permission,
  PROJECT_PERMISSION_GROUPS,
} from "@qualichain/domain";
import type { IndustrialSiteInput } from "@qualichain/validation";
import { and, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { lockActiveTenant } from "./account-governance";
import { projectRoleGrants } from "./project-role-access";
import {
  type Actor,
  assertPermission,
  type DbExecutor,
  isUniqueViolation,
  recordAudit,
  ServiceError,
} from "./services";

export function assertTenantAdmin(actor: Actor) {
  assertPermission(actor, "tenant:manage");
  if (actor.siteId) throw new ServiceError("forbidden", 403);
}

export async function readOrganization(db: Database, actor: Actor) {
  assertPermission(actor, "tenant:read");
  const [row] = await db.select().from(tenants).where(eq(tenants.id, actor.tenantId)).limit(1);
  if (row?.status !== "active") throw new ServiceError("forbidden", 403);
  return row;
}

export async function updateOrganization(
  db: Database,
  actor: Actor,
  change: { name?: string; profile?: OrganizationProfile; logo?: string | null; step?: number },
) {
  assertTenantAdmin(actor);
  return db.transaction(async (tx) => {
    const before = await lockActiveTenant(tx, actor.tenantId);
    if (change.step && change.step > before.onboardingStep) throw new ServiceError("invalid_input");
    const values = {
      name: change.name ?? before.name,
      profile: { ...before.profile, ...change.profile },
      logo: change.logo === undefined ? before.logo : change.logo,
      onboardingStep:
        change.step === before.onboardingStep ? before.onboardingStep + 1 : before.onboardingStep,
    };
    await tx.update(tenants).set(values).where(eq(tenants.id, actor.tenantId));
    await recordAudit(tx, {
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      entityType: "tenant",
      entityId: actor.tenantId,
      action: change.logo === undefined ? "tenant.settings_updated" : "tenant.logo_updated",
      metadata: {
        before: {
          name: before.name,
          profile: before.profile,
          logo: !!before.logo,
          step: before.onboardingStep,
        },
        after: {
          name: values.name,
          profile: values.profile,
          logo: !!values.logo,
          step: values.onboardingStep,
        },
      },
    });
  });
}

export async function advanceOnboarding(db: Database, actor: Actor, step: number) {
  assertTenantAdmin(actor);
  if (step < 4 || step > 7) throw new ServiceError("invalid_input");
  return db.transaction(async (tx) => {
    const tenant = await lockActiveTenant(tx, actor.tenantId);
    if (step > tenant.onboardingStep) throw new ServiceError("invalid_input");
    if (step < tenant.onboardingStep) return;
    if (step === 4 || step === 7) {
      const [site] = await tx
        .select({ id: sites.id })
        .from(sites)
        .where(and(eq(sites.tenantId, actor.tenantId), eq(sites.status, "active")))
        .limit(1);
      if (!site) throw new ServiceError("onboarding_sites");
    }
    await tx
      .update(tenants)
      .set({ onboardingStep: step + 1 })
      .where(eq(tenants.id, actor.tenantId));
    await recordAudit(tx, {
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      entityType: "tenant",
      entityId: actor.tenantId,
      action: step === 7 ? "tenant.onboarding_completed" : "tenant.onboarding_advanced",
      metadata: { before: step, after: step + 1 },
    });
  });
}

type ImageDecoder = (
  input: Buffer,
  options: { failOn: "warning"; limitInputPixels: number },
) => {
  resize(
    width: number,
    height: number,
    options: { fit: "inside"; withoutEnlargement: boolean },
  ): {
    png(): { toBuffer(): Promise<Buffer> };
  };
};

export async function sanitizeImage(value: FormDataEntryValue | null): Promise<string | undefined> {
  if (!(value instanceof File) || !value.size) return undefined;
  if (
    value.size > 2 * 1024 * 1024 ||
    !["image/png", "image/jpeg", "image/webp"].includes(value.type)
  ) {
    throw new ServiceError("logo_invalid");
  }
  const input = Buffer.from(await value.arrayBuffer());
  const png = input.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const jpeg = input[0] === 255 && input[1] === 216 && input[2] === 255;
  const webp =
    input.toString("ascii", 0, 4) === "RIFF" && input.toString("ascii", 8, 12) === "WEBP";
  if (
    !(png && value.type === "image/png") &&
    !(jpeg && value.type === "image/jpeg") &&
    !(webp && value.type === "image/webp")
  ) {
    throw new ServiceError("logo_invalid");
  }
  try {
    // Use the decoder already installed for Next.js image optimization.
    const require = createRequire(`${process.cwd()}/package.json`);
    const appRequire = createRequire(path.join(process.cwd(), "apps", "web", "package.json"));
    let nextPackage: string;
    try {
      nextPackage = require.resolve("next/package.json");
    } catch {
      nextPackage = appRequire.resolve("next/package.json");
    }
    const nextRequire = createRequire(nextPackage);
    const sharp = nextRequire("sharp") as ImageDecoder;
    const sanitized = await sharp(input, { failOn: "warning", limitInputPixels: 4_000_000 })
      .resize(256, 256, { fit: "inside", withoutEnlargement: true })
      .png()
      .toBuffer();
    return `data:image/png;base64,${sanitized.toString("base64")}`;
  } catch {
    throw new ServiceError("logo_invalid");
  }
}

export async function listSiteManagers(db: DbExecutor, actor: Actor) {
  assertTenantAdmin(actor);
  return db
    .select({ id: users.id, name: users.displayName, siteId: memberships.siteId })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(
      and(
        eq(memberships.tenantId, actor.tenantId),
        eq(memberships.status, "active"),
        eq(memberships.scopeEnabled, true),
        eq(memberships.industrialAccess, true),
        eq(users.isActive, true),
        eq(users.platformAdmin, false),
      ),
    );
}

export async function saveIndustrialSite(db: Database, actor: Actor, data: IndustrialSiteInput) {
  assertTenantAdmin(actor);
  const { id, name, code, status, ...profile } = data;
  try {
    await db.transaction(async (tx) => {
      await lockActiveTenant(tx, actor.tenantId);
      const siteId = id ?? randomUUID();
      if (profile.managerUserId) {
        const eligible = await listSiteManagers(tx, actor);
        if (
          !eligible.some(
            (entry) =>
              entry.id === profile.managerUserId &&
              (entry.siteId === null || entry.siteId === siteId),
          )
        )
          throw new ServiceError("invalid_site");
      }
      let before: { code: string; name: string; status: string; profile: unknown } | undefined;
      if (id) {
        [before] = await tx
          .select()
          .from(sites)
          .where(and(eq(sites.id, id), eq(sites.tenantId, actor.tenantId)))
          .for("update");
        if (!before || (before.status === "archived" && status !== "archived"))
          throw new ServiceError("invalid_site");
        await tx
          .update(sites)
          .set({ code, name, status, profile })
          .where(and(eq(sites.id, id), eq(sites.tenantId, actor.tenantId)));
      } else {
        if (status !== "active") throw new ServiceError("invalid_input");
        await tx
          .insert(sites)
          .values({ id: siteId, tenantId: actor.tenantId, name, code, profile });
      }
      await recordAudit(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        action: id ? "site.updated" : "site.created",
        entityType: "site",
        entityId: siteId,
        metadata: {
          before: before
            ? {
                code: before.code,
                name: before.name,
                status: before.status,
                profile: before.profile,
              }
            : null,
          after: { code, name, status, profile },
        },
      });
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw new ServiceError("site_duplicate", 409);
    throw error;
  }
}

export async function savePerson(
  db: Database,
  userId: string,
  profile: PersonProfile,
  locale: "fr" | "en",
) {
  return db.transaction(async (tx) => {
    const [before] = await tx.select().from(users).where(eq(users.id, userId)).for("update");
    if (!before?.isActive) throw new ServiceError("forbidden", 403);
    const value = { ...before.profile, ...profile };
    await tx
      .update(users)
      .set({
        profile: value,
        displayName: `${value.firstName} ${value.lastName}`,
        locale,
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId));
    await recordAudit(tx, {
      tenantId: null,
      actorUserId: userId,
      action: "user.profile_updated",
      entityType: "user",
      entityId: userId,
    });
  });
}

export async function setCollaboratorAccess(
  db: Database,
  actor: Actor,
  userId: string,
  status: AccessStatus,
  reason: string,
) {
  assertTenantAdmin(actor);
  if (!reason || reason.length > 500) throw new ServiceError("invalid_input");
  await db.transaction(async (tx) => {
    await lockActiveTenant(tx, actor.tenantId);
    const previous = await tx
      .select()
      .from(memberships)
      .where(and(eq(memberships.tenantId, actor.tenantId), eq(memberships.userId, userId)));
    if (!previous.length || previous.every((row) => row.status === status))
      throw new ServiceError("invalid_input");
    if (
      status !== "active" &&
      previous.some((row) => row.role === "admin_client" && row.status === "active")
    ) {
      const [otherAdmin] = await tx
        .select({ id: memberships.id })
        .from(memberships)
        .innerJoin(users, eq(users.id, memberships.userId))
        .where(
          and(
            eq(memberships.tenantId, actor.tenantId),
            eq(memberships.role, "admin_client"),
            eq(memberships.status, "active"),
            isNull(memberships.siteId),
            eq(users.isActive, true),
            eq(users.emailVerified, true),
            sql`${memberships.userId} <> ${userId}`,
          ),
        )
        .limit(1);
      if (!otherAdmin) throw new ServiceError("last_admin", 409);
    }
    await tx
      .update(memberships)
      .set({ status, accessChangedAt: new Date() })
      .where(and(eq(memberships.tenantId, actor.tenantId), eq(memberships.userId, userId)));
    await recordAudit(tx, {
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      action: "membership.status_changed",
      entityType: "user",
      entityId: userId,
      metadata: { before: previous.map((row) => row.status), after: status, reason },
    });
  });
}

export async function setCollaboratorSites(
  db: Database,
  actor: Actor,
  userId: string,
  siteIds: string[],
  siteScope = siteIds.length ? "selected" : "all",
) {
  assertTenantAdmin(actor);
  const requested = [...new Set(siteIds)];
  if (requested.length > 50 || (siteScope === "selected") !== requested.length > 0)
    throw new ServiceError("invalid_input");
  await db.transaction(async (tx) => {
    await lockActiveTenant(tx, actor.tenantId);
    const rows = await tx
      .select()
      .from(memberships)
      .where(and(eq(memberships.tenantId, actor.tenantId), eq(memberships.userId, userId)));
    if (!rows.length || rows.some((row) => row.role !== "collaborator"))
      throw new ServiceError("forbidden", 403);
    if (requested.length) {
      const valid = await tx
        .select({ id: sites.id })
        .from(sites)
        .where(
          and(
            eq(sites.tenantId, actor.tenantId),
            eq(sites.status, "active"),
            inArray(sites.id, requested),
          ),
        );
      if (valid.length !== requested.length) throw new ServiceError("invalid_site");
    }
    const scope = requested.length ? requested : [null];
    const obsolete = rows.filter((row) => !scope.some((site) => site === row.siteId));
    if (obsolete.length) {
      await tx
        .update(memberships)
        .set({ scopeEnabled: false, accessChangedAt: new Date() })
        .where(
          inArray(
            memberships.id,
            obsolete.map((row) => row.id),
          ),
        );
    }
    for (const siteId of scope) {
      const row = rows.find((candidate) => candidate.siteId === siteId);
      if (row && (!row.scopeEnabled || row.industrialAccess !== (siteScope !== "none"))) {
        await tx
          .update(memberships)
          .set({
            scopeEnabled: true,
            industrialAccess: siteScope !== "none",
            accessChangedAt: new Date(),
          })
          .where(eq(memberships.id, row.id));
      } else if (!row) {
        await tx.insert(memberships).values({
          id: randomUUID(),
          tenantId: actor.tenantId,
          userId,
          siteId,
          role: "collaborator",
          industrialAccess: siteScope !== "none",
          status: rows.some((entry) => entry.status === "active") ? "active" : "suspended",
        });
      }
    }
    await recordAudit(tx, {
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      action: "membership.sites_changed",
      entityType: "user",
      entityId: userId,
      metadata: { before: rows.map((row) => row.siteId), after: scope, siteScope },
    });
  });
}

export async function setOrganizationRole(
  db: Database,
  actor: Actor,
  userId: string,
  roleId: string | null,
) {
  assertTenantAdmin(actor);
  await db.transaction(async (tx) => {
    await lockActiveTenant(tx, actor.tenantId);
    const scope = and(
      eq(memberships.tenantId, actor.tenantId),
      eq(memberships.userId, userId),
      inArray(memberships.role, ["collaborator", "admin_client"]),
      eq(memberships.status, "active"),
      eq(memberships.scopeEnabled, true),
      isNull(memberships.siteId),
    );
    const [member] = await tx.select().from(memberships).where(scope).for("update");
    if (!member) throw new ServiceError("forbidden", 403);
    if (roleId) {
      const [role] = await tx
        .select({ id: tenantRoles.id })
        .from(tenantRoles)
        .where(
          and(
            eq(tenantRoles.tenantId, actor.tenantId),
            eq(tenantRoles.id, roleId),
            eq(tenantRoles.scope, "organization"),
            eq(tenantRoles.status, "active"),
          ),
        );
      if (!role) throw new ServiceError("invalid_input");
    }
    if (member.organizationRoleId === roleId) return;
    await tx.update(memberships).set({ organizationRoleId: roleId }).where(scope);
    await recordAudit(tx, {
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      entityType: "user",
      entityId: userId,
      action: "membership.organization_role_changed",
      metadata: { before: member.organizationRoleId, after: roleId, outcome: "applied" },
    });
  });
}

export async function saveTenantRole(
  db: Database,
  actor: Actor,
  input: {
    id?: string;
    name: string;
    description: string;
    permissions: string[];
    status: "active" | "inactive" | "archived";
    scope?: "organization" | "project";
  },
) {
  assertTenantAdmin(actor);
  const scope = input.scope ?? "project";
  const requested = new Set(input.permissions);
  const capabilities = (
    scope === "project" ? PROJECT_PERMISSION_GROUPS : [ORGANIZATION_PERMISSION_GROUP]
  ).flatMap((group) => group.capabilities);
  const selected = capabilities.filter(({ permission }) => requested.has(permission));
  const permissions = selected.map(({ permission }) => permission);
  if (
    permissions.length !== requested.size ||
    selected.some(({ requires }) => requires?.some((dependency) => !requested.has(dependency)))
  )
    throw new ServiceError("invalid_input");
  await db.transaction(async (tx) => {
    await lockActiveTenant(tx, actor.tenantId);
    const id = input.id ?? randomUUID();
    const values = {
      name: input.name,
      description: input.description,
      permissions,
      status: input.status,
      scope,
    };
    if (input.id) {
      const [before] = await tx
        .select()
        .from(tenantRoles)
        .where(and(eq(tenantRoles.id, id), eq(tenantRoles.tenantId, actor.tenantId)))
        .for("update");
      if (!before || before.status === "archived" || before.scope !== scope)
        throw new ServiceError("invalid_input");
      await tx
        .update(tenantRoles)
        .set(values)
        .where(and(eq(tenantRoles.id, id), eq(tenantRoles.tenantId, actor.tenantId)));
      await recordAudit(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        action: "role.updated",
        entityType: "role",
        entityId: id,
        metadata: { before, after: values },
      });
    } else {
      await tx.insert(tenantRoles).values({ ...values, id, tenantId: actor.tenantId });
      await recordAudit(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        action: "role.created",
        entityType: "role",
        entityId: id,
        metadata: values,
      });
    }
  });
}

export async function projectTeamDelegation(db: DbExecutor, actor: Actor, projectId: string) {
  if (actor.role === "admin_client" && actor.siteId === null)
    return { administrator: true, permissions: new Set<Permission>() };
  const grants = await projectRoleGrants(db, actor, projectId);
  const permissions = new Set(grants.flatMap((grant) => grant.permissions));
  return permissions.has("project:team_manage") && permissions.has("apqp:read")
    ? { administrator: false, permissions }
    : null;
}

export function canDelegateProjectRole(
  delegation: NonNullable<Awaited<ReturnType<typeof projectTeamDelegation>>>,
  role: { permissions: readonly Permission[] },
) {
  return (
    delegation.administrator ||
    role.permissions.every(
      (permission) =>
        permission !== "project:team_manage" && delegation.permissions.has(permission),
    )
  );
}

export async function protectedProjectTeamUsers(
  db: DbExecutor,
  tenantId: string,
  projectId: string,
  ownerUserId: string | null,
): Promise<Set<string>> {
  const [administrators, assigned] = await Promise.all([
    db
      .select({ userId: memberships.userId })
      .from(memberships)
      .where(
        and(
          eq(memberships.tenantId, tenantId),
          eq(memberships.role, "admin_client"),
          eq(memberships.status, "active"),
        ),
      ),
    db
      .select({ userId: memberships.userId, permissions: tenantRoles.permissions })
      .from(projectTeamRoles)
      .innerJoin(
        projectTeamMembers,
        and(
          eq(projectTeamMembers.id, projectTeamRoles.teamMemberId),
          eq(projectTeamMembers.tenantId, projectTeamRoles.tenantId),
        ),
      )
      .innerJoin(
        memberships,
        and(
          eq(memberships.id, projectTeamMembers.membershipId),
          eq(memberships.tenantId, projectTeamMembers.tenantId),
        ),
      )
      .innerJoin(
        tenantRoles,
        and(
          eq(tenantRoles.id, projectTeamRoles.roleId),
          eq(tenantRoles.tenantId, projectTeamRoles.tenantId),
        ),
      )
      .where(
        and(eq(projectTeamRoles.tenantId, tenantId), eq(projectTeamMembers.projectId, projectId)),
      ),
  ]);
  return new Set([
    ...(ownerUserId ? [ownerUserId] : []),
    ...administrators.map(({ userId }) => userId),
    ...assigned
      .filter(({ permissions }) => permissions.includes("project:team_manage"))
      .map(({ userId }) => userId),
  ]);
}

export async function assignScopedProjectRole(
  db: Database,
  actor: Actor,
  projectId: string,
  membershipId: string,
  roleId: string | null,
  remove: boolean,
  replaceRoleId?: string,
  designateLead = false,
) {
  return db.transaction(async (tx) => {
    const tenant = await lockActiveTenant(tx, actor.tenantId);
    const delegation = await projectTeamDelegation(tx, actor, projectId);
    if (!delegation) throw new ServiceError("forbidden", 403);
    if (designateLead && !delegation.administrator) throw new ServiceError("forbidden", 403);
    if ((!remove && !roleId) || (replaceRoleId && (remove || replaceRoleId === roleId)))
      throw new ServiceError("invalid_input");
    const [project] = await tx
      .select()
      .from(projects)
      .where(and(eq(projects.id, projectId), eq(projects.tenantId, actor.tenantId)))
      .limit(1);
    const [role] = roleId
      ? await tx
          .select()
          .from(tenantRoles)
          .where(and(eq(tenantRoles.id, roleId), eq(tenantRoles.tenantId, actor.tenantId)))
          .limit(1)
      : [];
    if (!project || (roleId && role?.scope !== "project") || (!remove && role?.status !== "active"))
      throw new ServiceError("invalid_input");
    if (
      designateLead &&
      (remove || replaceRoleId || !role?.permissions.includes("project:team_manage"))
    )
      throw new ServiceError("invalid_input");
    if (role && !canDelegateProjectRole(delegation, role)) throw new ServiceError("forbidden", 403);
    if (project.siteId) {
      const [site] = await tx
        .select({ id: sites.id })
        .from(sites)
        .where(
          and(
            eq(sites.id, project.siteId),
            eq(sites.tenantId, actor.tenantId),
            eq(sites.status, "active"),
          ),
        );
      if (!site) throw new ServiceError("invalid_site");
    }
    const [member] = await tx
      .select({
        id: memberships.id,
        userId: users.id,
        email: users.email,
        locale: users.locale,
        profile: users.profile,
      })
      .from(memberships)
      .innerJoin(users, eq(users.id, memberships.userId))
      .where(
        and(
          eq(memberships.id, membershipId),
          eq(memberships.tenantId, actor.tenantId),
          project.siteId
            ? or(isNull(memberships.siteId), eq(memberships.siteId, project.siteId))
            : isNull(memberships.siteId),
          ...(remove
            ? []
            : [
                eq(memberships.status, "active"),
                eq(memberships.scopeEnabled, true),
                eq(memberships.industrialAccess, true),
                eq(users.isActive, true),
                eq(users.platformAdmin, false),
              ]),
        ),
      )
      .limit(1);
    if (!member) throw new ServiceError("invalid_project_member");
    if (member.userId === actor.userId) throw new ServiceError("forbidden", 403);
    if (!delegation.administrator) {
      const protectedUsers = await protectedProjectTeamUsers(
        tx,
        actor.tenantId,
        projectId,
        project.ownerUserId,
      );
      if (protectedUsers.has(member.userId)) throw new ServiceError("forbidden", 403);
    }
    const [existing] = await tx
      .select({ id: projectTeamMembers.id, roleManaged: projectTeamMembers.roleManaged })
      .from(projectTeamMembers)
      .where(
        and(
          eq(projectTeamMembers.tenantId, actor.tenantId),
          eq(projectTeamMembers.projectId, projectId),
          eq(projectTeamMembers.membershipId, membershipId),
        ),
      )
      .limit(1);
    const teamMemberId = existing?.id ?? randomUUID();
    if (!delegation.administrator && existing && !existing.roleManaged)
      throw new ServiceError("forbidden", 403);
    if (remove || replaceRoleId) {
      if (!existing) throw new ServiceError("invalid_input");
      const removedRoleId = replaceRoleId ?? roleId;
      const attachedRoles = await tx
        .select({ id: tenantRoles.id, permissions: tenantRoles.permissions })
        .from(projectTeamRoles)
        .innerJoin(
          tenantRoles,
          and(
            eq(tenantRoles.tenantId, actor.tenantId),
            eq(tenantRoles.id, projectTeamRoles.roleId),
          ),
        )
        .where(
          and(
            eq(projectTeamRoles.tenantId, actor.tenantId),
            eq(projectTeamRoles.teamMemberId, teamMemberId),
            removedRoleId ? eq(projectTeamRoles.roleId, removedRoleId) : undefined,
          ),
        );
      if (attachedRoles.some((assignedRole) => !canDelegateProjectRole(delegation, assignedRole)))
        throw new ServiceError("forbidden", 403);
      if (!attachedRoles.length && (removedRoleId || existing.roleManaged))
        throw new ServiceError("invalid_input");
      const removed = await tx
        .delete(projectTeamRoles)
        .where(
          and(
            eq(projectTeamRoles.tenantId, actor.tenantId),
            eq(projectTeamRoles.teamMemberId, teamMemberId),
            removedRoleId ? eq(projectTeamRoles.roleId, removedRoleId) : undefined,
          ),
        )
        .returning({ roleId: projectTeamRoles.roleId });
      if (removedRoleId && !removed.length) throw new ServiceError("invalid_input");
      if (!removedRoleId && !existing.roleManaged)
        await tx
          .update(projectTeamMembers)
          .set({ roleManaged: true })
          .where(
            and(
              eq(projectTeamMembers.tenantId, actor.tenantId),
              eq(projectTeamMembers.id, teamMemberId),
            ),
          );
    }
    if (!remove && roleId) {
      if (!existing)
        await tx.insert(projectTeamMembers).values({
          id: teamMemberId,
          tenantId: actor.tenantId,
          projectId,
          membershipId,
          assignedByUserId: actor.userId,
          roleManaged: true,
        });
      const inserted = await tx
        .insert(projectTeamRoles)
        .values({ tenantId: actor.tenantId, teamMemberId, roleId })
        .onConflictDoNothing()
        .returning();
      if (!inserted.length && (!designateLead || project.ownerUserId === member.userId))
        throw new ServiceError("project_member_duplicate", 409);
      if (existing && !existing.roleManaged)
        await tx
          .update(projectTeamMembers)
          .set({ roleManaged: true })
          .where(
            and(
              eq(projectTeamMembers.tenantId, actor.tenantId),
              eq(projectTeamMembers.id, teamMemberId),
            ),
          );
    }
    if (designateLead) {
      await tx
        .update(projects)
        .set({ ownerUserId: member.userId })
        .where(and(eq(projects.id, projectId), eq(projects.tenantId, actor.tenantId)));
    }
    await recordAudit(tx, {
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      action: designateLead
        ? "project.lead_designated"
        : replaceRoleId
          ? "project.role_replaced"
          : remove
            ? roleId
              ? "project.role_removed"
              : "project.member_removed"
            : "project.role_assigned",
      entityType: "project",
      entityId: projectId,
      metadata: {
        membershipId,
        userId: member.userId,
        roleId,
        previousRoleId: replaceRoleId,
        ...(designateLead ? { previousOwnerUserId: project.ownerUserId } : {}),
      },
    });
    return {
      email: member.email,
      locale: member.locale === "en" ? ("en" as const) : ("fr" as const),
      organization: tenant.name,
      notify: member.profile.notifications !== false && tenant.profile.notifications !== false,
    };
  });
}
