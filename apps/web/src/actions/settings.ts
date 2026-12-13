"use server";

import { sessions } from "@qualichain/db/schema";
import { changePasswordSchema, firstValidationError } from "@qualichain/validation";
import { and, eq, isNull, ne } from "drizzle-orm";
import type { FormState } from "@/lib/form-state";
import { getLocale } from "@/lib/i18n";
import { allowAuthAttempt } from "@/server/auth-rate-limit";
import { sendGovernanceMail } from "@/server/governance-mail";
import { changePassword, recordAudit, ServiceError } from "@/server/services";
import { getAuthSecret, requireRequestContext } from "@/server/session";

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
    if (
      !(await allowAuthAttempt(context.db, "password_change", context.user.id, getAuthSecret(), 8))
    ) {
      return { error: "rate_limited" };
    }
    await changePassword(context.db, context.actor, {
      currentPassword: parsed.data.currentPassword,
      newPassword: parsed.data.newPassword,
    });
  } catch (error) {
    return { error: error instanceof ServiceError ? error.code : "unknown" };
  }

  const delivery = await sendGovernanceMail({
    to: context.user.email,
    locale: await getLocale(),
    kind: "password_changed",
  });
  return {
    success: "password_changed",
    warning: delivery === "failed" ? "mail_failed" : undefined,
  };
}

export async function revokeOtherSessionsAction(_: FormState): Promise<FormState> {
  const context = await requireRequestContext();
  await context.db.transaction(async (tx) => {
    const revoked = await tx
      .update(sessions)
      .set({ revokedAt: new Date() })
      .where(
        and(
          eq(sessions.userId, context.user.id),
          ne(sessions.id, context.sessionId),
          isNull(sessions.revokedAt),
        ),
      )
      .returning({ id: sessions.id });
    await recordAudit(tx, {
      tenantId: context.actor.tenantId,
      actorUserId: context.user.id,
      action: "auth.sessions_revoked",
      entityType: "user",
      entityId: context.user.id,
      metadata: { count: revoked.length },
    });
  });
  return { success: "saved" };
}
