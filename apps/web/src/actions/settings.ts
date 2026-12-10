"use server";

import { changePasswordSchema, firstValidationError } from "@qualichain/validation";
import type { FormState } from "@/lib/form-state";
import { changePassword, ServiceError } from "@/server/services";
import { requireRequestContext } from "@/server/session";

export async function changePasswordAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const context = await requireRequestContext();
  const parsed = changePasswordSchema.safeParse({
    currentPassword: formData.get("currentPassword"),
    newPassword: formData.get("newPassword"),
    confirmPassword: formData.get("confirmPassword"),
  });
  if (!parsed.success) {
    return { error: firstValidationError(parsed.error) };
  }

  try {
    await changePassword(context.db, context.actor, {
      currentPassword: parsed.data.currentPassword,
      newPassword: parsed.data.newPassword,
    });
  } catch (error) {
    return { error: error instanceof ServiceError ? error.code : "unknown" };
  }

  return { success: "password_changed" };
}
