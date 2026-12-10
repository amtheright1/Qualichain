import { randomUUID } from "node:crypto";
import { hashPassword } from "@qualichain/auth";
import type { Database } from "@qualichain/db/client";
import {
  characteristicClasses,
  characteristics,
  faiCharacteristics,
  faiForms,
  faiRecords,
  memberships,
  ppapClientDecisions,
  ppapShareGrants,
  productRevisions,
  productRevisionWorkflowEvents,
  products,
  projects,
  sites,
  tenants,
  users,
} from "@qualichain/db/schema";
import { createTestDatabase } from "@qualichain/db/test-utils";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createFaiRecord,
  finalizeFaiRecord,
  getFaiRecord,
  getSharedPpap,
  grantPpapAccess,
  listPpapGrants,
  recordFaiObservation,
  recordPpapClientDecision,
  revokePpapAccess,
} from "./ppap-increment16";
import { createPpapProfile, createPpapSubmission, signPpapPsw } from "./ppap-services";
import { ensureReferenceCatalog } from "./reference-services";
import type { Actor } from "./services";

let db: Database;
let close: () => Promise<void>;
let passwordHash: string;

function nestedMessage(error: unknown): string {
  const messages: string[] = [];
  let current: unknown = error;
  while (current && typeof current === "object") {
    messages.push((current as Error).message ?? "");
    current = (current as { cause?: unknown }).cause;
  }
  return messages.join(" / ");
}

async function fixture(slug: string) {
  const tenantId = randomUUID(),
    otherTenantId = randomUUID();
  const siteId = randomUUID(),
    projectId = randomUUID(),
    productId = randomUUID();
  const revisionId = randomUUID(),
    characteristicId = randomUUID();
  const adminId = randomUUID(),
    recipientId = randomUUID(),
    otherId = randomUUID(),
    inactiveId = randomUUID();
  await db.insert(tenants).values([
    { id: tenantId, name: slug, slug },
    { id: otherTenantId, name: `${slug}-other`, slug: `${slug}-other` },
  ]);
  await db.insert(sites).values({ id: siteId, tenantId, code: "FAI", name: "Site FAI" });
  await db.insert(users).values([
    { id: adminId, email: `${slug}.admin@example.test`, displayName: "Admin", passwordHash },
    { id: recipientId, email: `${slug}.client@example.test`, displayName: "Client", passwordHash },
    { id: otherId, email: `${slug}.other@example.test`, displayName: "Other", passwordHash },
    {
      id: inactiveId,
      email: `${slug}.inactive@example.test`,
      displayName: "Inactive",
      passwordHash,
      isActive: false,
    },
  ]);
  await db.insert(memberships).values([
    { id: randomUUID(), tenantId, userId: adminId, siteId: null, role: "admin_client" },
    { id: randomUUID(), tenantId, userId: recipientId, siteId, role: "consultant" },
    {
      id: randomUUID(),
      tenantId: otherTenantId,
      userId: otherId,
      siteId: null,
      role: "consultant",
    },
    { id: randomUUID(), tenantId, userId: inactiveId, siteId, role: "auditor" },
  ]);
  await db
    .insert(projects)
    .values({ id: projectId, tenantId, siteId, code: "FAI-PROJECT", name: slug });
  await db.insert(products).values({ id: productId, tenantId, code: "FAI-PART", name: slug });
  await db.insert(productRevisions).values({
    id: revisionId,
    tenantId,
    siteId,
    productId,
    projectId,
    revision: "A",
    status: "draft",
  });
  await ensureReferenceCatalog(db, tenantId);
  const [klass] = await db
    .select()
    .from(characteristicClasses)
    .where(eq(characteristicClasses.tenantId, tenantId))
    .limit(1);
  if (!klass) throw new Error("missing class");
  await db.insert(characteristics).values({
    id: characteristicId,
    tenantId,
    productRevisionId: revisionId,
    classId: klass.id,
    code: "CC-FAI",
    name: "Canonical characteristic",
    unit: "mm",
  });
  await db.insert(productRevisionWorkflowEvents).values([
    {
      id: randomUUID(),
      tenantId,
      productRevisionId: revisionId,
      actorUserId: adminId,
      actorRole: "admin_client",
      action: "submitted",
      fromStatus: "draft",
      toStatus: "in_review",
      comment: "Demo",
    },
    {
      id: randomUUID(),
      tenantId,
      productRevisionId: revisionId,
      actorUserId: recipientId,
      actorRole: "consultant",
      action: "approved",
      fromStatus: "in_review",
      toStatus: "approved",
      comment: "Demo",
      signatureIntent: "Demo",
    },
  ]);
  await db
    .update(productRevisions)
    .set({ status: "in_review" })
    .where(eq(productRevisions.id, revisionId));
  await db
    .update(productRevisions)
    .set({ status: "approved" })
    .where(eq(productRevisions.id, revisionId));

  const admin: Actor = { tenantId, siteId: null, role: "admin_client", userId: adminId };
  const recipient: Actor = { tenantId, siteId, role: "consultant", userId: recipientId };
  const outsider: Actor = {
    tenantId: otherTenantId,
    siteId: null,
    role: "consultant",
    userId: otherId,
  };
  const profile = await createPpapProfile(db, admin, {
    code: "FAI-DEMO",
    name: "Demo",
    version: 1,
    elements: [
      { code: "revision", label: "Product revision", sequence: 1, sourceKind: "product_revision" },
      { code: "psw", label: "PSW", sequence: 2, sourceKind: "psw" },
    ],
    levels: [{ level: 1, label: "Demo 1", requiredElementCodes: ["revision", "psw"] }],
  });
  const { id: submissionId } = await createPpapSubmission(db, admin, {
    projectId,
    productRevisionId: revisionId,
    profileId: profile.profileId,
    level: 1,
    code: "FAI-SUB",
  });
  await signPpapPsw(db, admin, {
    submissionId,
    statement: "Demo statement",
    signatureIntent: "Demo intent",
    confirmed: true,
  });
  return {
    tenantId,
    siteId,
    projectId,
    revisionId,
    characteristicId,
    submissionId,
    admin,
    recipient,
    outsider,
    inactiveEmail: `${slug}.inactive@example.test`,
  };
}

