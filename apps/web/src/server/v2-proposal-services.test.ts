import { randomUUID } from "node:crypto";
import { hashPassword } from "@qualichain/auth";
import type { Database } from "@qualichain/db/client";
import {
  auditEvents,
  fmeas,
  ppapClientProfiles,
  ppapLevelRules,
  ppapSubmissions,
  productRevisions,
  products,
  projects,
  sites,
  tenants,
  users,
  v2AiSuggestions,
  v2PpapChangeEvents,
  v2PpapTriggerRules,
} from "@qualichain/db/schema";
import { createTestDatabase } from "@qualichain/db/test-utils";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Actor } from "./services";
import {
  configurePpapTrigger,
  demoSuggestion,
  listFmeaSuggestions,
  listPpapChangeEvents,
  proposeFmeaSuggestion,
  reportPpapChange,
  reviewFmeaSuggestion,
  reviewPpapChange,
} from "./v2-proposal-services";

let db: Database;
let close: () => Promise<void>;

beforeAll(async () => {
  const test = await createTestDatabase();
  db = test.db;
  close = () => test.client.close();
}, 30_000);
afterAll(async () => close());

async function fixture() {
  const slug = randomUUID().slice(0, 8);
  const tenantId = randomUUID(),
    otherTenantId = randomUUID();
  const siteId = randomUUID(),
    foreignSiteId = randomUUID();
  const adminId = randomUUID(),
    reviewerId = randomUUID(),
    outsiderId = randomUUID();
  const projectId = randomUUID(),
    productId = randomUUID(),
    revisionId = randomUUID();
  const fmeaId = randomUUID(),
    submissionId = randomUUID();
  const passwordHash = await hashPassword("Demo1234!");
  await db.insert(tenants).values([
    { id: tenantId, name: `v2-one-${slug}`, slug: `v2-one-${slug}` },
    { id: otherTenantId, name: `v2-two-${slug}`, slug: `v2-two-${slug}` },
  ]);
  await db.insert(sites).values([
    { id: siteId, tenantId, code: "A", name: "A" },
    { id: foreignSiteId, tenantId: otherTenantId, code: "B", name: "B" },
  ]);
  await db.insert(users).values([
    { id: adminId, email: `${slug}-admin@example.test`, displayName: "Admin", passwordHash },
    {
      id: reviewerId,
      email: `${slug}-reviewer@example.test`,
      displayName: "Reviewer",
      passwordHash,
    },
    {
      id: outsiderId,
      email: `${slug}-outsider@example.test`,
      displayName: "Outsider",
      passwordHash,
    },
  ]);
  await db.insert(projects).values({ id: projectId, tenantId, siteId, code: "V2", name: "V2" });
  await db.insert(products).values({ id: productId, tenantId, code: "V2", name: "V2" });
  await db.insert(productRevisions).values({
    id: revisionId,
    tenantId,
    siteId,
    productId,
    projectId,
    revision: "A",
  });
  await db.insert(fmeas).values({
    id: fmeaId,
    tenantId,
    projectId,
    code: "DEMO-FMEA",
    name: "Demo",
    createdByUserId: adminId,
  });
  const profileId = randomUUID(),
    levelRuleId = randomUUID();
  await db.insert(ppapClientProfiles).values({
    id: profileId,
    tenantId,
    code: "V2",
    name: "Demo",
    version: 1,
    provenance: "DEMO",
    createdByUserId: adminId,
  });
  await db.insert(ppapLevelRules).values({
    id: levelRuleId,
    tenantId,
    profileId,
    level: 1,
    label: "Demo",
    provenance: "DEMO",
    createdByUserId: adminId,
  });
  await db.insert(ppapSubmissions).values({
    id: submissionId,
    tenantId,
    projectId,
    productRevisionId: revisionId,
    profileId,
    levelRuleId,
    code: "SIGNED",
    level: 1,
    status: "psw_signed",
    createdByUserId: adminId,
  });
  const admin: Actor = { tenantId, siteId: null, userId: adminId, role: "admin_client" };
  const reviewer: Actor = { tenantId, siteId, userId: reviewerId, role: "project_manager" };
  const outsider: Actor = {
    tenantId: otherTenantId,
    siteId: foreignSiteId,
    userId: outsiderId,
    role: "project_manager",
  };
  return { admin, reviewer, outsider, fmeaId, submissionId, tenantId, projectId };
}

