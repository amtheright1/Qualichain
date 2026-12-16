import { randomUUID } from "node:crypto";
import {
  fmeaActionEvidence,
  fmeaActions,
  fmeaCauses,
  fmeaChangeProposals,
  fmeaFailureChains,
  fmeaFailureModes,
  fmeaFunctions,
  fmeaNonconformities,
  fmeaRatingHistory,
  fmeaStructureNodes,
  fmeas,
  fmeaWorkflowEvents,
} from "@qualichain/db/schema";
import { and, desc, eq } from "drizzle-orm";
import { assertProjectModulePermission } from "./apqp-services";
import { listFmeas } from "./fmea-services";
import {
  type Actor,
  assertPermission,
  type DbExecutor,
  recordAudit,
  ServiceError,
} from "./services";

export async function accessibleFmea(db: DbExecutor, actor: Actor, id: string) {
  const [row] = await db
    .select()
    .from(fmeas)
    .where(and(eq(fmeas.id, id), eq(fmeas.tenantId, actor.tenantId)))
    .limit(1);
  if (!row) throw new ServiceError("invalid_fmea", 404);
  if (!(await listFmeas(db, actor, row.projectId)).some((item) => item.id === id))
    throw new ServiceError("invalid_fmea", 404);
  return row;
}

export async function transitionFmea(
  db: DbExecutor,
  actor: Actor,
  input: {
    fmeaId: string;
    action: "submitted" | "approved" | "changes_requested";
    comment: string;
    confirmed?: boolean;
  },
) {
  if (!input.comment.trim()) throw new ServiceError("fmea_comment_required", 400);
  if (input.action === "approved" && !input.confirmed)
    throw new ServiceError("workflow_approval_confirmation_required", 400);
  if (input.action !== "submitted" && actor.role !== "quality_engineer")
    throw new ServiceError("forbidden", 403);
  await db.transaction(async (tx) => {
    const fmea = await accessibleFmea(tx, actor, input.fmeaId);
    await assertProjectModulePermission(tx, actor, fmea.projectId, "fmea:manage", true);
    const from =
      input.action === "submitted"
        ? fmea.status === "draft" || fmea.status === "in_progress"
          ? fmea.status
          : null
        : fmea.status === "in_review"
          ? fmea.status
          : null;
    if (!from) throw new ServiceError("workflow_invalid_transition", 409);
    if (input.action !== "submitted") {
      const [submission] = await tx
        .select()
        .from(fmeaWorkflowEvents)
        .where(
          and(
            eq(fmeaWorkflowEvents.tenantId, actor.tenantId),
            eq(fmeaWorkflowEvents.fmeaId, fmea.id),
            eq(fmeaWorkflowEvents.action, "submitted"),
          ),
        )
        .orderBy(desc(fmeaWorkflowEvents.occurredAt))
        .limit(1);
      if (!submission || submission.actorUserId === actor.userId)
        throw new ServiceError("workflow_self_review", 403);
    }
    const to =
      input.action === "approved"
        ? "approved"
        : input.action === "submitted"
          ? "in_review"
          : "draft";
    const [updated] = await tx
      .update(fmeas)
      .set({ status: to, updatedAt: new Date() })
      .where(and(eq(fmeas.id, fmea.id), eq(fmeas.tenantId, actor.tenantId), eq(fmeas.status, from)))
      .returning({ id: fmeas.id });
    if (!updated) throw new ServiceError("workflow_invalid_transition", 409);
    await tx.insert(fmeaWorkflowEvents).values({
      id: randomUUID(),
      tenantId: actor.tenantId,
      fmeaId: fmea.id,
      actorUserId: actor.userId,
      action: input.action,
      fromStatus: from,
      toStatus: to,
      comment: input.comment.trim(),
    });
    await recordAudit(tx, {
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      action: `fmea.${input.action}`,
      entityType: "fmea",
      entityId: fmea.id,
      metadata: { comment: input.comment.trim(), from, to, version: fmea.version },
    });
  });
}

