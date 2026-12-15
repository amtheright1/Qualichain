import { createHash, randomBytes, randomUUID } from "node:crypto";
import {
  externalArchive,
  externalPpap as grants,
  ppapSubmissions,
  projects,
  sites,
  tenants,
  users,
} from "@qualichain/db/schema";
import { and, eq, gt, isNull, or } from "drizzle-orm";
import { assertProjectModulePermission } from "./apqp-services";
import { archiveSignedPpap } from "./ppap-export";
import { getPpapSubmission } from "./ppap-services";
import { type Actor, type DbExecutor, recordAudit, ServiceError } from "./services";

const digest = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");
const secret = () => randomBytes(32).toString("base64url");
const denied = () => new ServiceError("ppap_share_unavailable", 404);
type Access = typeof grants.$inferSelect;
async function audit(
  db: DbExecutor,
  grant: Access,
  action: string,
  userId: string | null = null,
  reason?: string,
) {
  await recordAudit(db, {
    tenantId: grant.tenantId,
    actorUserId: userId,
    action: `ppap.external.${action}`,
    entityType: "external_ppap",
    entityId: grant.id,
    metadata: { submissionId: grant.submissionId, reason: reason ?? null },
  });
}
async function owner(db: DbExecutor, actor: Actor, id: string) {
  const { submission } = await getPpapSubmission(db, actor, id);
  const project = await assertProjectModulePermission(
    db,
    actor,
    submission.projectId,
    "ppap:manage",
  );
  if (project.status !== "active" || submission.status !== "psw_signed") throw denied();
}
export async function clientInvitations(db: DbExecutor, actor: Actor, submissionId: string) {
  await owner(db, actor, submissionId);
  return db
    .select({
      id: grants.id,
      recipient: grants.recipient,
      expiresAt: grants.expiresAt,
      revokedAt: grants.revokedAt,
      decision: grants.decision,
      comment: grants.comment,
      decidedAt: grants.decidedAt,
    })
    .from(grants)
    .where(and(eq(grants.tenantId, actor.tenantId), eq(grants.submissionId, submissionId)));
}
export async function inviteClient(
  db: DbExecutor,
  actor: Actor,
  input: { submissionId: string; email: string; days: number; reason: string; locale: "fr" | "en" },
) {
  const { submissionId, days, locale } = input;
  await owner(db, actor, submissionId);
  const recipient = input.email.trim().toLowerCase(),
    reason = input.reason.trim();
  if (
    !/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(recipient) ||
    recipient.length > 254 ||
    !Number.isInteger(days) ||
    days < 1 ||
    days > 30 ||
    !reason ||
    reason.length > 1000
  )
    throw new ServiceError("invalid_ppap_input", 400);
  const [internal] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, recipient));
  if (internal) throw new ServiceError("invalid_ppap_input", 400);
  const code = secret(),
    id = randomUUID(),
    bytes = await archiveSignedPpap(db, actor, submissionId, locale);
  await db.transaction(async (tx) => {
    await owner(tx, actor, submissionId);
    const [grant] = await tx
      .insert(grants)
      .values({
        id,
        issuerId: actor.userId,
        submissionId,
        tenantId: actor.tenantId,
        recipient,
        reason,
        expiresAt: new Date(Date.now() + days * 86400000),
        inviteHash: digest(code),
      })
      .returning();
    if (!grant) throw denied();
    await tx
      .insert(externalArchive)
      .values({ grantId: id, digest: digest(bytes), content: bytes.toString("base64") });
    await audit(tx, grant, "issued", actor.userId, reason);
  });
  const { sendGovernanceMail } = await import("./governance-mail");
  const sent = await sendGovernanceMail({
    kind: "external_ppap",
    to: recipient,
    locale,
    message: code,
  });
  if (sent === "failed") {
    await revokeClient(db, actor, submissionId, id, "delivery_failed");
    throw new ServiceError("ppap_delivery_failed", 409);
  }
  return id;
}
export async function revokeClient(
  db: DbExecutor,
  actor: Actor,
  submissionId: string,
  id: string,
  reason: string,
) {
  await owner(db, actor, submissionId);
  if (!reason.trim() || reason.length > 1000) throw new ServiceError("invalid_ppap_input", 400);
  await db.transaction(async (tx) => {
    const [grant] = await tx
      .update(grants)
      .set({ revokedAt: new Date(), inviteHash: null, sessionHash: null })
      .where(
        and(
          eq(grants.id, id),
          eq(grants.tenantId, actor.tenantId),
          eq(grants.submissionId, submissionId),
          isNull(grants.revokedAt),
        ),
      )
      .returning();
    if (!grant) throw denied();
    await audit(tx, grant, "revoked", actor.userId, reason);
  });
}
async function current(tx: DbExecutor, key: string, email?: string) {
  if (!/^[a-zA-Z0-9_-]{43}$/.test(key)) throw denied();
  const now = new Date();
  const [row] = await tx
    .select({ grant: grants, code: ppapSubmissions.code })
    .from(grants)
    .innerJoin(tenants, and(eq(tenants.id, grants.tenantId), eq(tenants.status, "active")))
    .innerJoin(
      ppapSubmissions,
      and(
        eq(ppapSubmissions.id, grants.submissionId),
        eq(ppapSubmissions.tenantId, grants.tenantId),
        eq(ppapSubmissions.status, "psw_signed"),
      ),
    )
    .innerJoin(
      projects,
      and(
        eq(projects.id, ppapSubmissions.projectId),
        eq(projects.tenantId, grants.tenantId),
        eq(projects.status, "active"),
      ),
    )
    .leftJoin(sites, and(eq(sites.id, projects.siteId), eq(sites.tenantId, grants.tenantId)))
    .where(
      and(
        or(isNull(projects.siteId), eq(sites.status, "active")),
        isNull(grants.revokedAt),
        gt(grants.expiresAt, now),
        email !== undefined
          ? and(
              eq(grants.inviteHash, digest(key)),
              eq(grants.recipient, email.trim().toLowerCase()),
            )
          : and(eq(grants.sessionHash, digest(key)), gt(grants.sessionEnd, now)),
      ),
    )
    .for("update", { of: grants });
  if (!row || row.grant.expiresAt.getTime() <= Date.now()) throw denied();
  return row;
}
export async function openClient(db: DbExecutor, email: string, code: string) {
  return db.transaction(async (tx) => {
    const { grant } = await current(tx, code, email);
    const session = secret();
    await tx
      .update(grants)
      .set({
        inviteHash: null,
        sessionHash: digest(session),
        sessionEnd: new Date(Math.min(Date.now() + 3600000, grant.expiresAt.getTime())),
      })
      .where(eq(grants.id, grant.id));
    await audit(tx, grant, "opened");
    return session;
  });
}
export async function closeClient(db: DbExecutor, key: string) {
  if (!key) return;
  await db.transaction(async (tx) => {
    const [grant] = await tx
      .update(grants)
      .set({ sessionHash: null, sessionEnd: null })
      .where(and(eq(grants.sessionHash, digest(key)), isNull(grants.revokedAt)))
      .returning();
    if (grant) await audit(tx, grant, "closed");
  });
}
export async function readClient(db: DbExecutor, key: string) {
  return db.transaction(async (tx) => {
    const { grant, code } = await current(tx, key);
    return { code, decision: grant.decision, comment: grant.comment };
  });
}
export async function downloadClient(db: DbExecutor, key: string) {
  return db.transaction(async (tx) => {
    const { grant } = await current(tx, key);
    const [record] = await tx
      .select()
      .from(externalArchive)
      .where(eq(externalArchive.grantId, grant.id));
    if (!record) throw denied();
    const bytes = Buffer.from(record.content, "base64");
    if (digest(bytes) !== record.digest) throw denied();
    await audit(tx, grant, "downloaded");
    return bytes;
  });
}
export async function decideClient(db: DbExecutor, key: string, decision: string, comment: string) {
  if (
    !["acknowledged", "changes_requested", "rejected"].includes(decision) ||
    !comment.trim() ||
    comment.length > 2000
  )
    throw denied();
  await db.transaction(async (tx) => {
    const { grant } = await current(tx, key);
    if (grant.decision) throw denied();
    await tx
      .update(grants)
      .set({ decision, comment: comment.trim(), decidedAt: new Date() })
      .where(eq(grants.id, grant.id));
    await audit(tx, grant, decision);
  });
}
