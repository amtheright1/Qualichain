import { msaRuleSets, msaStudies, msaStudyReviews } from "@qualichain/db/schema";
import { and, eq } from "drizzle-orm";
import { accessibleInstrument } from "./msa-services";
import { type Actor, type DbExecutor, recordAudit, ServiceError } from "./services";

export async function getMsaStudy(db: DbExecutor, actor: Actor, id: string, reviewing = false) {
  const [detail] = await db
    .select({ study: msaStudies, rules: msaRuleSets, review: msaStudyReviews })
    .from(msaStudies)
    .innerJoin(
      msaRuleSets,
      and(eq(msaRuleSets.id, msaStudies.ruleSetId), eq(msaRuleSets.tenantId, actor.tenantId)),
    )
    .leftJoin(
      msaStudyReviews,
      and(eq(msaStudyReviews.studyId, msaStudies.id), eq(msaStudyReviews.tenantId, actor.tenantId)),
    )
    .where(and(eq(msaStudies.tenantId, actor.tenantId), eq(msaStudies.id, id)));
  if (!detail) throw new ServiceError("msa_study_not_found", 404);
  const instrument = await accessibleInstrument(
    db,
    actor,
    detail.study.instrumentId,
    detail.study.characteristicId ?? undefined,
    reviewing,
    detail.study.projectId ?? undefined,
  );
  return { ...detail, instrument };
}

export function canReviewMsaStudy(actor: Actor, study: typeof msaStudies.$inferSelect) {
  return (
    actor.role === "quality_engineer" &&
    actor.userId !== study.createdByUserId &&
    Boolean(study.characteristicId)
  );
}

export async function reviewMsaStudy(
  db: DbExecutor,
  actor: Actor,
  input: {
    id: string;
    decision: string;
    comment: string;
    confirmed: boolean;
  },
) {
  if (
    !input.confirmed ||
    !input.comment.trim() ||
    input.comment.length > 2000 ||
    (input.decision !== "approved" && input.decision !== "rejected")
  ) {
    throw new ServiceError("msa_review_invalid", 400);
  }
  const decision = input.decision;
  return db.transaction(async (tx) => {
    const { study, rules } = await getMsaStudy(tx, actor, input.id, true);
    if (!canReviewMsaStudy(actor, study)) throw new ServiceError("forbidden", 403);
    if (decision === "approved" && (!rules.validated || study.acceptable !== true)) {
      throw new ServiceError("msa_review_not_eligible", 409);
    }
    const [review] = await tx
      .insert(msaStudyReviews)
      .values({
        studyId: study.id,
        tenantId: actor.tenantId,
        decision,
        reviewerId: actor.userId,
        comment: input.comment.trim(),
      })
      .onConflictDoNothing()
      .returning();
    if (!review) throw new ServiceError("msa_review_recorded", 409);
    await recordAudit(tx, {
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      action: "msa.study.reviewed",
      entityType: "msa_study",
      entityId: study.id,
      metadata: { decision, ruleSetId: rules.id, characteristicId: study.characteristicId },
    });
    return review;
  });
}
