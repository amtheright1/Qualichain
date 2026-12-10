import { randomUUID } from "node:crypto";
import type { ProductRevisionStatus, ProductRevisionWorkflowAction } from "@qualichain/db/schema";
import {
  characteristicProcessLinks,
  characteristics,
  processes,
  processSteps,
  productRevisions,
  productRevisionWorkflowEvents,
  products,
  projects,
  sites,
  users,
  workElementCategories,
  workElements,
} from "@qualichain/db/schema";
import type {
  ApproveProductRevisionInput,
  ProductRevisionWorkflowActionInput,
} from "@qualichain/validation";
import { and, asc, count, desc, eq, isNotNull, isNull, or, sql } from "drizzle-orm";
import {
  type Actor,
  assertPermission,
  type DbExecutor,
  recordAudit,
  ServiceError,
} from "./services";

export type RevisionImpact = {
  processes: Array<{ id: string; code: string; name: string }>;
  processSteps: Array<{ id: string; code: string; name: string; sequence: number }>;
  workElements: Array<{ id: string; name: string; categoryCode: string }>;
  characteristics: Array<{ id: string; code: string; name: string }>;
  characteristicLinks: number;
};

export type ProductRevisionWorkflowEvent = {
  id: string;
  action: ProductRevisionWorkflowAction;
  fromStatus: ProductRevisionStatus | null;
  toStatus: ProductRevisionStatus;
  comment: string;
  signatureIntent: string | null;
  actorUserId: string;
  actorName: string;
  actorRole: string;
  occurredAt: Date;
};

export type ProductRevisionWorkflowDetail = {
  id: string;
  productId: string;
  productCode: string;
  productName: string;
  revision: string;
  label: string | null;
  status: ProductRevisionStatus;
  projectId: string | null;
  projectCode: string | null;
  projectName: string | null;
  siteId: string | null;
  siteCode: string | null;
  siteName: string | null;
  events: ProductRevisionWorkflowEvent[];
  impact: RevisionImpact;
};

type ScopedRevision = {
  id: string;
  tenantId: string;
  productId: string;
  productCode: string;
  productName: string;
  revision: string;
  label: string | null;
  status: ProductRevisionStatus;
  projectId: string | null;
  projectCode: string | null;
  projectName: string | null;
  projectSiteId: string | null;
  siteId: string | null;
  siteCode: string | null;
  siteName: string | null;
};

const SIGNATURE_INTENT = "approve_product_revision";

export type UpdateProductRevisionDraftInput = {
  productRevisionId: string;
  label: string | null;
  comment: string;
};

async function getScopedRevision(
  db: DbExecutor,
  actor: Actor,
  productRevisionId: string,
): Promise<ScopedRevision | null> {
  const [revision] = await db
    .select({
      id: productRevisions.id,
      tenantId: productRevisions.tenantId,
      productId: productRevisions.productId,
      productCode: products.code,
      productName: products.name,
      revision: productRevisions.revision,
      label: productRevisions.label,
      status: productRevisions.status,
      projectId: productRevisions.projectId,
      projectCode: projects.code,
      projectName: projects.name,
      projectSiteId: projects.siteId,
      siteId: productRevisions.siteId,
      siteCode: sites.code,
      siteName: sites.name,
    })
    .from(productRevisions)
    .innerJoin(
      products,
      and(eq(products.id, productRevisions.productId), eq(products.tenantId, actor.tenantId)),
    )
    .leftJoin(
      projects,
      and(eq(projects.id, productRevisions.projectId), eq(projects.tenantId, actor.tenantId)),
    )
    .leftJoin(sites, and(eq(sites.id, productRevisions.siteId), eq(sites.tenantId, actor.tenantId)))
    .where(
      and(
        eq(productRevisions.id, productRevisionId),
        eq(productRevisions.tenantId, actor.tenantId),
        or(isNull(productRevisions.projectId), isNotNull(projects.id)) ?? sql`false`,
        or(
          isNull(productRevisions.siteId),
          isNull(projects.siteId),
          eq(productRevisions.siteId, projects.siteId),
        ) ?? sql`false`,
        ...(actor.siteId
          ? [
              or(
                eq(productRevisions.siteId, actor.siteId),
                and(isNull(productRevisions.siteId), eq(projects.siteId, actor.siteId)),
              ) ?? sql`false`,
            ]
          : []),
      ),
    )
    .limit(1);
  return revision ?? null;
}

