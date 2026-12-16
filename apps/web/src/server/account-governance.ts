import { randomUUID } from "node:crypto";
import {
  DUMMY_PASSWORD_HASH,
  generateSessionToken,
  hashPassword,
  hashSessionToken,
  verifyPassword,
} from "@qualichain/auth";
import type { Database } from "@qualichain/db/client";
import {
  accountTokens,
  invitationSites,
  invitations,
  memberships,
  sessions,
  sites,
  type TokenPurpose,
  tenantRoles,
  tenants,
  users,
} from "@qualichain/db/schema";
import type { InvitationInput, OrganizationRequest } from "@qualichain/validation";
import { and, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import { type OrganizationDecision, organizationDecisions } from "../lib/platform-transitions";
import { allowAuthAttempt } from "./auth-rate-limit";
import type { GovernanceMail, MailLanguage } from "./governance-mail";
import {
  type Actor,
  assertPermission,
  type DbExecutor,
  demoBlocked,
  ensureReferenceCatalog,
  recordAudit,
  ServiceError,
} from "./services";

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

function expiry(hours: number) {
  return new Date(Date.now() + hours * 3_600_000);
}

function invitationExpiry() {
  const hours = Number(process.env.INVITATION_TTL_HOURS ?? 48);
  return expiry(Number.isInteger(hours) && hours >= 1 && hours <= 168 ? hours : 48);
}

export function defaultTimeZone(country: string) {
  const zones: Record<string, string> = {
    MA: "Africa/Casablanca",
    FR: "Europe/Paris",
    US: "America/New_York",
    AE: "Asia/Dubai",
    GB: "Europe/London",
    CA: "America/Toronto",
    DE: "Europe/Berlin",
    ES: "Europe/Madrid",
    TN: "Africa/Tunis",
    DZ: "Africa/Algiers",
    BE: "Europe/Brussels",
    CH: "Europe/Zurich",
  };
  return zones[country] ?? "UTC";
}

function demoEmail(email: string) {
  return email.endsWith("@demo.qualichain.local");
}

async function issueToken(
  db: DbExecutor,
  secret: string,
  data: Omit<typeof accountTokens.$inferInsert, "tokenHash">,
) {
  const token = generateSessionToken();
  await db.insert(accountTokens).values({ ...data, tokenHash: hashSessionToken(token, secret) });
  return token;
}

function tokenScope(token: string, purpose: TokenPurpose, secret: string) {
  if (!TOKEN_PATTERN.test(token)) throw new ServiceError("invalid_token");
  return and(
    eq(accountTokens.tokenHash, hashSessionToken(token, secret)),
    eq(accountTokens.purpose, purpose),
    isNull(accountTokens.consumedAt),
    gt(accountTokens.expiresAt, new Date()),
  );
}

async function consumeToken(db: DbExecutor, token: string, purpose: TokenPurpose, secret: string) {
  const [entry] = await db
    .update(accountTokens)
    .set({ consumedAt: new Date() })
    .where(tokenScope(token, purpose, secret))
    .returning();
  if (!entry) throw new ServiceError("invalid_token");
  return entry;
}

async function existingToken(db: DbExecutor, token: string, purpose: TokenPurpose, secret: string) {
  const [entry] = await db
    .select()
    .from(accountTokens)
    .where(tokenScope(token, purpose, secret))
    .limit(1);
  if (!entry) throw new ServiceError("invalid_token");
  return entry;
}

export async function requestOrganization(
  db: Database,
  data: OrganizationRequest,
  locale: MailLanguage,
  secret: string,
): Promise<GovernanceMail | null> {
  const {
    email,
    password,
    firstName,
    lastName,
    jobTitle,
    tenantName,
    confirmPassword: _,
    ...profile
  } = data;
  if (demoEmail(email)) return null;
  if (!(await allowAuthAttempt(db, "registration", email, secret, 5))) return null;
  const [account] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  if (
    account &&
    (!(await verifyPassword(password, account.passwordHash)) ||
      !account.isActive ||
      account.platformAdmin)
  ) {
    return null;
  }
  const passwordHash = account ? null : await hashPassword(password);
  return db.transaction(async (tx) => {
    const userId = account?.id ?? randomUUID();
    if (account) {
      const [current] = await tx.select().from(users).where(eq(users.id, account.id)).for("update");
      if (
        !current?.isActive ||
        current.passwordHash !== account.passwordHash ||
        current.email !== email
      )
        return null;
    } else if (passwordHash) {
      const [inserted] = await tx
        .insert(users)
        .values({
          id: userId,
          displayName: `${firstName} ${lastName}`,
          email,
          passwordHash,
          locale,
          emailVerified: false,
          profile: { firstName, lastName, jobTitle },
        })
        .onConflictDoNothing()
        .returning({ id: users.id });
      if (!inserted) return null;
    }
    const [duplicate] = await tx
      .select()
      .from(tenants)
      .where(
        and(
          sql`lower(${tenants.name}) = lower(${tenantName})`,
          sql`${tenants.profile}->>'country' = ${profile.country}`,
          sql`${tenants.status} <> 'archived'`,
        ),
      )
      .limit(1);
    let tenantId = duplicate?.id;
    if (
      duplicate &&
      (duplicate.requestedBy !== userId || duplicate.status !== "pending" || duplicate.verifiedAt)
    ) {
      throw new ServiceError("organization_duplicate", 409);
    }
    if (!tenantId) {
      tenantId = randomUUID();
      const base = tenantName
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 35);
      const [created] = await tx
        .insert(tenants)
        .values({
          id: tenantId,
          name: tenantName,
          slug: `${base || "organisation"}-${tenantId.slice(0, 8)}`,
          requestedBy: userId,
          status: "pending",
          onboardingStep: 1,
          profile: { ...profile, language: locale, timeZone: defaultTimeZone(profile.country) },
        })
        .onConflictDoNothing()
        .returning({ id: tenants.id });
      if (!created) throw new ServiceError("organization_duplicate", 409);
      await recordAudit(tx, {
        tenantId,
        actorUserId: userId,
        action: "tenant.requested",
        entityType: "tenant",
        entityId: tenantId,
      });
    }
    await tx
      .update(accountTokens)
      .set({ consumedAt: new Date() })
      .where(
        and(
          eq(accountTokens.tenantId, tenantId),
          eq(accountTokens.purpose, "verify"),
          isNull(accountTokens.consumedAt),
        ),
      );
    const token = await issueToken(tx, secret, {
      purpose: "verify",
      userId,
      tenantId,
      email,
      expiresAt: expiry(24),
    });
    return { kind: "verify", to: email, locale, organization: tenantName, token };
  });
}

