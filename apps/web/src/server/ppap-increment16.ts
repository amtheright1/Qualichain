import { randomUUID } from "node:crypto";
import {
  characteristics,
  faiCharacteristics,
  faiForms,
  faiRecords,
  memberships,
  ppapClientDecisions,
  ppapElementRequirements,
  ppapShareGrants,
  ppapSubmissionItems,
  ppapSubmissions,
  productRevisions,
  projects,
  users,
} from "@qualichain/db/schema";
import { and, asc, desc, eq, gt, isNull, or } from "drizzle-orm";
import { assertProjectRead } from "./apqp-services";
import {
  type Actor,
  assertPermission,
  type DbExecutor,
  isUniqueViolation,
  recordAudit,
  ServiceError,
} from "./services";

const requiredText = (value: string, code: string) => {
  const result = value.trim();
  if (!result || result.length > 2000) throw new ServiceError(code, 400);
  return result;
};

async function ownerSubmission(db: DbExecutor, actor: Actor, submissionId: string) {
  assertPermission(actor, "ppap:read");
  const [submission] = await db
    .select()
    .from(ppapSubmissions)
    .where(and(eq(ppapSubmissions.tenantId, actor.tenantId), eq(ppapSubmissions.id, submissionId)))
    .limit(1);
  if (!submission) throw new ServiceError("invalid_ppap_submission", 404);
  const project = await assertProjectRead(db, actor, submission.projectId);
  return { submission, project };
}

async function readFai(db: DbExecutor, tenantId: string, submissionId: string) {
  const [record] = await db
    .select()
    .from(faiRecords)
    .where(and(eq(faiRecords.tenantId, tenantId), eq(faiRecords.submissionId, submissionId)))
    .limit(1);
  if (!record) return null;
  const [forms, mapped] = await Promise.all([
    db
      .select()
      .from(faiForms)
      .where(and(eq(faiForms.tenantId, tenantId), eq(faiForms.recordId, record.id)))
      .orderBy(asc(faiForms.formNumber)),
    db
      .select({ entry: faiCharacteristics, characteristic: characteristics })
      .from(faiCharacteristics)
      .innerJoin(
        characteristics,
        and(
          eq(faiCharacteristics.characteristicId, characteristics.id),
          eq(characteristics.tenantId, tenantId),
          eq(characteristics.productRevisionId, record.productRevisionId),
        ),
      )
      .where(
        and(eq(faiCharacteristics.tenantId, tenantId), eq(faiCharacteristics.recordId, record.id)),
      )
      .orderBy(asc(characteristics.code)),
  ]);
  return { record, forms, mapped, notice: "DÉMO — non normatif ; pas de formulaires EN9102." };
}

export async function getFaiRecord(db: DbExecutor, actor: Actor, submissionId: string) {
  await ownerSubmission(db, actor, submissionId);
  return readFai(db, actor.tenantId, submissionId);
}