export async function createFmeaProposal(
  db: DbExecutor,
  actor: Actor,
  input: {
    fmeaId: string;
    chainId: string;
    kind: "nonconformity" | "claim";
    externalReference: string;
    description: string;
    proposedEffect: string;
    rationale: string;
  },
) {
  assertPermission(actor, "fmea:manage");
  if (
    ![input.externalReference, input.description, input.proposedEffect, input.rationale].every(
      (value) => value.trim().length > 0,
    )
  )
    throw new ServiceError("invalid_fmea_input", 400);
  const source = await accessibleFmea(db, actor, input.fmeaId);
  if (source.status !== "approved") throw new ServiceError("fmea_approval_required", 409);
  const [approval] = await db
    .select({ id: fmeaWorkflowEvents.id })
    .from(fmeaWorkflowEvents)
    .where(
      and(
        eq(fmeaWorkflowEvents.tenantId, actor.tenantId),
        eq(fmeaWorkflowEvents.fmeaId, source.id),
        eq(fmeaWorkflowEvents.action, "approved"),
      ),
    )
    .limit(1);
  if (!approval) throw new ServiceError("fmea_approval_required", 409);
  const [chain] = await db
    .select()
    .from(fmeaFailureChains)
    .where(
      and(
        eq(fmeaFailureChains.tenantId, actor.tenantId),
        eq(fmeaFailureChains.fmeaId, source.id),
        eq(fmeaFailureChains.id, input.chainId),
      ),
    )
    .limit(1);
  if (!chain) throw new ServiceError("invalid_fmea_reference", 400);
  if (chain.effect === input.proposedEffect.trim()) throw new ServiceError("fmea_no_change", 400);
  const nonconformityId = randomUUID(),
    proposalId = randomUUID();
  await db.transaction(async (tx) => {
    await tx.insert(fmeaNonconformities).values({
      id: nonconformityId,
      tenantId: actor.tenantId,
      projectId: source.projectId,
      fmeaId: source.id,
      chainId: chain.id,
      kind: input.kind,
      externalReference: input.externalReference.trim(),
      description: input.description.trim(),
      createdByUserId: actor.userId,
    });
    await tx.insert(fmeaChangeProposals).values({
      id: proposalId,
      tenantId: actor.tenantId,
      nonconformityId,
      sourceFmeaId: source.id,
      chainId: chain.id,
      oldEffect: chain.effect,
      proposedEffect: input.proposedEffect.trim(),
      rationale: input.rationale.trim(),
      createdByUserId: actor.userId,
    });
    await recordAudit(tx, {
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      action: "fmea.proposal.created",
      entityType: "fmea_change_proposal",
      entityId: proposalId,
      metadata: {
        nonconformityId,
        sourceFmeaId: source.id,
        chainId: chain.id,
        oldEffect: chain.effect,
        proposedEffect: input.proposedEffect.trim(),
        rationale: input.rationale.trim(),
      },
    });
  });
  return { proposalId, nonconformityId };
}

export async function listFmeaProposals(db: DbExecutor, actor: Actor, fmeaId: string) {
  await accessibleFmea(db, actor, fmeaId);
  return db
    .select({ proposal: fmeaChangeProposals, nc: fmeaNonconformities })
    .from(fmeaChangeProposals)
    .innerJoin(fmeaNonconformities, eq(fmeaChangeProposals.nonconformityId, fmeaNonconformities.id))
    .where(
      and(
        eq(fmeaChangeProposals.tenantId, actor.tenantId),
        eq(fmeaNonconformities.tenantId, actor.tenantId),
        eq(fmeaChangeProposals.sourceFmeaId, fmeaId),
      ),
    );
}

function mapped(ids: Map<string, string>, id: string): string {
  const value = ids.get(id);
  if (!value) throw new ServiceError("invalid_fmea_reference", 409);
  return value;
}