export async function verifyOrganizationEmail(
  db: Database,
  token: string,
  password: string,
  secret: string,
) {
  const pending = await existingToken(db, token, "verify", secret);
  if (!(await allowAuthAttempt(db, "verify", pending.email, secret, 8)))
    throw new ServiceError("rate_limited", 429);
  const [user] = await db.select().from(users).where(eq(users.email, pending.email)).limit(1);
  if (
    !user ||
    user.id !== pending.userId ||
    !user.isActive ||
    !(await verifyPassword(password, user.passwordHash))
  ) {
    throw new ServiceError("invalid_credentials", 401);
  }
  return db.transaction(async (tx) => {
    const [current] = await tx.select().from(users).where(eq(users.id, user.id)).for("update");
    if (
      !current?.isActive ||
      current.email !== pending.email ||
      current.passwordHash !== user.passwordHash
    ) {
      throw new ServiceError("invalid_token");
    }
    const entry = await consumeToken(tx, token, "verify", secret);
    if (!entry.tenantId) throw new ServiceError("invalid_token");
    const [tenant] = await tx
      .update(tenants)
      .set({ verifiedAt: new Date() })
      .where(
        and(
          eq(tenants.id, entry.tenantId),
          eq(tenants.requestedBy, user.id),
          eq(tenants.status, "pending"),
          isNull(tenants.verifiedAt),
        ),
      )
      .returning({ id: tenants.id });
    if (!tenant) throw new ServiceError("invalid_token");
    await tx
      .update(users)
      .set({ emailVerified: true, updatedAt: new Date() })
      .where(eq(users.id, user.id));
    await recordAudit(tx, {
      tenantId: tenant.id,
      actorUserId: user.id,
      action: "tenant.email_verified",
      entityType: "tenant",
      entityId: tenant.id,
    });
    return tenant.id;
  });
}