export async function createFaiRecord(db: DbExecutor, actor: Actor, submissionId: string) {
  assertPermission(actor, "ppap:manage");
  const { submission } = await ownerSubmission(db, actor, submissionId);
  if (submission.status !== "psw_signed")
    throw new ServiceError("fai_signed_submission_required", 409);
  const [revision] = await db
    .select()
    .from(productRevisions)
    .where(
      and(
        eq(productRevisions.tenantId, actor.tenantId),
        eq(productRevisions.id, submission.productRevisionId),
        eq(productRevisions.projectId, submission.projectId),
      ),
    )
    .limit(1);
  if (revision?.status !== "approved") throw new ServiceError("fai_revision_invalid", 409);
  const charRows = await db
    .select({ id: characteristics.id })
    .from(characteristics)
    .where(
      and(
        eq(characteristics.tenantId, actor.tenantId),
        eq(characteristics.productRevisionId, revision.id),
      ),
    );
  const id = randomUUID();
  try {
    await db.transaction(async (tx) => {
      await tx.insert(faiRecords).values({
        id,
        tenantId: actor.tenantId,
        submissionId,
        productRevisionId: revision.id,
        createdByUserId: actor.userId,
      });
      await tx.insert(faiForms).values([
        {
          id: randomUUID(),
          tenantId: actor.tenantId,
          recordId: id,
          formNumber: 1,
          title: "DÉMO — identité produit (non EN9102)",
          sourceKind: "product_revision",
          sourceEntityId: revision.id,
          sourceVersion: revision.revision,
        },
        {
          id: randomUUID(),
          tenantId: actor.tenantId,
          recordId: id,
          formNumber: 2,
          title: "DÉMO — références documentaires (non EN9102)",
          sourceKind: "ppap_submission",
          sourceEntityId: submission.id,
          sourceVersion: submission.code,
        },
        {
          id: randomUUID(),
          tenantId: actor.tenantId,
          recordId: id,
          formNumber: 3,
          title: "DÉMO — caractéristiques (non EN9102)",
          sourceKind: "product_revision",
          sourceEntityId: revision.id,
          sourceVersion: revision.revision,
        },
      ]);
      if (charRows.length)
        await tx.insert(faiCharacteristics).values(
          charRows.map((row) => ({
            id: randomUUID(),
            tenantId: actor.tenantId,
            recordId: id,
            characteristicId: row.id,
          })),
        );
      await recordAudit(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        action: "fai.record.created",
        entityType: "fai_record",
        entityId: id,
        metadata: {
          submissionId,
          productRevisionId: revision.id,
          characteristics: charRows.length,
          demo: true,
        },
      });
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw new ServiceError("fai_record_exists", 409);
    throw error;
  }
  return getFaiRecord(db, actor, submissionId);
}

export async function recordFaiObservation(
  db: DbExecutor,
  actor: Actor,
  input: { submissionId: string; characteristicId: string; observedValue: string; note?: string },
) {
  assertPermission(actor, "ppap:manage");
  await ownerSubmission(db, actor, input.submissionId);
  const fai = await readFai(db, actor.tenantId, input.submissionId);
  if (fai?.record.status !== "draft") throw new ServiceError("fai_draft_required", 409);
  const entry = fai.mapped.find((row) => row.entry.characteristicId === input.characteristicId);
  if (!entry) throw new ServiceError("fai_characteristic_not_found", 404);
  const observedValue = requiredText(input.observedValue, "fai_observation_required");
  const note = input.note?.trim() || null;
  if (note && note.length > 2000) throw new ServiceError("fai_note_too_long", 400);
  await db.transaction(async (tx) => {
    const changed = await tx
      .update(faiCharacteristics)
      .set({ observedValue, note, recordedByUserId: actor.userId, recordedAt: new Date() })
      .where(
        and(
          eq(faiCharacteristics.id, entry.entry.id),
          eq(faiCharacteristics.tenantId, actor.tenantId),
          eq(faiCharacteristics.recordId, fai.record.id),
        ),
      )
      .returning({ id: faiCharacteristics.id });
    if (!changed.length) throw new ServiceError("fai_characteristic_not_found", 404);
    await recordAudit(tx, {
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      action: "fai.observation.recorded",
      entityType: "fai_characteristic",
      entityId: entry.entry.id,
      metadata: {
        submissionId: input.submissionId,
        characteristicId: input.characteristicId,
        demo: true,
      },
    });
  });
  return getFaiRecord(db, actor, input.submissionId);
}

export async function finalizeFaiRecord(db: DbExecutor, actor: Actor, submissionId: string) {
  assertPermission(actor, "ppap:manage");
  await ownerSubmission(db, actor, submissionId);
  const fai = await readFai(db, actor.tenantId, submissionId);
  if (fai?.record.status !== "draft") throw new ServiceError("fai_draft_required", 409);
  if (!fai.mapped.length || fai.mapped.some((row) => !row.entry.observedValue))
    throw new ServiceError("fai_observations_incomplete", 409);
  await db.transaction(async (tx) => {
    const changed = await tx
      .update(faiRecords)
      .set({ status: "finalized", finalizedAt: new Date() })
      .where(
        and(
          eq(faiRecords.id, fai.record.id),
          eq(faiRecords.tenantId, actor.tenantId),
          eq(faiRecords.status, "draft"),
        ),
      )
      .returning({ id: faiRecords.id });
    if (!changed.length) throw new ServiceError("fai_draft_required", 409);
    await recordAudit(tx, {
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      action: "fai.record.finalized",
      entityType: "fai_record",
      entityId: fai.record.id,
      metadata: { submissionId, productRevisionId: fai.record.productRevisionId, demo: true },
    });
  });
  return getFaiRecord(db, actor, submissionId);
}

export async function listPpapGrants(db: DbExecutor, actor: Actor, submissionId: string) {
  await ownerSubmission(db, actor, submissionId);
  const grants = await db
    .select({ grant: ppapShareGrants, user: users })
    .from(ppapShareGrants)
    .innerJoin(users, eq(ppapShareGrants.grantedToUserId, users.id))
    .where(
      and(
        eq(ppapShareGrants.tenantId, actor.tenantId),
        eq(ppapShareGrants.submissionId, submissionId),
      ),
    )
    .orderBy(desc(ppapShareGrants.createdAt));
  const decisions = await db
    .select()
    .from(ppapClientDecisions)
    .where(
      and(
        eq(ppapClientDecisions.tenantId, actor.tenantId),
        eq(ppapClientDecisions.submissionId, submissionId),
      ),
    );
  return grants.map(({ grant, user }) => ({
    ...grant,
    recipientEmail: user.email,
    decision: decisions.find((decision) => decision.grantId === grant.id) ?? null,
  }));
}

export async function grantPpapAccess(
  db: DbExecutor,
  actor: Actor,
  input: { submissionId: string; recipientEmail: string; expiresAt: Date; reason: string },
) {
  assertPermission(actor, "ppap:manage");
  const { submission, project } = await ownerSubmission(db, actor, input.submissionId);
  if (submission.status !== "psw_signed") throw new ServiceError("ppap_share_signed_required", 409);
  const reason = requiredText(input.reason, "ppap_share_reason_required");
  if (
    !Number.isFinite(input.expiresAt.getTime()) ||
    input.expiresAt <= new Date() ||
    input.expiresAt.getTime() > Date.now() + 30 * 24 * 60 * 60 * 1000
  )
    throw new ServiceError("ppap_share_expiry_invalid", 400);
  const [recipient] = await db
    .select({ id: users.id, isActive: users.isActive })
    .from(users)
    .where(eq(users.email, input.recipientEmail.trim().toLowerCase()))
    .limit(1);
  if (!recipient?.isActive || recipient.id === actor.userId)
    throw new ServiceError("ppap_share_recipient_invalid", 404);
  const [membership] = await db
    .select({ id: memberships.id })
    .from(memberships)
    .where(
      and(
        eq(memberships.tenantId, actor.tenantId),
        eq(memberships.userId, recipient.id),
        project.siteId
          ? or(isNull(memberships.siteId), eq(memberships.siteId, project.siteId))
          : isNull(memberships.siteId),
        or(eq(memberships.role, "consultant"), eq(memberships.role, "auditor")),
      ),
    )
    .limit(1);
  if (!membership) throw new ServiceError("ppap_share_recipient_invalid", 404);
  const id = randomUUID();
  await db.transaction(async (tx) => {
    await tx.insert(ppapShareGrants).values({
      id,
      tenantId: actor.tenantId,
      submissionId: input.submissionId,
      grantedToUserId: recipient.id,
      grantedByUserId: actor.userId,
      reason,
      expiresAt: input.expiresAt,
    });
    await recordAudit(tx, {
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      action: "ppap.share.granted",
      entityType: "ppap_share_grant",
      entityId: id,
      metadata: {
        submissionId: input.submissionId,
        recipientId: recipient.id,
        expiresAt: input.expiresAt.toISOString(),
        reason,
      },
    });
  });
  return { id };
}

export async function revokePpapAccess(
  db: DbExecutor,
  actor: Actor,
  input: { grantId: string; reason: string },
) {
  assertPermission(actor, "ppap:manage");
  const [grant] = await db
    .select()
    .from(ppapShareGrants)
    .where(and(eq(ppapShareGrants.tenantId, actor.tenantId), eq(ppapShareGrants.id, input.grantId)))
    .limit(1);
  if (!grant) throw new ServiceError("ppap_share_not_found", 404);
  await ownerSubmission(db, actor, grant.submissionId);
  if (grant.revokedAt) throw new ServiceError("ppap_share_revoked", 409);
  const reason = requiredText(input.reason, "ppap_share_reason_required");
  await db.transaction(async (tx) => {
    const changed = await tx
      .update(ppapShareGrants)
      .set({ revokedAt: new Date(), revokedByUserId: actor.userId, revokeReason: reason })
      .where(and(eq(ppapShareGrants.id, grant.id), isNull(ppapShareGrants.revokedAt)))
      .returning({ id: ppapShareGrants.id });
    if (!changed.length) throw new ServiceError("ppap_share_revoked", 409);
    await recordAudit(tx, {
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      action: "ppap.share.revoked",
      entityType: "ppap_share_grant",
      entityId: grant.id,
      metadata: { submissionId: grant.submissionId, reason },
    });
  });
}

async function activeGrant(db: DbExecutor, actor: Actor, grantId: string, at: Date) {
  const [row] = await db
    .select({ grant: ppapShareGrants, submission: ppapSubmissions, user: users, project: projects })
    .from(ppapShareGrants)
    .innerJoin(
      ppapSubmissions,
      and(
        eq(ppapShareGrants.submissionId, ppapSubmissions.id),
        eq(ppapSubmissions.tenantId, actor.tenantId),
        eq(ppapSubmissions.status, "psw_signed"),
      ),
    )
    .innerJoin(
      projects,
      and(eq(ppapSubmissions.projectId, projects.id), eq(projects.tenantId, actor.tenantId)),
    )
    .innerJoin(users, eq(users.id, ppapShareGrants.grantedToUserId))
    .where(
      and(
        eq(ppapShareGrants.id, grantId),
        eq(ppapShareGrants.tenantId, actor.tenantId),
        eq(ppapShareGrants.grantedToUserId, actor.userId),
        gt(ppapShareGrants.expiresAt, at),
        isNull(ppapShareGrants.revokedAt),
        eq(users.isActive, true),
      ),
    )
    .limit(1);
  if (!row || !["consultant", "auditor"].includes(actor.role))
    throw new ServiceError("ppap_share_unavailable", 403);
  if (actor.siteId && actor.siteId !== row.project.siteId)
    throw new ServiceError("ppap_share_unavailable", 403);
  const [membership] = await db
    .select({ id: memberships.id })
    .from(memberships)
    .where(
      and(
        eq(memberships.tenantId, actor.tenantId),
        eq(memberships.userId, actor.userId),
        eq(memberships.role, actor.role),
        row.project.siteId
          ? or(isNull(memberships.siteId), eq(memberships.siteId, row.project.siteId))
          : isNull(memberships.siteId),
      ),
    )
    .limit(1);
  if (!membership) throw new ServiceError("ppap_share_unavailable", 403);
  return row;
}

export async function getSharedPpap(
  db: DbExecutor,
  actor: Actor,
  grantId: string,
  at = new Date(),
) {
  const row = await activeGrant(db, actor, grantId, at);
  const items = await db
    .select({ item: ppapSubmissionItems, requirement: ppapElementRequirements })
    .from(ppapSubmissionItems)
    .innerJoin(
      ppapElementRequirements,
      and(
        eq(ppapSubmissionItems.requirementId, ppapElementRequirements.id),
        eq(ppapElementRequirements.tenantId, actor.tenantId),
      ),
    )
    .where(
      and(
        eq(ppapSubmissionItems.tenantId, actor.tenantId),
        eq(ppapSubmissionItems.submissionId, row.submission.id),
      ),
    )
    .orderBy(asc(ppapElementRequirements.sequence));
  const [decision] = await db
    .select()
    .from(ppapClientDecisions)
    .where(
      and(
        eq(ppapClientDecisions.tenantId, actor.tenantId),
        eq(ppapClientDecisions.grantId, grantId),
      ),
    )
    .limit(1);
  const fai = await readFai(db, actor.tenantId, row.submission.id);
  return {
    submission: row.submission,
    grant: row.grant,
    items: items.map(({ item, requirement }) => ({
      code: requirement.code,
      status: item.status,
      required: item.required,
      sourceKind: item.sourceKind,
      sourceEntityId: item.sourceEntityId,
      sourceVersion: item.sourceVersion,
    })),
    fai: fai?.record.status === "finalized" ? fai : null,
    decision: decision ?? null,
    notice: "DÉMO — non normatif ; lecture nominative sans téléchargement public.",
  };
}

export async function recordPpapClientDecision(
  db: DbExecutor,
  actor: Actor,
  input: {
    grantId: string;
    decision: "acknowledged" | "changes_requested" | "rejected";
    comment: string;
  },
) {
  const row = await activeGrant(db, actor, input.grantId, new Date());
  if (!["acknowledged", "changes_requested", "rejected"].includes(input.decision))
    throw new ServiceError("ppap_decision_invalid", 400);
  const comment = requiredText(input.comment, "ppap_decision_comment_required");
  const id = randomUUID();
  try {
    await db.transaction(async (tx) => {
      // Serialize decision with revocation of the same grant.
      await tx
        .select({ id: ppapShareGrants.id })
        .from(ppapShareGrants)
        .where(
          and(eq(ppapShareGrants.id, input.grantId), eq(ppapShareGrants.tenantId, actor.tenantId)),
        )
        .for("update");
      await activeGrant(tx, actor, input.grantId, new Date());
      await tx.insert(ppapClientDecisions).values({
        id,
        tenantId: actor.tenantId,
        grantId: input.grantId,
        submissionId: row.submission.id,
        decidedByUserId: actor.userId,
        decision: input.decision,
        comment,
      });
      await recordAudit(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        action: "ppap.client.decision.recorded",
        entityType: "ppap_client_decision",
        entityId: id,
        metadata: {
          submissionId: row.submission.id,
          grantId: input.grantId,
          decision: input.decision,
          comment,
        },
      });
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw new ServiceError("ppap_decision_already_recorded", 409);
    throw error;
  }
  return { id };
}