async function getRevisionImpact(
  db: DbExecutor,
  actor: Actor,
  productRevisionId: string,
): Promise<RevisionImpact> {
  const [processRows, stepRows, elementRows, characteristicRows, linkCountRows] = await Promise.all(
    [
      db
        .select({ id: processes.id, code: processes.code, name: processes.name })
        .from(processes)
        .where(
          and(
            eq(processes.tenantId, actor.tenantId),
            eq(processes.productRevisionId, productRevisionId),
          ),
        )
        .orderBy(asc(processes.code)),
      db
        .select({
          id: processSteps.id,
          code: processSteps.code,
          name: processSteps.name,
          sequence: processSteps.sequence,
        })
        .from(processSteps)
        .innerJoin(
          processes,
          and(eq(processes.id, processSteps.processId), eq(processes.tenantId, actor.tenantId)),
        )
        .where(
          and(
            eq(processSteps.tenantId, actor.tenantId),
            eq(processes.productRevisionId, productRevisionId),
          ),
        )
        .orderBy(asc(processes.code), asc(processSteps.sequence)),
      db
        .select({
          id: workElements.id,
          name: workElements.name,
          categoryCode: workElementCategories.code,
        })
        .from(workElements)
        .innerJoin(
          processSteps,
          and(
            eq(processSteps.id, workElements.processStepId),
            eq(processSteps.tenantId, actor.tenantId),
          ),
        )
        .innerJoin(
          processes,
          and(eq(processes.id, processSteps.processId), eq(processes.tenantId, actor.tenantId)),
        )
        .innerJoin(
          workElementCategories,
          and(
            eq(workElementCategories.id, workElements.categoryId),
            eq(workElementCategories.tenantId, actor.tenantId),
          ),
        )
        .where(
          and(
            eq(workElements.tenantId, actor.tenantId),
            eq(processes.productRevisionId, productRevisionId),
          ),
        )
        .orderBy(asc(processes.code), asc(processSteps.sequence), asc(workElements.name)),
      db
        .select({ id: characteristics.id, code: characteristics.code, name: characteristics.name })
        .from(characteristics)
        .where(
          and(
            eq(characteristics.tenantId, actor.tenantId),
            eq(characteristics.productRevisionId, productRevisionId),
          ),
        )
        .orderBy(asc(characteristics.code)),
      db
        .select({ value: count() })
        .from(characteristicProcessLinks)
        .innerJoin(
          characteristics,
          and(
            eq(characteristics.id, characteristicProcessLinks.characteristicId),
            eq(characteristics.tenantId, actor.tenantId),
            eq(characteristics.productRevisionId, productRevisionId),
          ),
        )
        .innerJoin(
          processSteps,
          and(
            eq(processSteps.id, characteristicProcessLinks.processStepId),
            eq(processSteps.tenantId, actor.tenantId),
          ),
        )
        .innerJoin(
          processes,
          and(
            eq(processes.id, processSteps.processId),
            eq(processes.tenantId, actor.tenantId),
            eq(processes.productRevisionId, productRevisionId),
          ),
        )
        .where(eq(characteristicProcessLinks.tenantId, actor.tenantId)),
    ],
  );

  return {
    processes: processRows,
    processSteps: stepRows,
    workElements: elementRows,
    characteristics: characteristicRows,
    characteristicLinks: Number(linkCountRows[0]?.value ?? 0),
  };
}