export async function requestReset(
  db: Database,
  email: string,
  locale: MailLanguage,
  secret: string,
) {
  if (!(await allowAuthAttempt(db, "reset", email, secret, 4))) return null;
  return db.transaction(async (tx): Promise<GovernanceMail | null> => {
    const [account] = await tx.select().from(users).where(eq(users.email, email)).for("update");
    if (!account?.isActive || !account.emailVerified || demoBlocked(account)) return null;
    const token = await issueToken(tx, secret, {
      purpose: "reset",
      userId: account.id,
      email,
      expiresAt: expiry(0.5),
    });
    await recordAudit(tx, {
      tenantId: null,
      actorUserId: account.id,
      action: "auth.reset_requested",
      entityType: "user",
      entityId: account.id,
    });
    return { to: email, locale, kind: "reset", token };
  });
}

export async function resetPassword(db: Database, token: string, password: string, secret: string) {
  const pending = await existingToken(db, token, "reset", secret);
  const passwordHash = await hashPassword(password);
  return db.transaction(async (tx): Promise<GovernanceMail> => {
    const [account] = await tx
      .select()
      .from(users)
      .where(eq(users.email, pending.email))
      .for("update");
    if (
      !account?.isActive ||
      !account.emailVerified ||
      account.id !== pending.userId ||
      demoBlocked(account)
    ) {
      throw new ServiceError("invalid_token");
    }
    await consumeToken(tx, token, "reset", secret);
    await tx
      .update(users)
      .set({ passwordHash, updatedAt: new Date() })
      .where(eq(users.id, account.id));
    await tx
      .update(accountTokens)
      .set({ consumedAt: new Date() })
      .where(
        and(
          eq(accountTokens.userId, account.id),
          eq(accountTokens.purpose, "reset"),
          isNull(accountTokens.consumedAt),
        ),
      );
    await tx
      .update(sessions)
      .set({ revokedAt: new Date() })
      .where(and(eq(sessions.userId, account.id), isNull(sessions.revokedAt)));
    await recordAudit(tx, {
      tenantId: null,
      actorUserId: account.id,
      action: "auth.password_reset",
      entityType: "user",
      entityId: account.id,
    });
    return {
      to: account.email,
      locale: account.locale === "en" ? "en" : "fr",
      kind: "password_changed",
    };
  });
}

export async function requestEmailChange(
  db: Database,
  userId: string,
  email: string,
  password: string,
  locale: MailLanguage,
  secret: string,
): Promise<GovernanceMail> {
  if (demoEmail(email) || !(await allowAuthAttempt(db, "email_change", userId, secret, 5))) {
    throw new ServiceError("invalid_input");
  }
  const [account] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (
    !account?.isActive ||
    account.isDemo ||
    !(await verifyPassword(password, account.passwordHash))
  ) {
    throw new ServiceError("current_password_invalid");
  }
  return db.transaction(async (tx) => {
    const [current] = await tx.select().from(users).where(eq(users.id, userId)).for("update");
    if (!current?.isActive || current.passwordHash !== account.passwordHash)
      throw new ServiceError("invalid_credentials");
    const [taken] = await tx.select({ id: users.id }).from(users).where(eq(users.email, email));
    if (taken) throw new ServiceError("email_taken", 409);
    await tx
      .update(accountTokens)
      .set({ consumedAt: new Date() })
      .where(
        and(
          eq(accountTokens.userId, userId),
          eq(accountTokens.purpose, "email_change"),
          isNull(accountTokens.consumedAt),
        ),
      );
    const token = await issueToken(tx, secret, {
      purpose: "email_change",
      userId,
      email,
      expiresAt: expiry(1),
    });
    return { to: email, locale, kind: "email_change", token };
  });
}

export async function confirmEmailChange(
  db: Database,
  token: string,
  userId: string,
  secret: string,
) {
  await db.transaction(async (tx) => {
    const [account] = await tx.select().from(users).where(eq(users.id, userId)).for("update");
    if (!account?.isActive) throw new ServiceError("invalid_token");
    const entry = await consumeToken(tx, token, "email_change", secret);
    if (entry.userId !== userId) throw new ServiceError("invalid_token");
    await tx
      .update(users)
      .set({ email: entry.email, updatedAt: new Date() })
      .where(eq(users.id, userId));
    await tx
      .update(accountTokens)
      .set({ consumedAt: new Date() })
      .where(and(eq(accountTokens.userId, userId), isNull(accountTokens.consumedAt)));
    await tx
      .update(sessions)
      .set({ revokedAt: new Date() })
      .where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt)));
    await recordAudit(tx, {
      tenantId: null,
      actorUserId: userId,
      action: "auth.email_changed",
      entityType: "user",
      entityId: userId,
    });
  });
}

