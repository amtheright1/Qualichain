"use server";

import { createSiteSchema, firstValidationError } from "@qualichain/validation";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { FormState } from "@/lib/form-state";
import { createSite, ServiceError } from "@/server/services";
import { requireRequestContext } from "@/server/session";

export async function createSiteAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const context = await requireRequestContext();
  const parsed = createSiteSchema.safeParse({
    code: formData.get("code"),
    name: formData.get("name"),
  });
  if (!parsed.success) {
    return { error: firstValidationError(parsed.error) };
  }

  try {
    await createSite(context.db, context.actor, parsed.data);
  } catch (error) {
    return { error: error instanceof ServiceError ? error.code : "unknown" };
  }

  revalidatePath("/sites");
  revalidatePath("/dashboard");
  redirect("/sites?created=1");
}