async function cloneFmea(
  tx: DbExecutor,
  actor: Actor,
  source: typeof fmeas.$inferSelect,
  chainId: string,
  effect: string,
) {
  const id = randomUUID();
  const parentId = source.parentFmeaId ?? source.id;
  const version = source.version + 1;
  const [other] = await tx
    .select({ id: fmeas.id })
    .from(fmeas)
    .where(
      and(
        eq(fmeas.tenantId, actor.tenantId),
        eq(fmeas.parentFmeaId, parentId),
        eq(fmeas.version, version),
      ),
    )
    .limit(1);
  if (other) throw new ServiceError("fmea_revision_conflict", 409);
  await tx.insert(fmeas).values({
    id,
    tenantId: actor.tenantId,
    projectId: source.projectId,
    parentFmeaId: parentId,
    productRevisionId: source.productRevisionId,
    routingVersionId: source.routingVersionId,
    version,
    code: `${source.code}-V${version}`,
    name: source.name,
    description: source.description,
    type: source.type,
    ratingProfileId: source.ratingProfileId,
    processFamily: source.processFamily,
    createdByUserId: actor.userId,
    status: "draft",
  });
  const scoped = (
    table:
      | typeof fmeaStructureNodes
      | typeof fmeaFunctions
      | typeof fmeaFailureChains
      | typeof fmeaFailureModes
      | typeof fmeaCauses
      | typeof fmeaActions
      | typeof fmeaRatingHistory,
  ) => and(eq(table.tenantId, actor.tenantId), eq(table.fmeaId, source.id));
  const nodes = await tx.select().from(fmeaStructureNodes).where(scoped(fmeaStructureNodes));
  const nodeIds = new Map(nodes.map((row) => [row.id, randomUUID()]));
  const inserted = new Set<string>();
  while (inserted.size < nodes.length) {
    const ready = nodes.filter(
      (row) => !inserted.has(row.id) && (!row.parentId || inserted.has(row.parentId)),
    );
    if (!ready.length) throw new ServiceError("fmea_structure_cycle", 409);
    for (const row of ready) {
      await tx.insert(fmeaStructureNodes).values({
        ...row,
        id: mapped(nodeIds, row.id),
        fmeaId: id,
        parentId: row.parentId ? (nodeIds.get(row.parentId) ?? null) : null,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      inserted.add(row.id);
    }
  }
  const functions = await tx.select().from(fmeaFunctions).where(scoped(fmeaFunctions));
  const functionIds = new Map(functions.map((row) => [row.id, randomUUID()]));
  for (const row of functions)
    await tx.insert(fmeaFunctions).values({
      ...row,
      id: mapped(functionIds, row.id),
      fmeaId: id,
      structureNodeId: row.structureNodeId ? (nodeIds.get(row.structureNodeId) ?? null) : null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  const chains = await tx.select().from(fmeaFailureChains).where(scoped(fmeaFailureChains));
  const chainIds = new Map(chains.map((row) => [row.id, randomUUID()]));
  for (const row of chains)
    await tx.insert(fmeaFailureChains).values({
      ...row,
      id: mapped(chainIds, row.id),
      fmeaId: id,
      functionId: mapped(functionIds, row.functionId),
      effect: row.id === chainId ? effect : row.effect,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  const modes = await tx.select().from(fmeaFailureModes).where(scoped(fmeaFailureModes));
  const modeIds = new Map(modes.map((row) => [row.id, randomUUID()]));
  for (const row of modes)
    await tx.insert(fmeaFailureModes).values({
      ...row,
      id: mapped(modeIds, row.id),
      fmeaId: id,
      failureChainId: mapped(chainIds, row.failureChainId),
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  const causes = await tx.select().from(fmeaCauses).where(scoped(fmeaCauses));
  const causeIds = new Map(causes.map((row) => [row.id, randomUUID()]));
  for (const row of causes)
    await tx.insert(fmeaCauses).values({
      ...row,
      id: mapped(causeIds, row.id),
      fmeaId: id,
      failureModeId: mapped(modeIds, row.failureModeId),
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  const actions = await tx.select().from(fmeaActions).where(scoped(fmeaActions));
  const actionIds = new Map(actions.map((row) => [row.id, randomUUID()]));
  for (const row of actions)
    await tx.insert(fmeaActions).values({
      ...row,
      id: mapped(actionIds, row.id),
      fmeaId: id,
      causeId: mapped(causeIds, row.causeId),
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  for (const row of actions) {
    const evidence = await tx
      .select()
      .from(fmeaActionEvidence)
      .where(
        and(
          eq(fmeaActionEvidence.tenantId, actor.tenantId),
          eq(fmeaActionEvidence.actionId, row.id),
        ),
      );
    for (const proof of evidence)
      await tx.insert(fmeaActionEvidence).values({
        ...proof,
        id: randomUUID(),
        actionId: mapped(actionIds, row.id),
        createdAt: new Date(),
      });
  }
  const history = await tx.select().from(fmeaRatingHistory).where(scoped(fmeaRatingHistory));
  for (const row of history)
    await tx.insert(fmeaRatingHistory).values({
      ...row,
      id: randomUUID(),
      fmeaId: id,
      causeId: mapped(causeIds, row.causeId),
      actionId: row.actionId ? (actionIds.get(row.actionId) ?? null) : null,
    });
  return id;
}

export async function reviewFmeaProposal(
  db: DbExecutor,
  actor: Actor,
  input: { proposalId: string; decision: "accepted" | "rejected"; comment: string },
) {
  if (actor.role !== "quality_engineer") throw new ServiceError("forbidden", 403);
  if (!input.comment.trim()) throw new ServiceError("fmea_comment_required", 400);
  return db.transaction(async (tx) => {
    const [proposal] = await tx
      .select()
      .from(fmeaChangeProposals)
      .where(
        and(
          eq(fmeaChangeProposals.id, input.proposalId),
          eq(fmeaChangeProposals.tenantId, actor.tenantId),
          eq(fmeaChangeProposals.status, "pending"),
        ),
      )
      .limit(1);
    if (!proposal) throw new ServiceError("invalid_fmea_proposal", 404);
    if (proposal.createdByUserId === actor.userId)
      throw new ServiceError("workflow_self_review", 403);
    const source = await accessibleFmea(tx, actor, proposal.sourceFmeaId);
    if (source.status !== "approved") throw new ServiceError("fmea_approval_required", 409);
    const [chain] = await tx
      .select()
      .from(fmeaFailureChains)
      .where(
        and(
          eq(fmeaFailureChains.tenantId, actor.tenantId),
          eq(fmeaFailureChains.fmeaId, source.id),
          eq(fmeaFailureChains.id, proposal.chainId),
        ),
      )
      .limit(1);
    if (!chain || chain.effect !== proposal.oldEffect)
      throw new ServiceError("fmea_source_changed", 409);
    const newFmeaId =
      input.decision === "accepted"
        ? await cloneFmea(tx, actor, source, proposal.chainId, proposal.proposedEffect)
        : null;
    const [updated] = await tx
      .update(fmeaChangeProposals)
      .set({
        status: input.decision,
        reviewedByUserId: actor.userId,
        reviewComment: input.comment.trim(),
        reviewedAt: new Date(),
        newFmeaId,
      })
      .where(
        and(eq(fmeaChangeProposals.id, proposal.id), eq(fmeaChangeProposals.status, "pending")),
      )
      .returning({ id: fmeaChangeProposals.id });
    if (!updated) throw new ServiceError("fmea_proposal_conflict", 409);
    await recordAudit(tx, {
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      action: `fmea.proposal.${input.decision}`,
      entityType: "fmea_change_proposal",
      entityId: proposal.id,
      metadata: {
        sourceFmeaId: source.id,
        newFmeaId,
        comment: input.comment.trim(),
        oldEffect: proposal.oldEffect,
        proposedEffect: proposal.proposedEffect,
      },
    });
    return { newFmeaId };
  });
}