async function validateSites(db: DbExecutor, tenantId: string, siteIds: string[]) {
  const unique = [...new Set(siteIds)];
  if (unique.length) {
    const found = await db
      .select({ id: sites.id })
      .from(sites)
      .where(
        and(inArray(sites.id, unique), eq(sites.tenantId, tenantId), eq(sites.status, "active")),
      );
    if (found.length !== unique.length) throw new ServiceError("invalid_site");
  }
  return unique;
}

export async function lockActiveTenant(db: DbExecutor, tenantId: string) {
  const [tenant] = await db.select().from(tenants).where(eq(tenants.id, tenantId)).for("update");
  if (tenant?.status !== "active") throw new ServiceError("forbidden", 403);
  return tenant;
}

export async function inviteCollaborator(
  db: Database,
  actor: Actor,
  data: InvitationInput,
  locale: MailLanguage,
  secret: string,
): Promise<GovernanceMail> {
  assertPermission(actor, "membership:manage");
  const siteScope = data.siteScope ?? (data.siteIds.length ? "selected" : "all");
  if (
    actor.siteId ||
    demoEmail(data.email) ||
    (siteScope === "selected") !== data.siteIds.length > 0 ||
    (data.administrator && (siteScope !== "all" || data.organizationRoleId)) ||
    (data.organizationRoleId && siteScope === "selected") ||
    (siteScope === "none" && data.suggestedProjectRoleId)
  )
    throw new ServiceError("invalid_input");
  return db.transaction(async (tx) => {
    const tenant = await lockActiveTenant(tx, actor.tenantId);
    const roleIds = [data.organizationRoleId, data.suggestedProjectRoleId].filter(
      (id): id is string => Boolean(id),
    );
    if (roleIds.length) {
      const roles = await tx
        .select()
        .from(tenantRoles)
        .where(
          and(
            eq(tenantRoles.tenantId, actor.tenantId),
            eq(tenantRoles.status, "active"),
            inArray(tenantRoles.id, roleIds),
          ),
        );
      if (
        (data.organizationRoleId &&
          !roles.some(
            (role) => role.id === data.organizationRoleId && role.scope === "organization",
          )) ||
        (data.suggestedProjectRoleId &&
          !roles.some(
            (role) => role.id === data.suggestedProjectRoleId && role.scope === "project",
          ))
      )
        throw new ServiceError("invalid_input");
    }
    const siteIds = await validateSites(tx, actor.tenantId, data.siteIds);
    const [existing] = await tx
      .select({ id: memberships.id })
      .from(memberships)
      .innerJoin(users, eq(users.id, memberships.userId))
      .where(and(eq(memberships.tenantId, actor.tenantId), eq(users.email, data.email)))
      .limit(1);
    if (existing) throw new ServiceError("invitation_duplicate", 409);
    const id = randomUUID();
    const expiresAt = invitationExpiry();
    const [created] = await tx
      .insert(invitations)
      .values({
        id,
        tenantId: actor.tenantId,
        email: data.email,
        firstName: data.firstName,
        lastName: data.lastName,
        jobTitle: data.jobTitle,
        message: data.message,
        administrator: data.administrator,
        siteScope,
        organizationRoleId: data.organizationRoleId,
        suggestedProjectRoleId: data.suggestedProjectRoleId,
        locale,
        expiresAt,
      })
      .onConflictDoNothing()
      .returning({ id: invitations.id });
    if (!created) throw new ServiceError("invitation_duplicate", 409);
    if (siteIds.length)
      await tx
        .insert(invitationSites)
        .values(siteIds.map((siteId) => ({ siteId, tenantId: actor.tenantId, invitationId: id })));
    const token = await issueToken(tx, secret, {
      purpose: "invite",
      invitationId: id,
      tenantId: actor.tenantId,
      email: data.email,
      expiresAt,
    });
    await recordAudit(tx, {
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      action: "invitation.created",
      entityType: "invitation",
      entityId: id,
      metadata: {
        siteIds,
        siteScope,
        administrator: data.administrator,
        organizationRoleId: data.organizationRoleId,
        suggestedProjectRoleId: data.suggestedProjectRoleId,
      },
    });
    return {
      to: data.email,
      locale,
      kind: "invite",
      organization: tenant.name,
      token,
      message: data.message,
    };
  });
}

