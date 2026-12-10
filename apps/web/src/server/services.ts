import { randomUUID } from "node:crypto";
import {
  DUMMY_PASSWORD_HASH,
  generateSessionToken,
  hashPassword,
  hashSessionToken,
  SESSION_TTL_MS,
  verifyPassword,
} from "@qualichain/auth";
import { ensureApqpDemoTemplate } from "@qualichain/db/apqp-template";
import type { Database } from "@qualichain/db/client";
import {
  DEFAULT_APQP_RISK_PROFILE,
  DEFAULT_CHARACTERISTIC_CLASSES,
  DEFAULT_WORK_ELEMENT_CATEGORIES,
  DEMO_TENANT_SLUG,
} from "@qualichain/db/demo";
import {
  auditEvents,
  characteristicClasses,
  memberships,
  riskRatingProfiles,
  sessions,
  sites,
  tenants,
  users,
  workElementCategories,
} from "@qualichain/db/schema";
import { hasPermission, type Permission, type Role } from "@qualichain/domain";
import {
  and,
  asc,
  count,
  countDistinct,
  desc,
  eq,
  ilike,
  inArray,
  isNull,
  ne,
  or,
} from "drizzle-orm";

export type DbExecutor = Pick<
  Database,
  "select" | "selectDistinct" | "insert" | "update" | "delete" | "transaction"
>;

export type Actor = {
  userId: string;
  tenantId: string;
  role: Role;
  siteId: string | null;
  sessionId?: string;
};

export type AuthenticatedUser = {
  id: string;
  email: string;
  displayName: string;
  locale: string;
  createdAt: Date;
};

export type MembershipSummary = {
  id: string;
  tenantId: string;
  tenantName: string;
  tenantSlug: string;
  siteId: string | null;
  siteCode: string | null;
  siteName: string | null;
  role: Role;
};

export type SessionResolution = {
  sessionId: string;
  expiresAt: Date;
  user: AuthenticatedUser;
  memberships: MembershipSummary[];
};

export class ServiceError extends Error {
  constructor(
    public readonly code: string,
    public readonly status = 400,
  ) {
    super(code);
    this.name = "ServiceError";
  }
}

function assertSecret(secret: string): void {
  if (!secret || secret.length < 16) {
    throw new ServiceError("config_error", 500);
  }
}

export function assertPermission(actor: Actor, permission: Permission): void {
  if (!hasPermission(actor.role, permission)) {
    throw new ServiceError("forbidden", 403);
  }
}

export function isUniqueViolation(error: unknown): boolean {
  if (!error || typeof error !== "object") {
    return false;
  }
  const direct = (error as { code?: string }).code;
  const cause = (error as { cause?: { code?: string } }).cause;
  return direct === "23505" || cause?.code === "23505";
}

function slugify(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

export async function recordAudit(
  db: DbExecutor,
  event: {
    tenantId: string | null;
    actorUserId: string | null;
    action: string;
    entityType: string;
    entityId?: string | null;
    metadata?: Record<string, unknown>;
    ipAddress?: string | null;
    userAgent?: string | null;
  },
): Promise<void> {
  await db.insert(auditEvents).values({
    id: randomUUID(),
    tenantId: event.tenantId,
    actorUserId: event.actorUserId,
    action: event.action,
    entityType: event.entityType,
    entityId: event.entityId ?? null,
    metadata: event.metadata ?? {},
    ipAddress: event.ipAddress ?? null,
    userAgent: event.userAgent ?? null,
  });
}

async function uniqueTenantSlug(db: DbExecutor, tenantName: string): Promise<string> {
  const base = slugify(tenantName) || "organisation";
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const candidate = attempt === 0 ? base : `${base}-${attempt + 1}`;
    const existing = await db
      .select({ id: tenants.id })
      .from(tenants)
      .where(eq(tenants.slug, candidate))
      .limit(1);
    if (existing.length === 0) {
      return candidate;
    }
  }
  return `${base}-${randomUUID().slice(0, 8)}`;
}

/**
 * Creates the tenant-configurable default catalogues. These are demonstration
 * defaults, not normative definitions; a quality-domain owner can replace them.
 */
