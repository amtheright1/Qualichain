import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { hashPassword } from "@qualichain/auth";
import { ensureApqpDemoTemplate } from "@qualichain/db/apqp-template";
import {
  accountTokens,
  apqpProjectTemplates,
  auditEvents,
  invitations,
  memberships,
  projects,
  projectTeamMembers,
  projectTeamRoles,
  sessions,
  sites,
  tenantRoles,
  tenants,
  users,
} from "@qualichain/db/schema";
import { createTestDatabase } from "@qualichain/db/test-utils";
import { hasPermission, ROLES } from "@qualichain/domain";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { safeRedirectPath } from "../lib/form-state";
import {
  acceptInvitation,
  administrateOrganization,
  disablePlatformAdministrator,
  getInvitationPreview,
  inviteCollaborator,
  manageInvitation,
  requestOrganization,
  requestReset,
  resetPassword,
  verifyOrganizationEmail,
} from "./account-governance";
import {
  assertProjectManage,
  assertProjectRead,
  assignProjectMember,
  canUseProjectModule,
  createProjectFromTemplate,
  getApqpProject,
  listApqpProjects,
} from "./apqp-services";
import { getOperationalDashboard } from "./dashboard-services";
import { createFmea, listFmeas } from "./fmea-services";
import {
  advanceOnboarding,
  assignScopedProjectRole,
  sanitizeImage,
  saveIndustrialSite,
  saveTenantRole,
  setCollaboratorAccess,
  setCollaboratorSites,
  setOrganizationRole,
  updateOrganization,
} from "./organization-governance";
import { type Actor, authenticate, resolveSession, revokeSession } from "./services";

const SECRET = "test-only-governance-secret";
const PASSWORD = "Example-password-for-tests!";
let handle: Awaited<ReturnType<typeof createTestDatabase>>;
let hash: string;

beforeAll(async () => {
  [handle, hash] = await Promise.all([createTestDatabase(), hashPassword(PASSWORD)]);
});
afterAll(async () => handle?.client.close());

async function fixture(name: string) {
  const { db } = handle;
  const tenantId = randomUUID();
  const userId = randomUUID();
  const siteId = randomUUID();
  const email = `${userId}@example.test`;
  await db.insert(tenants).values({ id: tenantId, slug: tenantId, name });
  await db.insert(users).values({ id: userId, email, displayName: name, passwordHash: hash });
  await db.insert(sites).values({ id: siteId, tenantId, code: "TEST", name });
  await db.insert(memberships).values({ id: randomUUID(), userId, tenantId, role: "admin_client" });
  return {
    userId,
    tenantId,
    role: "admin_client",
    siteId: null,
    testSiteId: siteId,
    email,
  } satisfies Actor & { testSiteId: string; email: string };
}

function present<T>(value: T | null | undefined): T {
  if (value == null) throw new Error("Expected a test fixture or token");
  return value;
}

