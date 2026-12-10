"use server";

import { revalidatePath } from "next/cache";
import type { FormState } from "@/lib/form-state";
import { ServiceError } from "@/server/services";
import { requireRequestContext } from "@/server/session";
import { submitTrainingAttempt } from "@/server/v2-training-services";

export type TrainingFormState = FormState & { correctCount?: number; questionCount?: number };

export async function trainingAttemptAction(
  _previous: TrainingFormState,
  form: FormData,
): Promise<TrainingFormState> {
  const { db, actor } = await requireRequestContext();
  try {
    const result = await submitTrainingAttempt(db, actor, {
      clientAttemptId: String(form.get("clientAttemptId") ?? ""),
      courseCode: String(form.get("courseCode") ?? ""),
      courseVersion: Number(form.get("courseVersion")),
      answers: {
        q1: String(form.get("q1") ?? ""),
        q2: String(form.get("q2") ?? ""),
        q3: String(form.get("q3") ?? ""),
      },
    });
    revalidatePath("/v2/training");
    return {
      success: "saved",
      correctCount: result.correctCount,
      questionCount: result.questionCount,
    };
  } catch (error) {
    return { error: error instanceof ServiceError ? error.code : "unknown" };
  }
}