export async function ensureReferenceCatalog(db: DbExecutor, tenantId: string): Promise<void> {
  const existingClasses = await db
    .select({ code: characteristicClasses.code })
    .from(characteristicClasses)
    .where(eq(characteristicClasses.tenantId, tenantId));
  const classCodes = new Set(existingClasses.map((row) => row.code));
  const missingClasses = DEFAULT_CHARACTERISTIC_CLASSES.filter(
    (item) => !classCodes.has(item.code),
  );
  if (missingClasses.length > 0) {
    await db
      .insert(characteristicClasses)
      .values(
        missingClasses.map((item) => ({
          id: randomUUID(),
          tenantId,
          code: item.code,
          label: item.label,
          description: item.description,
          sortOrder: item.sortOrder,
        })),
      )
      .onConflictDoNothing();
  }

  const existingCategories = await db
    .select({ code: workElementCategories.code })
    .from(workElementCategories)
    .where(eq(workElementCategories.tenantId, tenantId));
  const categoryCodes = new Set(existingCategories.map((row) => row.code));
  const missingCategories = DEFAULT_WORK_ELEMENT_CATEGORIES.filter(
    (item) => !categoryCodes.has(item.code),
  );
  if (missingCategories.length > 0) {
    await db
      .insert(workElementCategories)
      .values(
        missingCategories.map((item) => ({
          id: randomUUID(),
          tenantId,
          code: item.code,
          label: item.label,
          description: item.description,
          sortOrder: item.sortOrder,
        })),
      )
      .onConflictDoNothing();
  }

  await ensureApqpDemoTemplate(db, tenantId);

  const [riskProfile] = await db
    .select({ id: riskRatingProfiles.id })
    .from(riskRatingProfiles)
    .where(
      and(
        eq(riskRatingProfiles.tenantId, tenantId),
        eq(riskRatingProfiles.code, DEFAULT_APQP_RISK_PROFILE.code),
        eq(riskRatingProfiles.version, DEFAULT_APQP_RISK_PROFILE.version),
      ),
    )
    .limit(1);
  if (!riskProfile) {
    await db.insert(riskRatingProfiles).values({
      id: randomUUID(),
      tenantId,
      code: DEFAULT_APQP_RISK_PROFILE.code,
      name: DEFAULT_APQP_RISK_PROFILE.name,
      version: DEFAULT_APQP_RISK_PROFILE.version,
      scaleMin: DEFAULT_APQP_RISK_PROFILE.scaleMin,
      scaleMax: DEFAULT_APQP_RISK_PROFILE.scaleMax,
      isDefault: true,
      isDemo: DEFAULT_APQP_RISK_PROFILE.isDemo,
    });
  }
}

export async function registerTenant(
  db: Database,
  input: { tenantName: string; displayName: string; email: string; password: string },
): Promise<{ tenantId: string; tenantName: string; tenantSlug: string; userId: string }> {
  const email = input.email.trim().toLowerCase();
  const existing = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);
  if (existing.length > 0) {
    throw new ServiceError("email_taken", 409);
  }

  const tenantSlug = await uniqueTenantSlug(db, input.tenantName);
  const passwordHash = await hashPassword(input.password);
  const tenantId = randomUUID();
  const userId = randomUUID();

  try {
    await db.transaction(async (tx) => {
      await tx.insert(tenants).values({
        id: tenantId,
        name: input.tenantName.trim(),
        slug: tenantSlug,
      });
      await tx.insert(users).values({
        id: userId,
        email,
        displayName: input.displayName.trim(),
        passwordHash,
        locale: "fr",
      });
      await tx.insert(memberships).values({
        id: randomUUID(),
        userId,
        tenantId,
        siteId: null,
        role: "admin_client",
      });
      await ensureReferenceCatalog(tx, tenantId);
      await recordAudit(tx, {
        tenantId,
        actorUserId: userId,
        action: "tenant.created",
        entityType: "tenant",
        entityId: tenantId,
        metadata: { name: input.tenantName.trim(), slug: tenantSlug },
      });
      await recordAudit(tx, {
        tenantId,
        actorUserId: userId,
        action: "user.created",
        entityType: "user",
        entityId: userId,
        metadata: { email, role: "admin_client", bootstrap: true },
      });
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new ServiceError("email_taken", 409);
    }
    throw error;
  }

  return { tenantId, tenantName: input.tenantName.trim(), tenantSlug, userId };
}

export async function getMemberships(db: DbExecutor, userId: string): Promise<MembershipSummary[]> {
  return db
    .select({
      id: memberships.id,
      tenantId: memberships.tenantId,
      tenantName: tenants.name,
      tenantSlug: tenants.slug,
      siteId: memberships.siteId,
      siteCode: sites.code,
      siteName: sites.name,
      role: memberships.role,
    })
    .from(memberships)
    .innerJoin(tenants, eq(tenants.id, memberships.tenantId))
    .leftJoin(sites, eq(sites.id, memberships.siteId))
    .where(eq(memberships.userId, userId))
    .orderBy(asc(tenants.name));
}