describe("governance lifecycle", () => {
  it("requires verified email and a separately provisioned administrator, then resumes onboarding", async () => {
    const { db } = handle;
    const email = "applicant@example.test";
    const request = {
      tenantName: "Northwind Precision",
      tradeName: "Northwind",
      sector: "mechanical",
      country: "MA",
      city: "Rabat",
      address: "",
      website: "",
      contactEmail: email,
      phone: "",
      firstName: "Nora",
      lastName: "Example",
      jobTitle: "",
      email,
      password: PASSWORD,
      confirmPassword: PASSWORD,
    } as const;
    const mail = await requestOrganization(db, request, "fr", SECRET);
    expect(mail?.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const [pending] = await db.select().from(tenants).where(eq(tenants.name, request.tenantName));
    expect(pending).toMatchObject({
      status: "pending",
      onboardingStep: 1,
      profile: { timeZone: "Africa/Casablanca" },
    });
    await expect(authenticate(db, { email, password: PASSWORD }, SECRET)).rejects.toMatchObject({
      code: "invalid_credentials",
    });
    const ordinaryAdmin = await fixture("Ordinary admin");
    await expect(
      administrateOrganization(db, ordinaryAdmin.userId, present(pending).id, "activate", "Review"),
    ).rejects.toMatchObject({ code: "forbidden" });
    const platformId = randomUUID();
    await db.insert(users).values({
      id: platformId,
      email: "platform@example.test",
      displayName: "Platform",
      passwordHash: hash,
      platformAdmin: true,
    });
    await expect(
      administrateOrganization(db, platformId, present(pending).id, "activate", "Review"),
    ).rejects.toMatchObject({ code: "invalid_input" });
    await expect(
      verifyOrganizationEmail(db, present(mail?.token), "incorrect", SECRET),
    ).rejects.toMatchObject({ code: "invalid_credentials" });
    await verifyOrganizationEmail(db, present(mail?.token), PASSWORD, SECRET);
    await expect(
      verifyOrganizationEmail(db, present(mail?.token), PASSWORD, SECRET),
    ).rejects.toMatchObject({ code: "invalid_token" });
    const waiting = await authenticate(db, { email, password: PASSWORD }, SECRET);
    expect(waiting.memberships).toHaveLength(0);
    await administrateOrganization(
      db,
      platformId,
      present(pending).id,
      "activate",
      "Identity reviewed",
    );
    const loggedIn = await resolveSession(db, waiting.token, SECRET);
    expect(loggedIn?.memberships[0]).toMatchObject({
      tenantId: present(pending).id,
      onboardingStep: 1,
      role: "admin_client",
    });
    const actor: Actor = {
      userId: waiting.user.id,
      tenantId: present(pending).id,
      role: "admin_client",
      siteId: null,
    };
    await expect(advanceOnboarding(db, actor, 7)).rejects.toMatchObject({ code: "invalid_input" });
    await updateOrganization(db, actor, { step: 1, profile: { tradeName: "Precision" } });
    await updateOrganization(db, actor, {
      step: 2,
      profile: { language: "en", timeZone: "Asia/Dubai" },
    });
    await updateOrganization(db, actor, { step: 3, profile: { standards: ["ISO 9001"] } });
    await expect(advanceOnboarding(db, actor, 4)).rejects.toMatchObject({
      code: "onboarding_sites",
    });
    await saveIndustrialSite(db, actor, {
      code: "RABAT",
      name: "Plant",
      type: "factory",
      country: "MA",
      city: "Rabat",
      address: "",
      manager: "",
      timeZone: "",
      description: "",
      status: "active",
    });
    for (const step of [4, 5, 6, 7]) await advanceOnboarding(db, actor, step);
    expect((await resolveSession(db, waiting.token, SECRET))?.memberships[0]?.onboardingStep).toBe(
      8,
    );
    await administrateOrganization(
      db,
      platformId,
      present(pending).id,
      "suspend",
      "Administrative review",
    );
    expect((await resolveSession(db, waiting.token, SECRET))?.memberships).toEqual([]);
    await administrateOrganization(
      db,
      platformId,
      present(pending).id,
      "reactivate",
      "Review closed",
    );
    expect((await resolveSession(db, waiting.token, SECRET))?.memberships).toEqual([]);
    expect(
      (await authenticate(db, { email, password: PASSWORD }, SECRET)).memberships,
    ).toHaveLength(1);
  });

  it("expires invitations, rotates links, attaches existing accounts and isolates the membership", async () => {
    const { db } = handle;
    const org = await fixture("Invitation target");
    const other = await fixture("Collaborator home");
    const two = randomUUID();
    await db
      .insert(sites)
      .values({ id: two, tenantId: org.tenantId, code: "TWO", name: "Second site" });
    const details = {
      email: other.email,
      firstName: "Alex",
      lastName: "Example",
      jobTitle: "Quality",
      message: "",
      administrator: false,
      siteIds: [org.testSiteId, two],
    };
    await expect(
      inviteCollaborator(db, org, { ...details, siteIds: [other.testSiteId] }, "fr", SECRET),
    ).rejects.toMatchObject({ code: "invalid_site" });
    const first = await inviteCollaborator(db, org, details, "fr", SECRET);
    const [record] = await db
      .select()
      .from(invitations)
      .where(eq(invitations.tenantId, org.tenantId));
    await db
      .update(invitations)
      .set({ expiresAt: new Date(0) })
      .where(eq(invitations.id, present(record).id));
    expect(await getInvitationPreview(db, present(first?.token), SECRET)).toBeNull();
    const second = await manageInvitation(db, org, present(record).id, "resend", SECRET);
    const third = await manageInvitation(db, org, present(record).id, "resend", SECRET);
    expect(await getInvitationPreview(db, present(second?.token), SECRET)).toBeNull();
    await expect(
      acceptInvitation(db, present(third?.token), { password: "bad" }, SECRET),
    ).rejects.toMatchObject({ code: "invalid_credentials" });
    const results = await Promise.allSettled([
      acceptInvitation(db, present(third?.token), { password: PASSWORD }, SECRET),
      acceptInvitation(db, present(third?.token), { password: PASSWORD }, SECRET),
    ]);
    expect(results.filter((entry) => entry.status === "fulfilled")).toHaveLength(1);
    const session = await authenticate(db, { email: other.email, password: PASSWORD }, SECRET);
    expect(
      session.memberships
        .filter((row) => row.tenantId === org.tenantId)
        .map((row) => row.siteId)
        .sort(),
    ).toEqual([org.testSiteId, two].sort());
    await expect(
      setCollaboratorSites(db, org, other.userId, [other.testSiteId]),
    ).rejects.toMatchObject({ code: "invalid_site" });
    await setCollaboratorSites(db, org, other.userId, [two]);
    await expect(
      setCollaboratorAccess(db, org, org.userId, "suspended", "Review"),
    ).rejects.toMatchObject({ code: "last_admin" });
    await setCollaboratorAccess(db, org, other.userId, "suspended", "Review");
    expect(
      (await resolveSession(db, session.token, SECRET))?.memberships.map((row) => row.tenantId),
    ).toEqual([other.tenantId]);
    await setCollaboratorAccess(db, org, other.userId, "active", "Review complete");
    expect(
      (await resolveSession(db, session.token, SECRET))?.memberships.map((row) => row.tenantId),
    ).toEqual([other.tenantId]);
    const fresh = await authenticate(db, { email: other.email, password: PASSWORD }, SECRET);
    expect(fresh.memberships.map((row) => row.siteId)).toContain(two);
    expect(fresh.memberships.map((row) => row.siteId)).not.toContain(org.testSiteId);
    const cancel = await inviteCollaborator(
      db,
      org,
      { ...details, email: "cancel@example.test" },
      "fr",
      SECRET,
    );
    const [cancelled] = await db
      .select()
      .from(invitations)
      .where(eq(invitations.email, "cancel@example.test"));
    await manageInvitation(db, org, present(cancelled).id, "cancel", SECRET);
    expect(await getInvitationPreview(db, present(cancel?.token), SECRET)).toBeNull();
  });

  it("revokes sessions on reset, rejects the used link and refuses demo identities in production", async () => {
    const { db } = handle;
    const org = await fixture("Password recovery");
    await expect(
      authenticate(db, { email: org.email, password: "incorrect" }, SECRET),
    ).rejects.toMatchObject({ code: "invalid_credentials" });
    const original = await authenticate(db, { email: org.email, password: PASSWORD }, SECRET);
    const expired = await requestReset(db, org.email, "en", SECRET);
    await db
      .update(accountTokens)
      .set({ expiresAt: new Date(0) })
      .where(and(eq(accountTokens.email, org.email), eq(accountTokens.purpose, "reset")));
    await expect(
      resetPassword(db, present(expired?.token), "Example-changed-password!", SECRET),
    ).rejects.toMatchObject({ code: "invalid_token" });
    const link = await requestReset(db, org.email, "en", SECRET);
    await resetPassword(db, present(link?.token), "Example-changed-password!", SECRET);
    await expect(
      resetPassword(db, present(link?.token), "Example-changed-password!", SECRET),
    ).rejects.toMatchObject({ code: "invalid_token" });
    expect(await resolveSession(db, original.token, SECRET)).toBeNull();
    const current = await authenticate(
      db,
      { email: org.email, password: "Example-changed-password!" },
      SECRET,
    );
    await db.update(users).set({ isDemo: true }).where(eq(users.id, org.userId));
    vi.stubEnv("NODE_ENV", "production");
    try {
      expect(await resolveSession(db, current.token, SECRET)).toBeNull();
      await expect(
        authenticate(db, { email: org.email, password: "Example-changed-password!" }, SECRET),
      ).rejects.toMatchObject({ code: "invalid_credentials" });
    } finally {
      vi.unstubAllEnvs();
    }
    await revokeSession(db, current.token, SECRET);
    expect(await resolveSession(db, current.token, SECRET)).toBeNull();
    const [row] = await db.select().from(sessions).where(eq(sessions.userId, org.userId));
    expect(row?.revokedAt).toBeInstanceOf(Date);
  });

  it("combines project roles only in their own project and refuses foreign or elevated grants", async () => {
    const { db } = handle;
    const org = await fixture("Project tenant");
    const other = await fixture("Other tenant");
    const personId = randomUUID();
    const memberId = randomUUID();
    await db.insert(users).values({
      id: personId,
      email: `${personId}@example.test`,
      displayName: "Project collaborator",
      passwordHash: hash,
    });
    await db.insert(memberships).values({
      id: memberId,
      userId: personId,
      tenantId: org.tenantId,
      siteId: org.testSiteId,
      role: "collaborator",
    });
    const scope: Actor = {
      userId: personId,
      tenantId: org.tenantId,
      siteId: org.testSiteId,
      role: "collaborator",
    };
    const [a, b, c, foreign] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()] as const;
    await db.insert(projects).values([
      ...[a, b, c].map((id, index) => ({
        id,
        tenantId: org.tenantId,
        siteId: org.testSiteId,
        code: `P${index}`,
        name: `Project ${index}`,
      })),
      {
        id: foreign,
        tenantId: other.tenantId,
        siteId: other.testSiteId,
        code: "FOREIGN",
        name: "Foreign project",
      },
    ]);
    await expect(
      saveTenantRole(db, org, {
        name: "Escalated",
        description: "",
        permissions: ["tenant:manage"],
        status: "active",
      }),
    ).rejects.toMatchObject({ code: "invalid_input" });
    await saveTenantRole(db, org, {
      name: "Project lead",
      description: "",
      permissions: [
        "apqp:read",
        "apqp:manage",
        "fmea:read",
        "fmea:manage",
        "control_plan:read",
        "control_plan:manage",
        "msa:read",
        "msa:manage",
        "quality:read",
        "quality:write",
        "ppap:read",
        "ppap:manage",
        "mobile:use",
      ],
      status: "active",
    });
    await saveTenantRole(db, org, {
      name: "Quality reviewer",
      description: "",
      permissions: [
        "apqp:read",
        "fmea:read",
        "control_plan:read",
        "msa:read",
        "quality:read",
        "ppap:read",
      ],
      status: "active",
    });
    const { tenantRoles } = await import("@qualichain/db/schema");
    const roles = await db.select().from(tenantRoles).where(eq(tenantRoles.tenantId, org.tenantId));
    const lead = present(roles.find((role) => role.name === "Project lead"));
    const quality = present(roles.find((role) => role.name === "Quality reviewer"));
    await saveTenantRole(db, other, {
      name: lead.name,
      description: "",
      permissions: [],
      status: "active",
    });
    await expect(saveTenantRole(db, other, { ...lead })).rejects.toMatchObject({
      code: "invalid_input",
    });
    await expect(
      assignScopedProjectRole(db, org, foreign, memberId, lead.id, false),
    ).rejects.toMatchObject({ code: "invalid_input" });
    await expect(
      assignScopedProjectRole(db, scope, a, memberId, lead.id, false),
    ).rejects.toMatchObject({ code: "forbidden" });
    await assignScopedProjectRole(db, org, a, memberId, lead.id, false);
    await assignScopedProjectRole(db, org, b, memberId, quality.id, false);
    expect((await listApqpProjects(db, scope)).map((entry) => entry.id)).toEqual([a, b]);
    await assertProjectManage(db, scope, a);
    await assertProjectRead(db, scope, b);
    const draft = {
      code: "DFMEA-1",
      name: "Example draft",
      type: "dfmea",
      description: null,
    } as const;
    await createFmea(db, scope, { ...draft, projectId: a });
    expect(await listFmeas(db, scope, a)).toHaveLength(1);
    expect(await listFmeas(db, scope, b)).toHaveLength(0);
    await expect(createFmea(db, scope, { ...draft, projectId: b })).rejects.toMatchObject({
      code: "forbidden",
    });
    await expect(listFmeas(db, scope, c)).rejects.toMatchObject({ code: "forbidden" });
    for (const permission of [
      "control_plan:manage",
      "msa:manage",
      "quality:write",
      "ppap:manage",
      "mobile:use",
    ] as const) {
      expect(await canUseProjectModule(db, scope, a, permission)).toBe(true);
      expect(await canUseProjectModule(db, scope, b, permission)).toBe(false);
      expect(await canUseProjectModule(db, scope, c, permission)).toBe(false);
    }
    expect((await getOperationalDashboard(db, scope)).projects.map(({ id }) => id)).toEqual([a, b]);
    await expect(assertProjectManage(db, scope, b)).rejects.toMatchObject({ code: "forbidden" });
    await expect(assertProjectRead(db, scope, c)).rejects.toMatchObject({
      code: "project_access_denied",
    });
    await expect(assertProjectRead(db, scope, foreign)).rejects.toMatchObject({
      code: "invalid_project",
    });
    for (const narrow of ["quality:measure", "quality:capability"] as const) {
      await saveTenantRole(db, org, {
        ...lead,
        permissions: ["apqp:read", "msa:read", "quality:read", narrow],
      });
      expect(await canUseProjectModule(db, scope, a, narrow)).toBe(true);
      expect(await canUseProjectModule(db, scope, a, "quality:write")).toBe(false);
      expect(
        await canUseProjectModule(
          db,
          scope,
          a,
          narrow === "quality:measure" ? "quality:capability" : "quality:measure",
        ),
      ).toBe(false);
      expect(await canUseProjectModule(db, scope, b, narrow)).toBe(false);
    }
    await saveTenantRole(db, org, { ...lead, status: "inactive" });
    await expect(assertProjectRead(db, scope, a)).rejects.toMatchObject({
      code: "project_access_denied",
    });
    await assignScopedProjectRole(db, org, b, memberId, quality.id, true);
    expect(await listApqpProjects(db, scope)).toHaveLength(0);
    await expect(listFmeas(db, scope, b)).rejects.toMatchObject({ code: "forbidden" });
  });

  it("delegates project team management only within the holder's project and assignable rights", async () => {
    const { db } = handle;
    const org = await fixture("Delegation");
    const foreign = await fixture("Foreign delegation");
    const secondSite = randomUUID();
    await db.insert(sites).values({
      id: secondSite,
      tenantId: org.tenantId,
      code: "OTHER",
      name: "Other site",
    });
    const [otherProject, foreignProject] = [randomUUID(), randomUUID()];
    await ensureApqpDemoTemplate(db, org.tenantId);
    const [template] = await db
      .select()
      .from(apqpProjectTemplates)
      .where(eq(apqpProjectTemplates.tenantId, org.tenantId));
    const { id: project } = await createProjectFromTemplate(db, org, {
      code: "D1",
      name: "Delegated project",
      siteId: org.testSiteId,
      templateId: present(template).id,
      teamMembershipIds: [],
    });
    await db.insert(projects).values([
      {
        id: otherProject,
        code: "D2",
        name: "Unassigned project",
        tenantId: org.tenantId,
        siteId: org.testSiteId,
      },
      {
        id: foreignProject,
        code: "F1",
        name: "Foreign project",
        tenantId: foreign.tenantId,
        siteId: foreign.testSiteId,
      },
    ]);
    async function collaborator(tenantId = org.tenantId, siteId = org.testSiteId, jobTitle = "") {
      const userId = randomUUID();
      const membershipId = randomUUID();
      await db.insert(users).values({
        id: userId,
        email: `${userId}@example.test`,
        displayName: jobTitle || "Test member",
        passwordHash: hash,
        profile: { jobTitle },
      });
      await db
        .insert(memberships)
        .values({ id: membershipId, userId, tenantId, siteId, role: "collaborator" });
      return {
        membershipId,
        actor: { userId, tenantId, siteId, role: "collaborator" } satisfies Actor,
      };
    }
    const [lead, member, methods, metrologist, peer, wrongSite, foreignMember] = await Promise.all([
      collaborator(org.tenantId, org.testSiteId, "Chef de projet"),
      collaborator(org.tenantId, org.testSiteId, "Ingénieur qualité"),
      collaborator(org.tenantId, org.testSiteId, "Ingénieur méthodes"),
      collaborator(org.tenantId, org.testSiteId, "Métrologue"),
      collaborator(),
      collaborator(org.tenantId, secondSite),
      collaborator(foreign.tenantId, foreign.testSiteId),
    ]);
    const role = { description: "", status: "active" } as const;
    await expect(
      saveTenantRole(db, org, {
        ...role,
        name: "Incomplete",
        permissions: ["project:team_manage"],
      }),
    ).rejects.toMatchObject({ code: "invalid_input" });
    expect(ROLES.some((legacy) => hasPermission(legacy, "project:team_manage"))).toBe(false);
    await saveTenantRole(db, org, {
      ...role,
      name: "Lead",
      permissions: ["project:team_manage", "apqp:read", "apqp:manage", "fmea:read", "msa:read"],
    });
    await saveTenantRole(db, org, { ...role, name: "Read", permissions: ["apqp:read"] });
    await saveTenantRole(db, org, {
      ...role,
      name: "Schedule",
      permissions: ["apqp:read", "apqp:manage"],
    });
    await saveTenantRole(db, org, {
      ...role,
      name: "Quality",
      permissions: ["apqp:read", "fmea:read"],
    });
    await saveTenantRole(db, org, {
      ...role,
      name: "Metrology",
      permissions: ["apqp:read", "msa:read"],
    });
    await saveTenantRole(db, org, { ...role, name: "Outside rights", permissions: ["ppap:read"] });
    await saveTenantRole(db, foreign, { ...role, name: "Read", permissions: ["apqp:read"] });
    const roles = await db.select().from(tenantRoles);
    const find = (name: string, tenantId = org.tenantId) =>
      present(roles.find((item) => item.name === name && item.tenantId === tenantId)).id;
    const reader = find("Read");
    const manager = find("Lead");
    const scheduler = find("Schedule");
    await expect(
      assignScopedProjectRole(db, org, project, lead.membershipId, reader, false, undefined, true),
    ).rejects.toMatchObject({ code: "invalid_input" });
    await assignScopedProjectRole(
      db,
      org,
      project,
      lead.membershipId,
      manager,
      false,
      undefined,
      true,
    );
    expect(await getApqpProject(db, org, project)).toMatchObject({
      ownerUserId: lead.actor.userId,
      ownerName: "Chef de projet",
    });
    await assignScopedProjectRole(db, org, project, peer.membershipId, scheduler, false);
    const administratorSiteMembership = randomUUID();
    await db.insert(memberships).values({
      id: administratorSiteMembership,
      userId: org.userId,
      tenantId: org.tenantId,
      siteId: org.testSiteId,
      role: "collaborator",
    });
    await expect(
      assignScopedProjectRole(db, peer.actor, project, member.membershipId, reader, false),
    ).rejects.toMatchObject({ code: "forbidden" });
    await expect(
      assignProjectMember(db, peer.actor, {
        projectId: project,
        membershipId: member.membershipId,
      }),
    ).rejects.toMatchObject({ code: "forbidden" });
    for (const [projectId, membershipId, roleId, code] of [
      [project, lead.membershipId, reader, "forbidden"],
      [project, administratorSiteMembership, reader, "forbidden"],
      [project, member.membershipId, manager, "forbidden"],
      [project, member.membershipId, find("Outside rights"), "forbidden"],
      [project, member.membershipId, find("Read", foreign.tenantId), "invalid_input"],
      [project, wrongSite.membershipId, reader, "invalid_project_member"],
      [project, foreignMember.membershipId, reader, "invalid_project_member"],
      [otherProject, member.membershipId, reader, "forbidden"],
      [foreignProject, foreignMember.membershipId, reader, "forbidden"],
    ] as const) {
      await expect(
        assignScopedProjectRole(db, lead.actor, projectId, membershipId, roleId, false),
      ).rejects.toMatchObject({ code });
    }
    await expect(
      assignScopedProjectRole(
        db,
        lead.actor,
        project,
        member.membershipId,
        reader,
        false,
        undefined,
        true,
      ),
    ).rejects.toMatchObject({ code: "forbidden" });
    await expect(
      saveTenantRole(db, lead.actor, { ...role, name: "Unauthorized", permissions: ["apqp:read"] }),
    ).rejects.toMatchObject({ code: "forbidden" });
    const quality = find("Quality");
    const metrology = find("Metrology");
    await assignScopedProjectRole(db, lead.actor, project, member.membershipId, quality, false);
    await assignScopedProjectRole(db, lead.actor, project, methods.membershipId, scheduler, false);
    await assignScopedProjectRole(
      db,
      lead.actor,
      project,
      metrologist.membershipId,
      metrology,
      false,
    );
    await assertProjectRead(db, member.actor, project);
    expect(await canUseProjectModule(db, member.actor, project, "fmea:read")).toBe(true);
    expect(await canUseProjectModule(db, metrologist.actor, project, "msa:read")).toBe(true);
    await assertProjectManage(db, methods.actor, project);
    await assignScopedProjectRole(
      db,
      lead.actor,
      project,
      member.membershipId,
      scheduler,
      false,
      quality,
    );
    await assertProjectManage(db, member.actor, project);
    await expect(
      assignScopedProjectRole(db, lead.actor, project, member.membershipId, reader, false, reader),
    ).rejects.toMatchObject({ code: "invalid_input" });
    await assignScopedProjectRole(db, org, project, member.membershipId, manager, false);
    await expect(
      assignScopedProjectRole(db, lead.actor, project, member.membershipId, reader, false),
    ).rejects.toMatchObject({ code: "forbidden" });
    await expect(
      assignScopedProjectRole(db, lead.actor, project, member.membershipId, null, true),
    ).rejects.toMatchObject({ code: "forbidden" });
    await assignScopedProjectRole(db, org, project, member.membershipId, manager, true);
    await assignScopedProjectRole(db, lead.actor, project, member.membershipId, null, true);
    await expect(assertProjectRead(db, member.actor, project)).rejects.toMatchObject({
      code: "project_access_denied",
    });
    const [teamRow] = await db
      .select()
      .from(projectTeamMembers)
      .where(eq(projectTeamMembers.membershipId, member.membershipId));
    expect(teamRow?.roleManaged).toBe(true);
    expect(
      await db
        .select()
        .from(projectTeamRoles)
        .where(eq(projectTeamRoles.teamMemberId, present(teamRow).id)),
    ).toEqual([]);
    const history = await db
      .select()
      .from(auditEvents)
      .where(and(eq(auditEvents.tenantId, org.tenantId), eq(auditEvents.entityId, project)));
    expect(history).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ action: "apqp.project.created", actorUserId: org.userId }),
        expect.objectContaining({
          action: "project.lead_designated",
          actorUserId: org.userId,
          metadata: expect.objectContaining({
            userId: lead.actor.userId,
            previousOwnerUserId: org.userId,
          }),
        }),
        expect.objectContaining({
          action: "project.role_replaced",
          actorUserId: lead.actor.userId,
        }),
        expect.objectContaining({
          action: "project.member_removed",
          actorUserId: lead.actor.userId,
        }),
      ]),
    );
  });

  it("retains verified requests and data through decline, reconsideration and archive restoration", async () => {
    const { db } = handle;
    const platform = await fixture("Lifecycle platform");
    await db.update(users).set({ platformAdmin: true }).where(eq(users.id, platform.userId));
    const email = "restoration@example.test";
    const request = {
      tenantName: "Restoration test",
      tradeName: "",
      sector: "mechanical",
      country: "MA",
      city: "Rabat",
      contactEmail: email,
      website: "",
      address: "",
      phone: "",
      firstName: "Case",
      lastName: "Restoration",
      jobTitle: "",
      email,
      password: PASSWORD,
      confirmPassword: PASSWORD,
    } as const;
    const first = await requestOrganization(db, request, "fr", SECRET);
    const [row] = await db.select().from(tenants).where(eq(tenants.name, request.tenantName));
    const id = present(row).id;
    const drive = (action: Parameters<typeof administrateOrganization>[3]) =>
      administrateOrganization(db, platform.userId, id, action, "Decision for test", SECRET);
    const second = await drive("resend");
    await expect(
      verifyOrganizationEmail(db, present(first?.token), PASSWORD, SECRET),
    ).rejects.toMatchObject({ code: "invalid_token" });
    await verifyOrganizationEmail(db, present(second?.token), PASSWORD, SECRET);
    await expect(drive("reject")).resolves.toMatchObject({
      kind: "organization_rejected",
      to: email,
    });
    await expect(drive("activate")).rejects.toMatchObject({ code: "invalid_input" });
    await drive("archive");
    await drive("restore");
    const [declined] = await db.select().from(tenants).where(eq(tenants.id, id));
    expect(declined).toMatchObject({ status: "rejected", verifiedAt: expect.any(Date) });
    await drive("reconsider");
    await expect(drive("activate")).resolves.toMatchObject({ kind: "organization_active" });
    const access = await authenticate(db, { email, password: PASSWORD }, SECRET);
    const admin = present(access.memberships.find(({ tenantId }) => tenantId === id));
    const siteId = randomUUID();
    await db
      .insert(sites)
      .values({ id: siteId, tenantId: id, code: "KEEP", name: "Preserved site" });
    await drive("suspend");
    await drive("archive");
    await drive("restore");
    expect((await resolveSession(db, access.token, SECRET))?.memberships).toEqual([]);
    expect((await db.select().from(sites).where(eq(sites.id, siteId)))[0]?.name).toBe(
      "Preserved site",
    );
    await drive("reactivate");
    expect((await resolveSession(db, access.token, SECRET))?.memberships).toEqual([]);
    const newSession = await authenticate(db, { email, password: PASSWORD }, SECRET);
    expect(newSession.memberships.find(({ tenantId }) => tenantId === id)?.id).toBe(admin.id);
  });

  it("preserves the last platform administrator and revokes a disabled administrator's sessions", async () => {
    const { db } = handle;
    const operator = await fixture("Platform operator");
    const target = await fixture("Platform target");
    for (const administrator of [operator, target]) {
      await db.update(users).set({ platformAdmin: true }).where(eq(users.id, administrator.userId));
    }
    const session = await authenticate(db, { email: target.email, password: PASSWORD }, SECRET);
    await expect(
      disablePlatformAdministrator(db, operator.userId, operator.userId, "Self"),
    ).rejects.toMatchObject({ code: "invalid_input" });
    await disablePlatformAdministrator(db, operator.userId, target.userId, "Lifecycle test");
    expect(await resolveSession(db, session.token, SECRET)).toBeNull();
    await expect(
      disablePlatformAdministrator(db, target.userId, operator.userId, "Disabled operator"),
    ).rejects.toMatchObject({ code: "forbidden" });
  });

  it("persists invitation suggestions and resolves organization roles from the current catalog", async () => {
    const { db } = handle;
    const org = await fixture("Invitation catalog");
    const draft = { description: "", status: "active" } as const;
    await saveTenantRole(db, org, {
      ...draft,
      name: "Audit reader",
      permissions: ["audit:read"],
      scope: "organization",
    });
    await saveTenantRole(db, org, {
      ...draft,
      name: "APQP reader",
      permissions: ["apqp:read"],
      scope: "project",
    });
    const { tenantRoles } = await import("@qualichain/db/schema");
    const roles = await db.select().from(tenantRoles).where(eq(tenantRoles.tenantId, org.tenantId));
    const reader = present(roles.find((role) => role.scope === "organization"));
    const suggestion = present(roles.find((role) => role.scope === "project"));
    const invitation = {
      email: "team-role-recipient@example.test",
      firstName: "Personnel",
      lastName: "Test",
      jobTitle: "Responsable méthodes",
      message: "",
      administrator: false,
      siteScope: "all",
      siteIds: [],
      organizationRoleId: reader.id,
      suggestedProjectRoleId: suggestion.id,
    } as const;
    await expect(
      inviteCollaborator(
        db,
        org,
        { ...invitation, siteIds: [], siteScope: "selected" },
        "fr",
        SECRET,
      ),
    ).rejects.toMatchObject({ code: "invalid_input" });
    const mail = await inviteCollaborator(db, org, { ...invitation, siteIds: [] }, "fr", SECRET);
    await acceptInvitation(
      db,
      present(mail.token),
      { password: "", newPassword: PASSWORD },
      SECRET,
    );
    const authenticated = await authenticate(
      db,
      { email: invitation.email, password: PASSWORD },
      SECRET,
    );
    const membership = present(authenticated.memberships[0]);
    expect(membership.organizationPermissions).toEqual(["audit:read"]);
    const [saved] = await db.select().from(memberships).where(eq(memberships.id, membership.id));
    expect(saved?.suggestedProjectRoleId).toBe(suggestion.id);
    expect(
      await listApqpProjects(db, {
        userId: authenticated.user.id,
        tenantId: org.tenantId,
        siteId: null,
        role: "collaborator",
      }),
    ).toEqual([]);
    await saveTenantRole(db, org, { ...reader, status: "inactive" });
    expect(
      (await resolveSession(db, authenticated.token, SECRET))?.memberships[0]
        ?.organizationPermissions,
    ).toBeUndefined();
    await setOrganizationRole(db, org, authenticated.user.id, null);
    await setCollaboratorSites(db, org, authenticated.user.id, [], "none");
    const reconnected = await authenticate(
      db,
      { email: invitation.email, password: PASSWORD },
      SECRET,
    );
    expect(reconnected.memberships[0]?.industrialAccess).toBe(false);
  });

  it("rejects disguised and malformed logo files and accepts a decoded PNG", async () => {
    const logo =
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2z8AAAAASUVORK5CYII=";
    await expect(
      sanitizeImage(new File(["<svg>"], "logo.png", { type: "image/png" })),
    ).rejects.toMatchObject({ code: "logo_invalid" });
    await expect(
      sanitizeImage(
        new File([Buffer.from(logo, "base64").subarray(0, 12)], "logo.png", { type: "image/png" }),
      ),
    ).rejects.toMatchObject({ code: "logo_invalid" });
    const good = await readFile(new URL("../../public/brand/qualichain-logo.png", import.meta.url));
    expect(await sanitizeImage(new File([good], "logo.png", { type: "image/png" }))).toMatch(
      /^data:image\/png;base64,/,
    );
  });

  it("accepts only internal redirect paths", () => {
    for (const path of [
      "//outside.example",
      "/\\outside.example",
      "/\t/outside.example",
      "https://outside.example",
    ]) {
      expect(safeRedirectPath(path)).toBe("/dashboard");
    }
    expect(safeRedirectPath("/onboarding?step=2")).toBe("/onboarding?step=2");
  });
});