describe("increment 18 — isolated V2 proposals", () => {
  it("keeps local suggestions in draft, requires a distinct human reviewer and never edits FMEA", async () => {
    const f = await fixture();
    expect(demoSuggestion({ code: "F", version: 1 })).toBe(
      demoSuggestion({ code: "F", version: 1 }),
    );
    const { id } = await proposeFmeaSuggestion(db, f.admin, f.fmeaId);
    expect((await listFmeaSuggestions(db, f.admin, f.fmeaId))[0]?.status).toBe("draft");
    await expect(
      reviewFmeaSuggestion(db, f.admin, {
        id,
        decision: "accepted",
        reason: "Self review",
      }),
    ).rejects.toThrow("v2_distinct_reviewer_required");
    await expect(
      reviewFmeaSuggestion(db, f.outsider, {
        id,
        decision: "accepted",
        reason: "Other tenant",
      }),
    ).rejects.toThrow("v2_source_missing");
    await expect(
      listFmeaSuggestions(
        db,
        {
          ...f.reviewer,
          siteId: randomUUID(),
        },
        f.fmeaId,
      ),
    ).rejects.toThrow("invalid_project");
    await reviewFmeaSuggestion(db, f.reviewer, {
      id,
      decision: "accepted",
      reason: "Explicit human review",
    });
    await expect(
      reviewFmeaSuggestion(db, f.reviewer, {
        id,
        decision: "rejected",
        reason: "Repeat",
      }),
    ).rejects.toThrow("v2_proposal_not_draft");
    expect((await db.select().from(fmeas).where(eq(fmeas.id, f.fmeaId)))[0]?.status).toBe("draft");
    expect(
      (await db.select().from(v2AiSuggestions).where(eq(v2AiSuggestions.id, id)))[0]?.reviewReason,
    ).toBe("Explicit human review");
    await expect(db.delete(v2AiSuggestions).where(eq(v2AiSuggestions.id, id))).rejects.toThrow();
    expect((await db.select().from(auditEvents)).length).toBeGreaterThanOrEqual(2);
  }, 30_000);

  it("matches only configured triggers and records review without resubmitting signed PPAP", async () => {
    const f = await fixture();
    const noRule = await reportPpapChange(db, f.admin, {
      submissionId: f.submissionId,
      kind: "site",
      description: "Reported site change",
    });
    expect(noRule.status).toBe("no_match");
    await expect(
      reviewPpapChange(db, f.reviewer, {
        id: noRule.id,
        decision: "accepted",
        reason: "Cannot accept unmatched",
      }),
    ).rejects.toThrow("v2_proposal_not_draft");
    await expect(
      configurePpapTrigger(db, f.reviewer, {
        kind: "site",
        enabled: true,
        provenance: "Demo",
      }),
    ).rejects.toThrow("forbidden");
    expect(
      (
        await configurePpapTrigger(db, f.admin, {
          kind: "site",
          enabled: true,
          provenance: "Tenant declared rule",
        })
      ).version,
    ).toBe(1);
    const proposal = await reportPpapChange(db, f.admin, {
      submissionId: f.submissionId,
      kind: "site",
      description: "Site changed — declared",
    });
    expect(proposal.status).toBe("draft");
    await expect(
      reviewPpapChange(db, f.admin, {
        id: proposal.id,
        decision: "accepted",
        reason: "Self",
      }),
    ).rejects.toThrow("v2_distinct_reviewer_required");
    await reviewPpapChange(db, f.reviewer, {
      id: proposal.id,
      decision: "accepted",
      reason: "Human decision, new submission is separate",
    });
    expect(
      (await listPpapChangeEvents(db, f.reviewer, f.submissionId)).map((event) => event.status),
    ).toEqual(["accepted", "no_match"]);
    expect(
      await db.select().from(ppapSubmissions).where(eq(ppapSubmissions.projectId, f.projectId)),
    ).toHaveLength(1);
    expect(
      (await db.select().from(ppapSubmissions).where(eq(ppapSubmissions.id, f.submissionId)))[0]
        ?.status,
    ).toBe("psw_signed");
    expect(
      (
        await configurePpapTrigger(db, f.admin, {
          kind: "site",
          enabled: false,
          provenance: "Tenant disabled",
        })
      ).version,
    ).toBe(2);
    expect((await db.select().from(v2PpapTriggerRules)).length).toBe(2);
    expect(
      (
        await reportPpapChange(db, f.admin, {
          submissionId: f.submissionId,
          kind: "site",
          description: "New report",
        })
      ).status,
    ).toBe("no_match");
    expect((await db.select().from(v2PpapChangeEvents)).length).toBe(3);
  }, 30_000);
});