async function createSession(
  db: DbExecutor,
  userId: string,
  secret: string,
): Promise<{ token: string; sessionId: string; expiresAt: Date }> {
  const token = generateSessionToken();
  const tokenHash = hashSessionToken(token, secret);
  const sessionId = randomUUID();
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  await db.insert(sessions).values({
    id: sessionId,
    userId,
    tokenHash,
    expiresAt,
  });

  return { token, sessionId, expiresAt };
}

export async function authenticate(
  db: DbExecutor,
  input: { email: string; password: string },
  secret: string,
  meta: { ipAddress?: string | null; userAgent?: string | null } = {},
): Promise<{
  token: string;
  expiresAt: Date;
  user: AuthenticatedUser;
  memberships: MembershipSummary[];
}> {
  assertSecret(secret);
  const email = input.email.trim().toLowerCase();
  const [record] = await db
    .select({
      id: users.id,
      email: users.email,
      displayName: users.displayName,
      locale: users.locale,
      isActive: users.isActive,
      createdAt: users.createdAt,
      passwordHash: users.passwordHash,
    })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);

  const passwordMatches = await verifyPassword(
    input.password,
    record?.passwordHash ?? DUMMY_PASSWORD_HASH,
  );

  if (!record || !passwordMatches || !record.isActive) {
    await recordAudit(db, {
      tenantId: null,
      actorUserId: record?.id ?? null,
      action: "auth.login_failed",
      entityType: "user",
      entityId: record?.id ?? null,
      metadata: { email },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });
    throw new ServiceError("invalid_credentials", 401);
  }

  const session = await createSession(db, record.id, secret);
  const memberList = await getMemberships(db, record.id);

  await recordAudit(db, {
    tenantId: memberList[0]?.tenantId ?? null,
    actorUserId: record.id,
    action: "auth.login",
    entityType: "session",
    entityId: session.sessionId,
    metadata: { memberships: memberList.length },
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });

  return {
    token: session.token,
    expiresAt: session.expiresAt,
    user: {
      id: record.id,
      email: record.email,
      displayName: record.displayName,
      locale: record.locale,
      createdAt: record.createdAt,
    },
    memberships: memberList,
  };
}

