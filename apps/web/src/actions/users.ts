"use server";

import { createUserSchema, firstValidationError } from "@qualichain/validation";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { FormState } from "@/lib/form-state";
import { createUser, ServiceError } from "@/server/services";
import { requireRequestContext } from "@/server/session";

export async function createUserAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const context = await requireRequestContext();
  const rawSite = formData.get("siteId");
  const siteId = typeof rawSite === "string" && rawSite.length > 0 ? rawSite : null;

  const parsed = createUserSchema.safeParse({
    email: formData.get("email"),
    displayName: formData.get("displayName"),
    password: formData.get("password"),
    role: formData.get("role"),
    siteId,
  });
  if (!parsed.success) {
    return { error: firstValidationError(parsed.error) };
  }

  try {
    await createUser(context.db, context.actor, parsed.data);
  } catch (error) {
    return { error: error instanceof ServiceError ? error.code : "unknown" };
  }

  revalidatePath("/users");
  revalidatePath("/dashboard");
  redirect("/users?created=1");
}