export async function manageInvitation(
  db: Database,
  actor: Actor,
  id: string,
  action: "resend" | "cancel",
  secret: string,
): Promise<GovernanceMail | null> {
  assertPermission(actor, "membership:manage");
  if (actor.siteId) throw new ServiceError("forbidden", 403);
  return db.transaction(async (tx) => {
    const tenant = await lockActiveTenant(tx, actor.tenantId);
    const [invite] = await tx
      .select()
      .from(invitations)
      .where(
        and(
          eq(invitations.id, id),
          eq(invitations.tenantId, actor.tenantId),
          eq(invitations.status, "pending"),
        ),
      )
      .for("update");
    if (!invite) throw new ServiceError("invalid_input");
    const expiresAt = invitationExpiry();
    await tx
      .update(invitations)
      .set(action === "cancel" ? { status: "cancelled" } : { expiresAt })
      .where(eq(invitations.id, id));
    await tx
      .update(accountTokens)
      .set({ consumedAt: new Date() })
      .where(and(eq(accountTokens.invitationId, id), isNull(accountTokens.consumedAt)));
    await recordAudit(tx, {
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      action: action === "cancel" ? "invitation.cancelled" : "invitation.resent",
      entityType: "invitation",
      entityId: id,
    });
    if (action === "cancel") return null;
    const token = await issueToken(tx, secret, {
      purpose: "invite",
      invitationId: id,
      tenantId: actor.tenantId,
      email: invite.email,
      expiresAt,
    });
    return {
      to: invite.email,
      locale: invite.locale,
      kind: "invite",
      organization: tenant.name,
      token,
      message: invite.message,
    };
  });
}

export async function getInvitationPreview(db: Database, token: string, secret: string) {
  try {
    const pending = await existingToken(db, token, "invite", secret);
    if (!pending.invitationId || !pending.tenantId) return null;
    const [row] = await db
      .select({
        email: invitations.email,
        name: tenants.name,
        logo: tenants.logo,
        existing: users.id,
        verified: users.emailVerified,
      })
      .from(invitations)
      .innerJoin(tenants, eq(tenants.id, invitations.tenantId))
      .leftJoin(users, eq(users.email, invitations.email))
      .where(
        and(
          eq(invitations.id, pending.invitationId),
          eq(invitations.tenantId, pending.tenantId),
          eq(invitations.status, "pending"),
          gt(invitations.expiresAt, new Date()),
          eq(tenants.status, "active"),
        ),
      )
      .limit(1);
    return row ? { ...row, existing: !!row.existing && row.verified === true } : null;
  } catch (error) {
    if (error instanceof ServiceError) return null;
    throw error;
  }
}

