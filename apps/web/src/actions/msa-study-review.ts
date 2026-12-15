"use server";

import { revalidatePath } from "next/cache";
import { UUID_PATTERN } from "@/lib/reference-workspace";
import { reviewMsaStudy } from "@/server/msa-study-services";
import { ServiceError } from "@/server/services";
import { requireRequestContext } from "@/server/session";

export async function reviewMsaStudyAction(
  _previous: { error?: string },
  form: FormData,
): Promise<{ error?: string }> {
  const { db, actor } = await requireRequestContext();
  const id = String(form.get("id") ?? "");
  if (!UUID_PATTERN.test(id)) return { error: "msa_review_invalid" };
  try {
    await reviewMsaStudy(db, actor, {
      id,
      decision: String(form.get("decision") ?? ""),
      comment: String(form.get("comment") ?? ""),
      confirmed: form.get("confirmed") === "on",
    });
    revalidatePath(`/msa/studies/${id}`);
    return {};
  } catch (error) {
    return { error: error instanceof ServiceError ? error.code : "msa_review_invalid" };
  }
}
