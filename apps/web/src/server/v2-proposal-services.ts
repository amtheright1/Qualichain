import { randomUUID } from "node:crypto";
import {
  fmeas,
  ppapSubmissions,
  tenants,
  type V2ChangeKind,
  type V2ProposalStatus,
  v2AiSuggestions,
  v2PpapChangeEvents,
  v2PpapTriggerRules,
} from "@qualichain/db/schema";
import { and, desc, eq } from "drizzle-orm";
import { assertProjectRead } from "./apqp-services";
import {
  type Actor,
  assertPermission,
  type DbExecutor,
  isUniqueViolation,
  recordAudit,
  ServiceError,
} from "./services";

const KINDS: V2ChangeKind[] = ["process", "site", "supplier"];
const DECISIONS: V2ProposalStatus[] = ["accepted", "rejected"];
const required = (value: string) => {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 1000) throw new ServiceError("v2_text_required", 400);
  return trimmed;
};

// Adapter contract: deterministic, local and explicitly not a quality conclusion.
export function demoSuggestion(source: { code: string; version: number }) {
  return `DÉMO — non normatif : vérifier humainement les modes, causes et cohérences de l'AMDEC ${source.code} v${source.version}. Aucun mode ni seuil n'est généré.`;
}

async function scopedFmea(db: DbExecutor, actor: Actor, fmeaId: string) {
  const [fmea] = await db
    .select()
    .from(fmeas)
    .where(and(eq(fmeas.id, fmeaId), eq(fmeas.tenantId, actor.tenantId)))
    .limit(1);
  if (!fmea) throw new ServiceError("v2_source_missing", 404);
  await assertProjectRead(db, actor, fmea.projectId);
  return fmea;
}

async function scopedSubmission(db: DbExecutor, actor: Actor, submissionId: string) {
  const [submission] = await db
    .select()
    .from(ppapSubmissions)
    .where(and(eq(ppapSubmissions.id, submissionId), eq(ppapSubmissions.tenantId, actor.tenantId)))
    .limit(1);
  if (!submission) throw new ServiceError("v2_source_missing", 404);
  await assertProjectRead(db, actor, submission.projectId);
  return submission;
}

export async function proposeFmeaSuggestion(db: DbExecutor, actor: Actor, fmeaId: string) {
  assertPermission(actor, "fmea:manage");
  const source = await scopedFmea(db, actor, fmeaId);
  const id = randomUUID();
  await db.transaction(async (tx) => {
    await tx.insert(v2AiSuggestions).values({
      id,
      tenantId: actor.tenantId,
      projectId: source.projectId,
      fmeaId,
      sourceVersion: source.version,
      proposal: demoSuggestion(source),
      createdByUserId: actor.userId,
    });
    await recordAudit(tx, {
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      action: "v2.ai.suggestion.created",
      entityType: "v2_ai_suggestion",
      entityId: id,
      metadata: { fmeaId, version: source.version, adapter: "DEMO-LOCAL-1" },
    });
  });
  return { id };
}

export async function listFmeaSuggestions(db: DbExecutor, actor: Actor, fmeaId: string) {
  assertPermission(actor, "fmea:read");
  await scopedFmea(db, actor, fmeaId);
  return db
    .select()
    .from(v2AiSuggestions)
    .where(and(eq(v2AiSuggestions.tenantId, actor.tenantId), eq(v2AiSuggestions.fmeaId, fmeaId)))
    .orderBy(desc(v2AiSuggestions.createdAt));
}

export async function reviewFmeaSuggestion(
  db: DbExecutor,
  actor: Actor,
  input: { id: string; decision: V2ProposalStatus; reason: string },
) {
  assertPermission(actor, "fmea:manage");
  if (!DECISIONS.includes(input.decision)) throw new ServiceError("v2_decision_invalid", 400);
  const reason = required(input.reason);
  const [suggestion] = await db
    .select()
    .from(v2AiSuggestions)
    .where(and(eq(v2AiSuggestions.id, input.id), eq(v2AiSuggestions.tenantId, actor.tenantId)))
    .limit(1);
  if (!suggestion) throw new ServiceError("v2_source_missing", 404);
  await scopedFmea(db, actor, suggestion.fmeaId);
  if (suggestion.createdByUserId === actor.userId)
    throw new ServiceError("v2_distinct_reviewer_required", 403);
  await db.transaction(async (tx) => {
    const changed = await tx
      .update(v2AiSuggestions)
      .set({
        status: input.decision,
        reviewReason: reason,
        reviewedByUserId: actor.userId,
        reviewedAt: new Date(),
      })
      .where(
        and(
          eq(v2AiSuggestions.id, input.id),
          eq(v2AiSuggestions.tenantId, actor.tenantId),
          eq(v2AiSuggestions.status, "draft"),
        ),
      )
      .returning({ id: v2AiSuggestions.id });
    if (!changed.length) throw new ServiceError("v2_proposal_not_draft", 409);
    await recordAudit(tx, {
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      action: "v2.ai.suggestion.reviewed",
      entityType: "v2_ai_suggestion",
      entityId: input.id,
      metadata: { decision: input.decision, reason, fmeaId: suggestion.fmeaId },
    });
  });
}