export async function getProductRevisionWorkflow(
  db: DbExecutor,
  actor: Actor,
  productRevisionId: string,
): Promise<ProductRevisionWorkflowDetail | null> {
  assertPermission(actor, "reference:read");
  const revision = await getScopedRevision(db, actor, productRevisionId);
  if (!revision) {
    return null;
  }

  const [eventRows, impact] = await Promise.all([
    db
      .select({
        id: productRevisionWorkflowEvents.id,
        action: productRevisionWorkflowEvents.action,
        fromStatus: productRevisionWorkflowEvents.fromStatus,
        toStatus: productRevisionWorkflowEvents.toStatus,
        comment: productRevisionWorkflowEvents.comment,
        signatureIntent: productRevisionWorkflowEvents.signatureIntent,
        actorUserId: productRevisionWorkflowEvents.actorUserId,
        actorName: users.displayName,
        actorRole: productRevisionWorkflowEvents.actorRole,
        occurredAt: productRevisionWorkflowEvents.occurredAt,
      })
      .from(productRevisionWorkflowEvents)
      .innerJoin(users, eq(users.id, productRevisionWorkflowEvents.actorUserId))
      .where(
        and(
          eq(productRevisionWorkflowEvents.tenantId, actor.tenantId),
          eq(productRevisionWorkflowEvents.productRevisionId, productRevisionId),
        ),
      )
      .orderBy(
        asc(productRevisionWorkflowEvents.occurredAt),
        asc(productRevisionWorkflowEvents.id),
      ),
    getRevisionImpact(db, actor, productRevisionId),
  ]);

  return {
    id: revision.id,
    productId: revision.productId,
    productCode: revision.productCode,
    productName: revision.productName,
    revision: revision.revision,
    label: revision.label,
    status: revision.status,
    projectId: revision.projectId,
    projectCode: revision.projectCode,
    projectName: revision.projectName,
    siteId: revision.siteId ?? revision.projectSiteId,
    siteCode: revision.siteCode,
    siteName: revision.siteName,
    events: eventRows,
    impact,
  };
}

export async function updateProductRevisionDraft(
  db: DbExecutor,
  actor: Actor,
  input: UpdateProductRevisionDraftInput,
): Promise<void> {
  assertPermission(actor, "workflow:submit");
  const nextLabel = input.label?.trim() || null;

  await db.transaction(async (tx) => {
    const revision = await getScopedRevision(tx, actor, input.productRevisionId);
    if (!revision) {
      throw new ServiceError("invalid_product_revision", 404);
    }
    if (revision.status !== "draft") {
      throw new ServiceError("product_revision_locked", 409);
    }
    if (revision.label === nextLabel) {
      throw new ServiceError("workflow_no_changes", 400);
    }

    const eventId = randomUUID();
    await tx.insert(productRevisionWorkflowEvents).values({
      id: eventId,
      tenantId: actor.tenantId,
      productRevisionId: input.productRevisionId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "draft_updated",
      fromStatus: "draft",
      toStatus: "draft",
      comment: input.comment.trim(),
      signatureIntent: null,
    });
    const [updated] = await tx
      .update(productRevisions)
      .set({ label: nextLabel, updatedAt: new Date() })
      .where(
        and(
          eq(productRevisions.id, input.productRevisionId),
          eq(productRevisions.tenantId, actor.tenantId),
          eq(productRevisions.status, "draft"),
          revision.label === null
            ? isNull(productRevisions.label)
            : eq(productRevisions.label, revision.label),
        ),
      )
      .returning({ id: productRevisions.id });
    if (!updated) {
      throw new ServiceError("workflow_concurrent_edit", 409);
    }
    await recordAudit(tx, {
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      action: "product_revision.draft_updated",
      entityType: "product_revision",
      entityId: input.productRevisionId,
      metadata: {
        actorRole: actor.role,
        fromStatus: "draft",
        toStatus: "draft",
        previousLabel: revision.label,
        label: nextLabel,
        comment: input.comment.trim(),
      },
    });
  });
}