beforeAll(async () => {
  const test = await createTestDatabase();
  db = test.db;
  close = () => test.client.close();
  passwordHash = await hashPassword("Demo1234!");
}, 30_000);
afterAll(async () => {
  await close();
});

describe("increment 16 — PPAP-04/05 demo FAI and named sharing", () => {
  it("creates three generic forms, maps the canonical characteristic and freezes finalized data", async () => {
    const f = await fixture("fai-mapping");
    const created = await createFaiRecord(db, f.admin, f.submissionId);
    expect(created?.forms.map((form) => form.formNumber)).toEqual([1, 2, 3]);
    expect(created?.forms.every((form) => form.title.includes("non EN9102"))).toBe(true);
    expect(created?.mapped.map((row) => row.entry.characteristicId)).toEqual([f.characteristicId]);
    expect(created?.mapped[0]?.entry.observedValue).toBeNull();
    expect(created?.record.productRevisionId).toBe(f.revisionId);
    await expect(finalizeFaiRecord(db, f.admin, f.submissionId)).rejects.toThrow(
      "fai_observations_incomplete",
    );
    await recordFaiObservation(db, f.admin, {
      submissionId: f.submissionId,
      characteristicId: f.characteristicId,
      observedValue: "10.1 mm",
      note: "Exploratory only",
    });
    const finalized = await finalizeFaiRecord(db, f.admin, f.submissionId);
    expect(finalized?.record.status).toBe("finalized");
    if (!finalized) throw new Error("FAI not finalized");
    await expect(
      recordFaiObservation(db, f.admin, {
        submissionId: f.submissionId,
        characteristicId: f.characteristicId,
        observedValue: "11 mm",
      }),
    ).rejects.toThrow("fai_draft_required");
    let directError: unknown;
    try {
      await db
        .update(faiCharacteristics)
        .set({ observedValue: "12 mm" })
        .where(eq(faiCharacteristics.recordId, finalized.record.id));
    } catch (error) {
      directError = error;
    }
    expect(nestedMessage(directError)).toContain("fai_record_immutable");
    const refreshed = await getFaiRecord(db, f.admin, f.submissionId);
    expect(refreshed?.mapped[0]?.entry.observedValue).toBe("10.1 mm");
    expect(
      await db.select().from(faiForms).where(eq(faiForms.recordId, finalized.record.id)),
    ).toHaveLength(3);
  }, 30_000);

  it("restricts grants to active tenant members, expires/revokes access and records one decision", async () => {
    const f = await fixture("fai-sharing");
    await expect(
      grantPpapAccess(db, f.admin, {
        submissionId: f.submissionId,
        recipientEmail: f.inactiveEmail,
        expiresAt: new Date(Date.now() + 60_000),
        reason: "Demo",
      }),
    ).rejects.toThrow("ppap_share_recipient_invalid");
    const grant = await grantPpapAccess(db, f.admin, {
      submissionId: f.submissionId,
      recipientEmail: `fai-sharing.client@example.test`,
      expiresAt: new Date(Date.now() + 60_000),
      reason: "Demo review",
    });
    expect((await getSharedPpap(db, f.recipient, grant.id)).items).toHaveLength(2);
    await expect(getSharedPpap(db, f.outsider, grant.id)).rejects.toThrow("ppap_share_unavailable");
    await expect(
      getSharedPpap(db, f.recipient, grant.id, new Date(Date.now() + 120_000)),
    ).rejects.toThrow("ppap_share_unavailable");
    await recordPpapClientDecision(db, f.recipient, {
      grantId: grant.id,
      decision: "changes_requested",
      comment: "Review requested",
    });
    await expect(
      recordPpapClientDecision(db, f.recipient, {
        grantId: grant.id,
        decision: "acknowledged",
        comment: "Second decision",
      }),
    ).rejects.toThrow("ppap_decision_already_recorded");
    expect((await listPpapGrants(db, f.admin, f.submissionId))[0]?.decision?.decision).toBe(
      "changes_requested",
    );
    await revokePpapAccess(db, f.admin, { grantId: grant.id, reason: "Review closed" });
    await expect(getSharedPpap(db, f.recipient, grant.id)).rejects.toThrow(
      "ppap_share_unavailable",
    );
    expect(
      await db.select().from(ppapClientDecisions).where(eq(ppapClientDecisions.grantId, grant.id)),
    ).toHaveLength(1);
    expect(
      await db.select().from(ppapShareGrants).where(eq(ppapShareGrants.id, grant.id)),
    ).toHaveLength(1);
    expect(
      await db
        .select()
        .from(faiRecords)
        .where(
          and(eq(faiRecords.tenantId, f.tenantId), eq(faiRecords.submissionId, f.submissionId)),
        ),
    ).toHaveLength(0);
  }, 30_000);
});
