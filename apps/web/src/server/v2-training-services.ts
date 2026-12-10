import { createHash, randomUUID } from "node:crypto";
import { v2TrainingAttempts } from "@qualichain/db/schema";
import { and, desc, eq } from "drizzle-orm";
import type { TrainingKey } from "../lib/v2-training-messages";
import {
  type Actor,
  assertPermission,
  type DbExecutor,
  isUniqueViolation,
  recordAudit,
  ServiceError,
} from "./services";

export const DEMO_COURSE = {
  code: "DEMO-RAMAQS-THREAD",
  version: 1,
  questions: [
    {
      id: "q1",
      label: "q1",
      options: [
        { id: "a", label: "q1a" },
        { id: "b", label: "q1b" },
        { id: "c", label: "q1c" },
      ],
      correct: "b",
    },
    {
      id: "q2",
      label: "q2",
      options: [
        { id: "a", label: "q2a" },
        { id: "b", label: "q2b" },
        { id: "c", label: "q2c" },
      ],
      correct: "c",
    },
    {
      id: "q3",
      label: "q3",
      options: [
        { id: "a", label: "q3a" },
        { id: "b", label: "q3b" },
        { id: "c", label: "q3c" },
      ],
      correct: "b",
    },
  ],
} as const satisfies {
  code: string;
  version: number;
  questions: readonly {
    id: string;
    label: TrainingKey;
    correct: string;
    options: readonly { id: string; label: TrainingKey }[];
  }[];
};

export function scoreDemoQuiz(answers: Record<string, string>) {
  if (
    !answers ||
    typeof answers !== "object" ||
    Array.isArray(answers) ||
    Object.keys(answers).length !== DEMO_COURSE.questions.length
  )
    throw new ServiceError("v2_training_answers_invalid", 400);
  const canonical: Record<string, string> = {};
  for (const question of DEMO_COURSE.questions) {
    const answer = answers[question.id];
    if (!answer || !question.options.some((option) => option.id === answer))
      throw new ServiceError("v2_training_answers_invalid", 400);
    canonical[question.id] = answer;
  }
  return {
    answers: canonical,
    correctCount: DEMO_COURSE.questions.filter(
      (question) => canonical[question.id] === question.correct,
    ).length,
    questionCount: DEMO_COURSE.questions.length,
  };
}

export async function listMyTrainingAttempts(db: DbExecutor, actor: Actor) {
  assertPermission(actor, "tenant:read");
  return db
    .select({
      id: v2TrainingAttempts.id,
      courseCode: v2TrainingAttempts.courseCode,
      courseVersion: v2TrainingAttempts.courseVersion,
      correctCount: v2TrainingAttempts.correctCount,
      questionCount: v2TrainingAttempts.questionCount,
      createdAt: v2TrainingAttempts.createdAt,
    })
    .from(v2TrainingAttempts)
    .where(
      and(
        eq(v2TrainingAttempts.tenantId, actor.tenantId),
        eq(v2TrainingAttempts.userId, actor.userId),
        actor.siteId ? eq(v2TrainingAttempts.siteId, actor.siteId) : undefined,
      ),
    )
    .orderBy(desc(v2TrainingAttempts.createdAt), desc(v2TrainingAttempts.id));
}

export async function submitTrainingAttempt(
  db: DbExecutor,
  actor: Actor,
  input: {
    clientAttemptId: string;
    courseCode: string;
    courseVersion: number;
    answers: Record<string, string>;
  },
) {
  assertPermission(actor, "tenant:read");
  if (input.courseCode !== DEMO_COURSE.code || input.courseVersion !== DEMO_COURSE.version)
    throw new ServiceError("v2_training_course_unavailable", 409);
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(input.clientAttemptId)
  )
    throw new ServiceError("v2_training_attempt_invalid", 400);
  const scored = scoreDemoQuiz(input.answers);
  const fingerprint = createHash("sha256")
    .update(
      JSON.stringify({
        siteId: actor.siteId,
        code: input.courseCode,
        version: input.courseVersion,
        answers: scored.answers,
      }),
    )
    .digest("hex");
  const match = () =>
    db
      .select()
      .from(v2TrainingAttempts)
      .where(
        and(
          eq(v2TrainingAttempts.tenantId, actor.tenantId),
          eq(v2TrainingAttempts.userId, actor.userId),
          eq(v2TrainingAttempts.clientAttemptId, input.clientAttemptId),
        ),
      )
      .limit(1);
  const [existing] = await match();
  if (existing) {
    if (existing.fingerprint !== fingerprint) throw new ServiceError("v2_training_conflict", 409);
    return {
      id: existing.id,
      correctCount: existing.correctCount,
      questionCount: existing.questionCount,
      duplicate: true,
    };
  }
  const id = randomUUID();
  try {
    await db.transaction(async (tx) => {
      await tx.insert(v2TrainingAttempts).values({
        id,
        tenantId: actor.tenantId,
        siteId: actor.siteId,
        userId: actor.userId,
        clientAttemptId: input.clientAttemptId,
        courseCode: DEMO_COURSE.code,
        courseVersion: DEMO_COURSE.version,
        answers: scored.answers,
        fingerprint,
        correctCount: scored.correctCount,
        questionCount: scored.questionCount,
      });
      await recordAudit(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        action: "v2.training.attempt.recorded",
        entityType: "v2_training_attempt",
        entityId: id,
        metadata: {
          courseCode: DEMO_COURSE.code,
          courseVersion: DEMO_COURSE.version,
          correctCount: scored.correctCount,
          questionCount: scored.questionCount,
          siteId: actor.siteId,
          demo: true,
        },
      });
    });
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    const [concurrent] = await match();
    if (!concurrent || concurrent.fingerprint !== fingerprint)
      throw new ServiceError("v2_training_conflict", 409);
    return {
      id: concurrent.id,
      correctCount: concurrent.correctCount,
      questionCount: concurrent.questionCount,
      duplicate: true,
    };
  }
  return {
    id,
    correctCount: scored.correctCount,
    questionCount: scored.questionCount,
    duplicate: false,
  };
}