async function transitionProductRevision(
  db: DbExecutor,
  actor: Actor,
  input: ProductRevisionWorkflowActionInput,
  action: ProductRevisionWorkflowAction,
  expectedStatus: ProductRevisionStatus,
  nextStatus: ProductRevisionStatus,
): Promise<void> {
  const permission =
    action === "submitted" || action === "withdrawn" ? "workflow:submit" : "workflow:review";
  assertPermission(actor, permission);

  await db.transaction(async (tx) => {
    const revision = await getScopedRevision(tx, actor, input.productRevisionId);
    if (!revision) {
      throw new ServiceError("invalid_product_revision", 404);
    }
    if (revision.status !== expectedStatus) {
      throw new ServiceError("workflow_invalid_transition", 409);
    }

    if (action === "approved" || action === "changes_requested") {
      const [submission] = await tx
        .select({ actorUserId: productRevisionWorkflowEvents.actorUserId })
        .from(productRevisionWorkflowEvents)
        .where(
          and(
            eq(productRevisionWorkflowEvents.tenantId, actor.tenantId),
            eq(productRevisionWorkflowEvents.productRevisionId, input.productRevisionId),
            eq(productRevisionWorkflowEvents.action, "submitted"),
          ),
        )
        .orderBy(desc(productRevisionWorkflowEvents.occurredAt))
        .limit(1);
      if (submission?.actorUserId === actor.userId) {
        throw new ServiceError(
          action === "approved" ? "workflow_self_approval" : "workflow_self_review",
          403,
        );
      }
    }

    const eventId = randomUUID();
    const signatureIntent = action === "approved" ? SIGNATURE_INTENT : null;
    await tx.insert(productRevisionWorkflowEvents).values({
      id: eventId,
      tenantId: actor.tenantId,
      productRevisionId: input.productRevisionId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action,
      fromStatus: expectedStatus,
      toStatus: nextStatus,
      comment: input.comment.trim(),
      signatureIntent,
    });

    const [updated] = await tx
      .update(productRevisions)
      .set({ status: nextStatus, updatedAt: new Date() })
      .where(
        and(
          eq(productRevisions.id, input.productRevisionId),
          eq(productRevisions.tenantId, actor.tenantId),
          eq(productRevisions.status, expectedStatus),
        ),
      )
      .returning({ id: productRevisions.id });
    if (!updated) {
      throw new ServiceError("workflow_invalid_transition", 409);
    }

    await recordAudit(tx, {
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      action: `product_revision.${action}`,
      entityType: "product_revision",
      entityId: input.productRevisionId,
      metadata: {
        actorRole: actor.role,
        fromStatus: expectedStatus,
        toStatus: nextStatus,
        comment: input.comment.trim(),
        signatureIntent,
      },
    });
  });
}

export async function submitProductRevisionForReview(
  db: DbExecutor,
  actor: Actor,
  input: ProductRevisionWorkflowActionInput,
): Promise<void> {
  await transitionProductRevision(db, actor, input, "submitted", "draft", "in_review");
}

export async function requestProductRevisionChanges(
  db: DbExecutor,
  actor: Actor,
  input: ProductRevisionWorkflowActionInput,
): Promise<void> {
  await transitionProductRevision(db, actor, input, "changes_requested", "in_review", "draft");
}

export async function approveProductRevision(
  db: DbExecutor,
  actor: Actor,
  input: ApproveProductRevisionInput,
): Promise<void> {
  if (!input.confirmed) {
    throw new ServiceError("workflow_approval_confirmation_required", 400);
  }
  await transitionProductRevision(db, actor, input, "approved", "in_review", "approved");
}

export async function withdrawProductRevision(
  db: DbExecutor,
  actor: Actor,
  input: ProductRevisionWorkflowActionInput,
): Promise<void> {
  assertPermission(actor, "workflow:submit");
  const revision = await getScopedRevision(db, actor, input.productRevisionId);
  if (!revision) {
    throw new ServiceError("invalid_product_revision", 404);
  }
  if (revision.status !== "draft" && revision.status !== "in_review") {
    throw new ServiceError("workflow_invalid_transition", 409);
  }
  await transitionProductRevision(db, actor, input, "withdrawn", revision.status, "withdrawn");
}