export async function acceptInvitation(
  db: Database,
  token: string,
  credential: { password: string; newPassword?: string; userId?: string },
  secret: string,
): Promise<GovernanceMail> {
  const pending = await existingToken(db, token, "invite", secret);
  if (!pending.tenantId || !pending.invitationId) throw new ServiceError("invalid_token");
  if (!(await allowAuthAttempt(db, "invite_accept", pending.email, secret, 8)))
    throw new ServiceError("rate_limited", 429);
  const [account] = await db.select().from(users).where(eq(users.email, pending.email)).limit(1);
  if (account?.emailVerified) {
    const authenticated =
      credential.userId === account.id ||
      (await verifyPassword(credential.password, account.passwordHash ?? DUMMY_PASSWORD_HASH));
    if (!authenticated || !account.isActive || demoBlocked(account) || account.platformAdmin)
      throw new ServiceError("invalid_credentials", 401);
  } else if (!credential.newPassword) {
    throw new ServiceError("password_required");
  }
  const passwordHash =
    credential.newPassword && !account?.emailVerified
      ? await hashPassword(credential.newPassword)
      : undefined;

  return db.transaction(async (tx) => {
    if (!pending.tenantId || !pending.invitationId) throw new ServiceError("invalid_token");
    const tenant = await lockActiveTenant(tx, pending.tenantId);
    const [invite] = await tx
      .select()
      .from(invitations)
      .where(
        and(
          eq(invitations.id, pending.invitationId),
          eq(invitations.tenantId, tenant.id),
          eq(invitations.status, "pending"),
          gt(invitations.expiresAt, new Date()),
        ),
      )
      .for("update");
    if (!invite) throw new ServiceError("invalid_token");
    const [current] = await tx
      .select()
      .from(users)
      .where(eq(users.email, invite.email))
      .for("update");
    if (
      account?.id !== current?.id ||
      account?.passwordHash !== current?.passwordHash ||
      account?.emailVerified !== current?.emailVerified
    ) {
      throw new ServiceError("invalid_token");
    }
    if (current && !current.isActive) throw new ServiceError("invalid_credentials", 401);
    const accepted = await consumeToken(tx, token, "invite", secret);
    if (accepted.invitationId !== invite.id) throw new ServiceError("invalid_token");
    const allowed = await tx
      .select({ id: invitationSites.siteId })
      .from(invitationSites)
      .where(
        and(eq(invitationSites.invitationId, invite.id), eq(invitationSites.tenantId, tenant.id)),
      );
    const siteIds = await validateSites(
      tx,
      tenant.id,
      allowed.map((site) => site.id),
    );
    const userId = current?.id ?? randomUUID();
    const person = {
      firstName: invite.firstName,
      lastName: invite.lastName,
      jobTitle: invite.jobTitle,
    };
    if (!current && passwordHash) {
      await tx.insert(users).values({
        id: userId,
        email: invite.email,
        displayName: `${invite.firstName} ${invite.lastName}`,
        passwordHash,
        locale: invite.locale,
        profile: person,
      });
    } else if (current && !current.emailVerified && passwordHash) {
      await tx
        .update(users)
        .set({
          emailVerified: true,
          passwordHash,
          profile: person,
          displayName: `${invite.firstName} ${invite.lastName}`,
          updatedAt: new Date(),
        })
        .where(eq(users.id, userId));
      await tx
        .update(accountTokens)
        .set({ consumedAt: new Date() })
        .where(and(eq(accountTokens.userId, userId), isNull(accountTokens.consumedAt)));
    }
    const [membership] = await tx
      .select({ id: memberships.id })
      .from(memberships)
      .where(and(eq(memberships.tenantId, tenant.id), eq(memberships.userId, userId)))
      .limit(1);
    if (membership) throw new ServiceError("invitation_duplicate", 409);
    await tx.insert(memberships).values(
      (siteIds.length ? siteIds : [null]).map((siteId) => ({
        id: randomUUID(),
        tenantId: tenant.id,
        userId,
        siteId,
        role: invite.administrator ? ("admin_client" as const) : ("collaborator" as const),
        industrialAccess: invite.siteScope !== "none",
        organizationRoleId: invite.organizationRoleId,
        suggestedProjectRoleId: invite.suggestedProjectRoleId,
      })),
    );
    await tx.update(invitations).set({ status: "accepted" }).where(eq(invitations.id, invite.id));
    await recordAudit(tx, {
      tenantId: tenant.id,
      actorUserId: userId,
      action: "invitation.accepted",
      entityType: "invitation",
      entityId: invite.id,
      metadata: { siteIds },
    });
    return {
      to: invite.email,
      locale: invite.locale,
      organization: tenant.name,
      kind: "account_active",
    };
  });
}