export async function resolveSession(
  db: DbExecutor,
  token: string,
  secret: string,
): Promise<SessionResolution | null> {
  assertSecret(secret);
  if (!token) {
    return null;
  }

  const tokenHash = hashSessionToken(token, secret);
  const [row] = await db
    .select({
      sessionId: sessions.id,
      expiresAt: sessions.expiresAt,
      revokedAt: sessions.revokedAt,
      lastUsedAt: sessions.lastUsedAt,
      userId: users.id,
      email: users.email,
      displayName: users.displayName,
      locale: users.locale,
      isActive: users.isActive,
      createdAt: users.createdAt,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(eq(sessions.tokenHash, tokenHash))
    .limit(1);

  if (!row || row.revokedAt || !row.isActive || row.expiresAt.getTime() <= Date.now()) {
    return null;
  }

  if (Date.now() - row.lastUsedAt.getTime() > 60 * 60 * 1000) {
    await db.update(sessions).set({ lastUsedAt: new Date() }).where(eq(sessions.id, row.sessionId));
  }

  const memberList = await getMemberships(db, row.userId);
  if (memberList.length === 0) {
    return null;
  }

  return {
    sessionId: row.sessionId,
    expiresAt: row.expiresAt,
    user: {
      id: row.userId,
      email: row.email,
      displayName: row.displayName,
      locale: row.locale,
      createdAt: row.createdAt,
    },
    memberships: memberList,
  };
}

export async function revokeSession(db: DbExecutor, token: string, secret: string): Promise<void> {
  assertSecret(secret);
  if (!token) {
    return;
  }
  const tokenHash = hashSessionToken(token, secret);
  await db
    .update(sessions)
    .set({ revokedAt: new Date() })
    .where(and(eq(sessions.tokenHash, tokenHash), isNull(sessions.revokedAt)));
}

export async function listSites(
  db: DbExecutor,
  actor: Actor,
): Promise<Array<{ id: string; code: string; name: string; createdAt: Date }>> {
  assertPermission(actor, "site:read");
  return db
    .select({
      id: sites.id,
      code: sites.code,
      name: sites.name,
      createdAt: sites.createdAt,
    })
    .from(sites)
    .where(
      and(
        eq(sites.tenantId, actor.tenantId),
        ...(actor.siteId ? [eq(sites.id, actor.siteId)] : []),
      ),
    )
    .orderBy(asc(sites.code));
}

export async function createSite(
  db: DbExecutor,
  actor: Actor,
  input: { code: string; name: string },
): Promise<{ id: string; code: string; name: string }> {
  assertPermission(actor, "site:create");
  const code = input.code.trim().toUpperCase();
  const existing = await db
    .select({ id: sites.id })
    .from(sites)
    .where(and(eq(sites.tenantId, actor.tenantId), eq(sites.code, code)))
    .limit(1);
  if (existing.length > 0) {
    throw new ServiceError("site_duplicate", 409);
  }

  const siteId = randomUUID();
  try {
    await db.insert(sites).values({
      id: siteId,
      tenantId: actor.tenantId,
      code,
      name: input.name.trim(),
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new ServiceError("site_duplicate", 409);
    }
    throw error;
  }

  await recordAudit(db, {
    tenantId: actor.tenantId,
    actorUserId: actor.userId,
    action: "site.created",
    entityType: "site",
    entityId: siteId,
    metadata: { code, name: input.name.trim() },
  });

  return { id: siteId, code, name: input.name.trim() };
}

export type TenantUserRow = {
  id: string;
  email: string;
  displayName: string;
  locale: string;
  isActive: boolean;
  createdAt: Date;
  role: Role;
  siteId: string | null;
  siteCode: string | null;
  siteName: string | null;
};

export async function listUsers(db: DbExecutor, actor: Actor): Promise<TenantUserRow[]> {
  assertPermission(actor, "user:read");
  return db
    .select({
      id: users.id,
      email: users.email,
      displayName: users.displayName,
      locale: users.locale,
      isActive: users.isActive,
      createdAt: users.createdAt,
      role: memberships.role,
      siteId: memberships.siteId,
      siteCode: sites.code,
      siteName: sites.name,
    })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .leftJoin(sites, eq(sites.id, memberships.siteId))
    .where(eq(memberships.tenantId, actor.tenantId))
    .orderBy(asc(users.displayName));
}

export async function createUser(
  db: DbExecutor,
  actor: Actor,
  input: {
    email: string;
    displayName: string;
    password: string;
    role: Role;
    siteId?: string | null;
  },
): Promise<{ id: string }> {
  assertPermission(actor, "user:create");
  const email = input.email.trim().toLowerCase();
  const siteId = input.siteId ?? null;

  if (siteId) {
    const site = await db
      .select({ id: sites.id })
      .from(sites)
      .where(and(eq(sites.id, siteId), eq(sites.tenantId, actor.tenantId)))
      .limit(1);
    if (site.length === 0) {
      throw new ServiceError("invalid_site", 400);
    }
  }

  const existing = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);
  if (existing.length > 0) {
    throw new ServiceError("email_taken", 409);
  }

  const userId = randomUUID();
  const passwordHash = await hashPassword(input.password);
  try {
    await db.transaction(async (tx) => {
      await tx.insert(users).values({
        id: userId,
        email,
        displayName: input.displayName.trim(),
        passwordHash,
        locale: "fr",
      });
      await tx.insert(memberships).values({
        id: randomUUID(),
        userId,
        tenantId: actor.tenantId,
        siteId,
        role: input.role,
      });
      await recordAudit(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        action: "user.created",
        entityType: "user",
        entityId: userId,
        metadata: { email, role: input.role, siteId },
      });
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new ServiceError("email_taken", 409);
    }
    throw error;
  }

  return { id: userId };
}

export type AuditRow = {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  metadata: Record<string, unknown>;
  occurredAt: Date;
  actorName: string | null;
  actorEmail: string | null;
};

export async function listAudit(
  db: DbExecutor,
  actor: Actor,
  options: { query?: string; limit?: number } = {},
): Promise<AuditRow[]> {
  assertPermission(actor, "audit:read");
  const limit = Math.min(Math.max(options.limit ?? 100, 1), 200);
  const query = options.query?.trim();
  const pattern = query ? `%${query}%` : null;

  const scope = pattern
    ? and(
        eq(auditEvents.tenantId, actor.tenantId),
        or(
          ilike(auditEvents.action, pattern),
          ilike(auditEvents.entityType, pattern),
          ilike(auditEvents.entityId, pattern),
        ),
      )
    : eq(auditEvents.tenantId, actor.tenantId);

  return db
    .select({
      id: auditEvents.id,
      action: auditEvents.action,
      entityType: auditEvents.entityType,
      entityId: auditEvents.entityId,
      metadata: auditEvents.metadata,
      occurredAt: auditEvents.occurredAt,
      actorName: users.displayName,
      actorEmail: users.email,
    })
    .from(auditEvents)
    .leftJoin(users, eq(users.id, auditEvents.actorUserId))
    .where(scope)
    .orderBy(desc(auditEvents.occurredAt))
    .limit(limit);
}

export type TenantOverview = {
  sites?: number;
  users?: number;
  auditEvents?: number;
  roles: number;
  role: Role;
};

export async function getTenantOverview(db: DbExecutor, actor: Actor): Promise<TenantOverview> {
  const overview: TenantOverview = { role: actor.role, roles: 0 };

  if (hasPermission(actor.role, "site:read")) {
    const [row] = await db
      .select({ value: count() })
      .from(sites)
      .where(eq(sites.tenantId, actor.tenantId));
    overview.sites = Number(row?.value ?? 0);
  }

  if (hasPermission(actor.role, "user:read")) {
    const [row] = await db
      .select({ value: countDistinct(memberships.userId) })
      .from(memberships)
      .where(eq(memberships.tenantId, actor.tenantId));
    overview.users = Number(row?.value ?? 0);
  }

  if (hasPermission(actor.role, "audit:read")) {
    const [row] = await db
      .select({ value: count() })
      .from(auditEvents)
      .where(eq(auditEvents.tenantId, actor.tenantId));
    overview.auditEvents = Number(row?.value ?? 0);
  }

  const roleRows = await db
    .selectDistinct({ role: memberships.role })
    .from(memberships)
    .where(eq(memberships.tenantId, actor.tenantId));
  overview.roles = roleRows.length;

  return overview;
}

export type DemoAccount = {
  email: string;
  displayName: string;
  role: Role;
  tenantName: string;
};

/**
 * Demo-only helper used by the sign-in screen. It reads the seeded tenant and
 * is never used for authorisation decisions.
 */
export async function listDemoAccounts(db: DbExecutor): Promise<DemoAccount[]> {
  return db
    .select({
      email: users.email,
      displayName: users.displayName,
      role: memberships.role,
      tenantName: tenants.name,
    })
    .from(users)
    .innerJoin(memberships, eq(memberships.userId, users.id))
    .innerJoin(tenants, eq(tenants.id, memberships.tenantId))
    .where(
      and(
        eq(tenants.slug, DEMO_TENANT_SLUG),
        eq(users.isActive, true),
        inArray(memberships.role, ["admin_client", "quality_engineer", "operator", "auditor"]),
      ),
    )
    .orderBy(asc(memberships.role), asc(users.displayName))
    .limit(6);
}

export async function changePassword(
  db: DbExecutor,
  actor: Actor,
  input: { currentPassword: string; newPassword: string },
): Promise<{ revokedSessions: number }> {
  const [record] = await db
    .select({ passwordHash: users.passwordHash })
    .from(users)
    .where(eq(users.id, actor.userId))
    .limit(1);

  if (!record) {
    throw new ServiceError("unknown", 404);
  }

  const matches = await verifyPassword(input.currentPassword, record.passwordHash);
  if (!matches) {
    throw new ServiceError("current_password_invalid", 400);
  }

  await db
    .update(users)
    .set({ passwordHash: await hashPassword(input.newPassword), updatedAt: new Date() })
    .where(eq(users.id, actor.userId));

  const revocationScope = actor.sessionId
    ? and(
        eq(sessions.userId, actor.userId),
        isNull(sessions.revokedAt),
        ne(sessions.id, actor.sessionId),
      )
    : and(eq(sessions.userId, actor.userId), isNull(sessions.revokedAt));

  const revoked = await db
    .update(sessions)
    .set({ revokedAt: new Date() })
    .where(revocationScope)
    .returning({ id: sessions.id });

  await recordAudit(db, {
    tenantId: actor.tenantId,
    actorUserId: actor.userId,
    action: "auth.password_changed",
    entityType: "user",
    entityId: actor.userId,
    metadata: { revokedSessions: revoked.length },
  });

  return { revokedSessions: revoked.length };
}
