import { randomUUID } from "node:crypto";
import { hashPassword } from "@qualichain/auth";
import type { Database } from "@qualichain/db/client";
import { DEMO_TENANT_SLUG } from "@qualichain/db/demo";
import { auditEvents, memberships, sites, tenants, users } from "@qualichain/db/schema";
import { createTestDatabase } from "@qualichain/db/test-utils";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  type Actor,
  authenticate,
  changePassword,
  createSite,
  createUser,
  getTenantOverview,
  listAudit,
  listDemoAccounts,
  listSites,
  listUsers,
  registerTenant,
  resolveSession,
  revokeSession,
  ServiceError,
} from "./services";

const SECRET = "test-secret-value-with-32-characters";
const PASSWORD = "Demo1234!";

let db: Database;
let close: () => Promise<void>;
let passwordHash: string;

type TenantFixture = {
  tenantId: string;
  siteId: string;
  adminId: string;
  adminEmail: string;
  operatorId: string;
  operatorEmail: string;
};

async function createTenantFixture(
  name: string,
  slug: string,
  siteCode: string,
): Promise<TenantFixture> {
  const tenantId = randomUUID();
  const siteId = randomUUID();
  const adminId = randomUUID();
  const operatorId = randomUUID();
  const adminEmail = `${slug}.admin@example.test`;
  const operatorEmail = `${slug}.operator@example.test`;

  await db.insert(tenants).values({ id: tenantId, name, slug });
  await db.insert(sites).values({
    id: siteId,
    tenantId,
    code: siteCode,
    name: `${name} site`,
  });
  await db.insert(users).values([
    {
      id: adminId,
      email: adminEmail,
      displayName: `${name} Admin`,
      passwordHash,
    },
    {
      id: operatorId,
      email: operatorEmail,
      displayName: `${name} Operator`,
      passwordHash,
    },
  ]);
  await db.insert(memberships).values([
    { id: randomUUID(), userId: adminId, tenantId, siteId: null, role: "admin_client" },
    { id: randomUUID(), userId: operatorId, tenantId, siteId, role: "operator" },
  ]);

  return { tenantId, siteId, adminId, adminEmail, operatorId, operatorEmail };
}

function actorFor(
  fixture: TenantFixture,
  role: Actor["role"],
  kind: "admin" | "operator" = "admin",
): Actor {
  return {
    userId: kind === "admin" ? fixture.adminId : fixture.operatorId,
    tenantId: fixture.tenantId,
    role,
    siteId: kind === "operator" ? fixture.siteId : null,
  };
}

beforeAll(async () => {
  const testDb = await createTestDatabase();
  db = testDb.db;
  close = () => testDb.client.close();
  passwordHash = await hashPassword(PASSWORD);
});

afterAll(async () => {
  await close();
});

describe("tenant registration", () => {
  it("creates an isolated tenant, admin membership and audit trail", async () => {
    const email = `founder.${randomUUID().slice(0, 8)}@example.test`;
    const result = await registerTenant(db, {
      tenantName: "Atelier Test",
      displayName: "Fondatrice Test",
      email,
      password: PASSWORD,
    });

    expect(result.tenantSlug).toBe("atelier-test");
    expect(result.tenantId).toBeTruthy();
    expect(result.userId).toBeTruthy();

    const [membership] = await db
      .select()
      .from(memberships)
      .where(eq(memberships.userId, result.userId));
    expect(membership?.tenantId).toBe(result.tenantId);
    expect(membership?.role).toBe("admin_client");

    const audit = await db
      .select()
      .from(auditEvents)
      .where(eq(auditEvents.tenantId, result.tenantId));
    expect(audit.map((row) => row.action)).toEqual(
      expect.arrayContaining(["tenant.created", "user.created"]),
    );
  });

  it("suffixes a slug instead of leaking another tenant name", async () => {
    await createTenantFixture("Slug Owner", "slug-owner", "SO1");
    const email = `second.${randomUUID().slice(0, 8)}@example.test`;
    const result = await registerTenant(db, {
      tenantName: "Slug Owner",
      displayName: "Second",
      email,
      password: PASSWORD,
    });

    expect(result.tenantSlug).toBe("slug-owner-2");
  });

  it("rejects a duplicate email", async () => {
    const email = `duplicate.${randomUUID().slice(0, 8)}@example.test`;
    await registerTenant(db, {
      tenantName: "Duplicate One",
      displayName: "First",
      email,
      password: PASSWORD,
    });

    await expect(
      registerTenant(db, {
        tenantName: "Duplicate Two",
        displayName: "Second",
        email,
        password: PASSWORD,
      }),
    ).rejects.toMatchObject({ code: "email_taken", status: 409 });
  });
});