export async function configurePpapTrigger(
  db: DbExecutor,
  actor: Actor,
  input: { kind: V2ChangeKind; enabled: boolean; provenance: string },
) {
  assertPermission(actor, "ppap:manage");
  if (actor.role !== "admin_client" || actor.siteId !== null)
    throw new ServiceError("forbidden", 403);
  if (!KINDS.includes(input.kind) || typeof input.enabled !== "boolean")
    throw new ServiceError("v2_kind_invalid", 400);
  const provenance = required(input.provenance);
  try {
    return await db.transaction(async (tx) => {
      // Serialize versions per tenant, including the first rule of a kind.
      await tx
        .select({ id: tenants.id })
        .from(tenants)
        .where(eq(tenants.id, actor.tenantId))
        .for("update");
      const [latest] = await tx
        .select({ version: v2PpapTriggerRules.version })
        .from(v2PpapTriggerRules)
        .where(
          and(
            eq(v2PpapTriggerRules.tenantId, actor.tenantId),
            eq(v2PpapTriggerRules.kind, input.kind),
          ),
        )
        .orderBy(desc(v2PpapTriggerRules.version))
        .limit(1);
      const id = randomUUID(),
        version = (latest?.version ?? 0) + 1;
      await tx.insert(v2PpapTriggerRules).values({
        id,
        tenantId: actor.tenantId,
        kind: input.kind,
        version,
        enabled: input.enabled,
        provenance,
        createdByUserId: actor.userId,
      });
      await recordAudit(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        action: "v2.ppap.trigger.configured",
        entityType: "v2_ppap_trigger_rule",
        entityId: id,
        metadata: { kind: input.kind, version, enabled: input.enabled, provenance },
      });
      return { id, version };
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw new ServiceError("v2_trigger_conflict", 409);
    throw error;
  }
}

export async function listPpapTriggerRules(db: DbExecutor, actor: Actor) {
  assertPermission(actor, "ppap:read");
  return db
    .select()
    .from(v2PpapTriggerRules)
    .where(eq(v2PpapTriggerRules.tenantId, actor.tenantId))
    .orderBy(desc(v2PpapTriggerRules.version));
}

export async function reportPpapChange(
  db: DbExecutor,
  actor: Actor,
  input: { submissionId: string; kind: V2ChangeKind; description: string },
) {
  assertPermission(actor, "ppap:manage");
  if (!KINDS.includes(input.kind)) throw new ServiceError("v2_kind_invalid", 400);
  const description = required(input.description);
  const submission = await scopedSubmission(db, actor, input.submissionId);
  if (submission.status !== "psw_signed") throw new ServiceError("v2_signed_source_required", 409);
  const [rule] = await db
    .select()
    .from(v2PpapTriggerRules)
    .where(
      and(eq(v2PpapTriggerRules.tenantId, actor.tenantId), eq(v2PpapTriggerRules.kind, input.kind)),
    )
    .orderBy(desc(v2PpapTriggerRules.version))
    .limit(1);
  const matched = rule?.enabled === true;
  const id = randomUUID();
  await db.transaction(async (tx) => {
    await tx.insert(v2PpapChangeEvents).values({
      id,
      tenantId: actor.tenantId,
      projectId: submission.projectId,
      sourceSubmissionId: submission.id,
      kind: input.kind,
      description,
      ruleId: matched ? rule.id : null,
      status: matched ? "draft" : "no_match",
      createdByUserId: actor.userId,
    });
    await recordAudit(tx, {
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      action: "v2.ppap.change.reported",
      entityType: "v2_ppap_change_event",
      entityId: id,
      metadata: {
        submissionId: submission.id,
        kind: input.kind,
        matched,
        ruleId: matched ? rule.id : null,
      },
    });
  });
  return { id, status: matched ? ("draft" as const) : ("no_match" as const) };
}

export async function listPpapChangeEvents(db: DbExecutor, actor: Actor, submissionId: string) {
  assertPermission(actor, "ppap:read");
  await scopedSubmission(db, actor, submissionId);
  return db
    .select()
    .from(v2PpapChangeEvents)
    .where(
      and(
        eq(v2PpapChangeEvents.tenantId, actor.tenantId),
        eq(v2PpapChangeEvents.sourceSubmissionId, submissionId),
      ),
    )
    .orderBy(desc(v2PpapChangeEvents.createdAt));
}

export async function reviewPpapChange(
  db: DbExecutor,
  actor: Actor,
  input: { id: string; decision: V2ProposalStatus; reason: string },
) {
  assertPermission(actor, "ppap:manage");
  if (!DECISIONS.includes(input.decision)) throw new ServiceError("v2_decision_invalid", 400);
  const reason = required(input.reason);
  const [event] = await db
    .select()
    .from(v2PpapChangeEvents)
    .where(
      and(eq(v2PpapChangeEvents.id, input.id), eq(v2PpapChangeEvents.tenantId, actor.tenantId)),
    )
    .limit(1);
  if (!event) throw new ServiceError("v2_source_missing", 404);
  await scopedSubmission(db, actor, event.sourceSubmissionId);
  if (event.createdByUserId === actor.userId)
    throw new ServiceError("v2_distinct_reviewer_required", 403);
  await db.transaction(async (tx) => {
    const changed = await tx
      .update(v2PpapChangeEvents)
      .set({
        status: input.decision,
        reviewReason: reason,
        reviewedByUserId: actor.userId,
        reviewedAt: new Date(),
      })
      .where(
        and(
          eq(v2PpapChangeEvents.id, input.id),
          eq(v2PpapChangeEvents.tenantId, actor.tenantId),
          eq(v2PpapChangeEvents.status, "draft"),
        ),
      )
      .returning({ id: v2PpapChangeEvents.id });
    if (!changed.length) throw new ServiceError("v2_proposal_not_draft", 409);
    await recordAudit(tx, {
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      action: "v2.ppap.change.reviewed",
      entityType: "v2_ppap_change_event",
      entityId: input.id,
      metadata: { submissionId: event.sourceSubmissionId, decision: input.decision, reason },
    });
  });
}