export async function administrateOrganization(
  db: Database,
  platformUserId: string,
  tenantId: string,
  action: OrganizationDecision,
  reason: string,
  secret?: string,
): Promise<GovernanceMail | null> {
  return db.transaction(async (tx) => {
    const [operator] = await tx.select().from(users).where(eq(users.id, platformUserId)).limit(1);
    if (
      !operator?.platformAdmin ||
      !operator.isActive ||
      !operator.emailVerified ||
      demoBlocked(operator)
    )
      throw new ServiceError("forbidden", 403);
    const [tenant] = await tx.select().from(tenants).where(eq(tenants.id, tenantId)).for("update");
    if (!tenant || !reason.trim() || reason.length > 500) throw new ServiceError("invalid_input");
    const from = tenant.status;
    if (!organizationDecisions(tenant).includes(action)) throw new ServiceError("invalid_input");
    // Fall back to a closed state for archives whose origin could not be recovered.
    const statusByAction = {
      activate: "active",
      reject: "rejected",
      reconsider: "pending",
      suspend: "suspended",
      reactivate: "active",
      archive: "archived",
      restore: tenant.archivedFrom ?? "pending",
      resend: from,
    } as const;
    const status = statusByAction[action];
    const [requester] = tenant.requestedBy
      ? await tx.select().from(users).where(eq(users.id, tenant.requestedBy)).limit(1)
      : [];
    const recipient =
      requester?.isActive && !requester.platformAdmin && !demoBlocked(requester)
        ? {
            to: requester.email,
            locale: (requester.locale === "en" ? "en" : "fr") as MailLanguage,
            organization: tenant.name,
          }
        : null;
    let notification: GovernanceMail | null = null;
    if (action === "activate") {
      if (!requester?.emailVerified || !recipient) throw new ServiceError("invalid_input");
      await tx
        .insert(memberships)
        .values({ id: randomUUID(), userId: requester.id, tenantId, role: "admin_client" });
      await ensureReferenceCatalog(tx, tenantId);
      notification = { ...recipient, kind: "organization_active" };
    }
    if (action === "resend") {
      if (!secret || !requester || !recipient) throw new ServiceError("invalid_input");
      if (!(await allowAuthAttempt(tx, "verify-platform", tenantId, secret, 3)))
        throw new ServiceError("rate_limited", 429);
      await tx
        .update(accountTokens)
        .set({ consumedAt: new Date() })
        .where(
          and(
            eq(accountTokens.tenantId, tenantId),
            eq(accountTokens.purpose, "verify"),
            isNull(accountTokens.consumedAt),
          ),
        );
      const token = await issueToken(tx, secret, {
        purpose: "verify",
        tenantId,
        userId: requester.id,
        email: requester.email,
        expiresAt: expiry(24),
      });
      notification = { ...recipient, kind: "verify", token };
    } else {
      await tx
        .update(tenants)
        .set({
          status,
          ...(action === "activate" ? {} : { accessChangedAt: new Date() }),
          archivedFrom:
            action === "archive" &&
            (from === "pending" || from === "rejected" || from === "suspended")
              ? from
              : null,
        })
        .where(eq(tenants.id, tenantId));
      if (recipient && (action === "reject" || action === "suspend" || action === "reactivate")) {
        const kind = {
          reject: "organization_rejected",
          suspend: "organization_suspended",
          reactivate: "organization_reactivated",
        } as const;
        notification = { ...recipient, kind: kind[action] };
      }
    }
    await recordAudit(tx, {
      tenantId,
      actorUserId: platformUserId,
      action: `platform.tenant.${action}`,
      entityType: "tenant",
      entityId: tenantId,
      metadata: { from, status, reason: reason.trim(), outcome: "applied" },
    });
    return notification;
  });
}

export async function disablePlatformAdministrator(
  db: Database,
  operatorId: string,
  targetId: string,
  reason: string,
) {
  const explanation = reason.trim();
  if (!explanation || explanation.length > 500 || operatorId === targetId)
    throw new ServiceError("invalid_input");
  await db.transaction(async (tx) => {
    const administrators = await tx
      .select()
      .from(users)
      .where(eq(users.platformAdmin, true))
      .orderBy(users.id)
      .for("update");
    const operational = administrators.filter(
      (admin) => admin.isActive && admin.emailVerified && !demoBlocked(admin),
    );
    if (!operational.some((admin) => admin.id === operatorId))
      throw new ServiceError("forbidden", 403);
    const target = administrators.find((admin) => admin.id === targetId && admin.isActive);
    if (!target || !operational.some((admin) => admin.id !== targetId))
      throw new ServiceError("invalid_input");
    const now = new Date();
    await tx.update(users).set({ isActive: false }).where(eq(users.id, targetId));
    await tx
      .update(sessions)
      .set({ revokedAt: now })
      .where(and(eq(sessions.userId, targetId), isNull(sessions.revokedAt)));
    await tx
      .update(accountTokens)
      .set({ consumedAt: now })
      .where(and(eq(accountTokens.userId, targetId), isNull(accountTokens.consumedAt)));
    await recordAudit(tx, {
      tenantId: null,
      actorUserId: operatorId,
      action: "platform.admin.disable",
      entityType: "user",
      entityId: targetId,
      metadata: { from: "active", status: "disabled", reason: explanation, outcome: "applied" },
    });
  });
}