describe("authentication and sessions", () => {
  it("authenticates a valid password and resolves the session", async () => {
    const fixture = await createTenantFixture("Auth", "auth", "AUT");
    const result = await authenticate(
      db,
      { email: fixture.adminEmail, password: PASSWORD },
      SECRET,
    );

    expect(result.user.id).toBe(fixture.adminId);
    expect(result.memberships).toHaveLength(1);
    expect(result.memberships[0]?.tenantId).toBe(fixture.tenantId);

    const resolution = await resolveSession(db, result.token, SECRET);
    expect(resolution?.user.id).toBe(fixture.adminId);
    expect(resolution?.memberships[0]?.role).toBe("admin_client");
  });

  it("records a failed login bound to no tenant", async () => {
    const fixture = await createTenantFixture("Failed", "failed", "FLD");

    await expect(
      authenticate(db, { email: fixture.adminEmail, password: "wrong-password" }, SECRET),
    ).rejects.toBeInstanceOf(ServiceError);

    const rows = await db
      .select()
      .from(auditEvents)
      .where(eq(auditEvents.actorUserId, fixture.adminId));
    const failed = rows.filter((row) => row.action === "auth.login_failed");
    expect(failed).toHaveLength(1);
    expect(failed[0]?.tenantId).toBeNull();
  });

  it("rejects a revoked session", async () => {
    const fixture = await createTenantFixture("Revoke", "revoke", "RVK");
    const result = await authenticate(
      db,
      { email: fixture.adminEmail, password: PASSWORD },
      SECRET,
    );

    await revokeSession(db, result.token, SECRET);

    expect(await resolveSession(db, result.token, SECRET)).toBeNull();
  });

  it("rejects an empty or short secret", async () => {
    const fixture = await createTenantFixture("Secret", "secret", "SCR");
    await expect(
      authenticate(db, { email: fixture.adminEmail, password: PASSWORD }, "short"),
    ).rejects.toMatchObject({ code: "config_error", status: 500 });
  });
});

describe("tenant isolation and permissions", () => {
  it("never returns sites or members of another tenant", async () => {
    const alpha = await createTenantFixture("Alpha", "alpha", "ALP");
    const beta = await createTenantFixture("Beta", "beta", "BET");

    const alphaSites = await listSites(db, actorFor(alpha, "admin_client"));
    expect(alphaSites.map((site) => site.code)).toEqual(["ALP"]);

    const alphaUsers = await listUsers(db, actorFor(alpha, "admin_client"));
    expect(alphaUsers.map((user) => user.email)).toEqual(
      expect.arrayContaining([alpha.adminEmail, alpha.operatorEmail]),
    );
    expect(alphaUsers.map((user) => user.email)).not.toContain(beta.adminEmail);
  });

  it("refuses operator actions requiring admin permissions", async () => {
    const fixture = await createTenantFixture("Forbidden", "forbidden", "FRB");
    const operator = actorFor(fixture, "operator", "operator");

    await expect(listSites(db, operator)).rejects.toMatchObject({
      code: "forbidden",
      status: 403,
    });
    await expect(createSite(db, operator, { code: "NEW", name: "Nouveau" })).rejects.toMatchObject({
      code: "forbidden",
      status: 403,
    });
    await expect(
      createUser(db, operator, {
        email: `nope.${randomUUID().slice(0, 8)}@example.test`,
        displayName: "Nope",
        password: PASSWORD,
        role: "operator",
      }),
    ).rejects.toMatchObject({ code: "forbidden", status: 403 });
  });

  it("scopes audit queries to the active tenant", async () => {
    const alpha = await createTenantFixture("Audit Alpha", "audit-alpha", "AAA");
    const beta = await createTenantFixture("Audit Beta", "audit-beta", "BBB");
    const alphaActor = actorFor(alpha, "admin_client");

    await createSite(db, alphaActor, { code: "A2", name: "Alpha deux" });
    await createSite(db, actorFor(beta, "admin_client"), { code: "B2", name: "Beta deux" });

    const rows = await listAudit(db, alphaActor, { query: "site.created" });
    expect(rows.length).toBeGreaterThan(0);

    const alphaSiteIds = new Set(
      (await db.select().from(sites).where(eq(sites.tenantId, alpha.tenantId))).map(
        (site) => site.id,
      ),
    );
    expect(rows.every((row) => alphaSiteIds.has(row.entityId ?? ""))).toBe(true);
  });

  it("validates that a user site belongs to the tenant", async () => {
    const alpha = await createTenantFixture("Site Check", "site-check", "SCK");
    const beta = await createTenantFixture("Beta Site", "beta-site", "BST");

    await expect(
      createUser(db, actorFor(alpha, "admin_client"), {
        email: `cross.${randomUUID().slice(0, 8)}@example.test`,
        displayName: "Cross Site",
        password: PASSWORD,
        role: "operator",
        siteId: beta.siteId,
      }),
    ).rejects.toMatchObject({ code: "invalid_site", status: 400 });
  });

  it("computes overview counts only for the active tenant", async () => {
    const fixture = await createTenantFixture("Overview", "overview", "OVW");
    await createSite(db, actorFor(fixture, "admin_client"), { code: "OV2", name: "Deux" });

    const overview = await getTenantOverview(db, actorFor(fixture, "admin_client"));
    expect(overview.sites).toBe(2);
    expect(overview.users).toBe(2);
    expect(overview.roles).toBe(2);
  });
});

describe("password rotation", () => {
  it("revokes other sessions, keeps the current one and records the event", async () => {
    const fixture = await createTenantFixture("Password", "password", "PWD");
    const first = await authenticate(db, { email: fixture.adminEmail, password: PASSWORD }, SECRET);
    const second = await authenticate(
      db,
      { email: fixture.adminEmail, password: PASSWORD },
      SECRET,
    );

    const resolution = await resolveSession(db, first.token, SECRET);
    expect(resolution).not.toBeNull();

    const result = await changePassword(
      db,
      {
        userId: fixture.adminId,
        tenantId: fixture.tenantId,
        role: "admin_client",
        siteId: null,
        sessionId: resolution?.sessionId,
      },
      { currentPassword: PASSWORD, newPassword: "Nouveau1234!" },
    );

    expect(result.revokedSessions).toBe(1);
    expect(await resolveSession(db, first.token, SECRET)).not.toBeNull();
    expect(await resolveSession(db, second.token, SECRET)).toBeNull();

    await expect(
      authenticate(db, { email: fixture.adminEmail, password: PASSWORD }, SECRET),
    ).rejects.toMatchObject({ code: "invalid_credentials" });
    await expect(
      authenticate(db, { email: fixture.adminEmail, password: "Nouveau1234!" }, SECRET),
    ).resolves.toBeTruthy();

    const audit = await listAudit(
      db,
      {
        userId: fixture.adminId,
        tenantId: fixture.tenantId,
        role: "admin_client",
        siteId: null,
      },
      { query: "auth.password_changed" },
    );
    expect(audit).toHaveLength(1);
  });

  it("refuses an incorrect current password", async () => {
    const fixture = await createTenantFixture("Bad Password", "bad-password", "BPW");
    await expect(
      changePassword(
        db,
        {
          userId: fixture.adminId,
          tenantId: fixture.tenantId,
          role: "admin_client",
          siteId: null,
        },
        { currentPassword: "incorrect", newPassword: "Nouveau1234!" },
      ),
    ).rejects.toMatchObject({ code: "current_password_invalid", status: 400 });
  });
});

describe("demo account listing", () => {
  it("only exposes the demo tenant and displayable roles", async () => {
    const fixture = await createTenantFixture("RAMAQS Démo", DEMO_TENANT_SLUG, "DEM");

    const consultantId = randomUUID();
    await db.insert(users).values({
      id: consultantId,
      email: `consultant.${randomUUID().slice(0, 8)}@example.test`,
      displayName: "Consultant Test",
      passwordHash,
    });
    await db.insert(memberships).values({
      id: randomUUID(),
      userId: consultantId,
      tenantId: fixture.tenantId,
      siteId: null,
      role: "consultant",
    });

    const accounts = await listDemoAccounts(db);
    expect(accounts).toHaveLength(2);
    expect(accounts.every((account) => account.tenantName === "RAMAQS Démo")).toBe(true);
    expect(accounts.every((account) => account.role !== "consultant")).toBe(true);
  });
});
