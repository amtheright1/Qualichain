"use server";

import { getDatabase } from "@qualichain/db/client";
import {
  emailSchema,
  firstValidationError,
  formUuid,
  loginSchema,
  organizationRequestSchema,
  passwordConfirmationSchema,
} from "@qualichain/validation";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import type { FormState } from "@/lib/form-state";
import { getLocale } from "@/lib/i18n";
import { ORGANIZATION_DECISIONS } from "@/lib/platform-transitions";
import { validateRegistration } from "@/lib/registration-validation";
import {
  acceptInvitation,
  administrateOrganization,
  confirmEmailChange,
  disablePlatformAdministrator,
  getInvitationPreview,
  requestEmailChange,
  requestOrganization,
  requestReset,
  resetPassword,
  verifyOrganizationEmail,
} from "@/server/account-governance";
import { sendGovernanceMail } from "@/server/governance-mail";
import { isUniqueViolation, ServiceError } from "@/server/services";
import {
  getAuthSecret,
  getIdentityContext,
  SESSION_COOKIE,
  SITE_COOKIE,
  TENANT_COOKIE,
} from "@/server/session";

function fail(error: unknown): FormState {
  return {
    error:
      error instanceof ServiceError
        ? error.code
        : isUniqueViolation(error)
          ? "email_taken"
          : "unknown",
  };
}

export async function requestOrganizationAction(_: FormState, form: FormData): Promise<FormState> {
  const data = organizationRequestSchema.safeParse(Object.fromEntries(form));
  if (!data.success) return { fieldErrors: validateRegistration(form) };
  try {
    const { db } = await getDatabase();
    const mail = await requestOrganization(db, data.data, await getLocale(), getAuthSecret());
    if (mail) {
      const delivery = await sendGovernanceMail(mail);
      if (delivery === "failed") return { success: "request_saved", warning: "mail_failed" };
    }
    return {
      success:
        process.env.NODE_ENV !== "production" && (process.env.MAIL_PROVIDER ?? "local") === "local"
          ? "verify_local"
          : "verify_requested",
    };
  } catch (error) {
    if (error instanceof ServiceError && error.code === "organization_duplicate") {
      return { fieldErrors: { tenantName: error.code } };
    }
    return fail(error);
  }
}

export async function forgotPasswordAction(_: FormState, form: FormData): Promise<FormState> {
  const email = emailSchema.safeParse(form.get("email"));
  if (!email.success) return { error: firstValidationError(email.error) };
  const { db } = await getDatabase();
  const secret = getAuthSecret();
  const locale = await getLocale();
  try {
    // Queue the same continuation for every valid address, keeping delivery off the response path.
    const { after } = await import("next/server");
    after(async () => {
      try {
        const mail = await requestReset(db, email.data, locale, secret);
        if (mail && (await sendGovernanceMail(mail)) === "failed") {
          // Do not disclose delivery outcome or account existence on the public page.
          const { recordAudit } = await import("@/server/services");
          await recordAudit(db, {
            tenantId: null,
            actorUserId: null,
            action: "auth.reset_delivery_failed",
            entityType: "notification",
          });
        }
      } catch {
        // The recovery response is uniform. The user can submit a new request.
      }
    });
    return {
      success:
        process.env.NODE_ENV !== "production" && (process.env.MAIL_PROVIDER ?? "local") === "local"
          ? "reset_local"
          : "reset_requested",
    };
  } catch (error) {
    return fail(error);
  }
}

export async function verifyEmailAction(_: FormState, form: FormData): Promise<FormState> {
  const token = String(form.get("token") ?? "");
  const { db } = await getDatabase();
  try {
    if (form.get("change") === "1") {
      const identity = await getIdentityContext();
      if (!identity) return { error: "invalid_credentials" };
      await confirmEmailChange(db, token, identity.user.id, getAuthSecret());
      const store = await cookies();
      store.delete(SESSION_COOKIE);
      store.delete(TENANT_COOKIE);
      store.delete(SITE_COOKIE);
      return { success: "email_changed" };
    }
    const password = form.get("password");
    if (typeof password !== "string" || !password || password.length > 128)
      return { error: "password_required" };
    await verifyOrganizationEmail(db, token, password, getAuthSecret());
    return { success: "verified" };
  } catch (error) {
    return fail(error);
  }
}

export async function resetPasswordAction(_: FormState, form: FormData): Promise<FormState> {
  const data = passwordConfirmationSchema.safeParse(Object.fromEntries(form));
  if (!data.success) return { error: firstValidationError(data.error) };
  try {
    const { db } = await getDatabase();
    const mail = await resetPassword(
      db,
      String(form.get("token") ?? ""),
      data.data.password,
      getAuthSecret(),
    );
    const delivery = await sendGovernanceMail(mail);
    const store = await cookies();
    store.delete(SESSION_COOKIE);
    store.delete(TENANT_COOKIE);
    store.delete(SITE_COOKIE);
    return { success: "reset_done", warning: delivery === "failed" ? "mail_failed" : undefined };
  } catch (error) {
    return fail(error);
  }
}

export async function acceptInvitationAction(_: FormState, form: FormData): Promise<FormState> {
  const token = String(form.get("token") ?? "");
  const { db } = await getDatabase();
  const secret = getAuthSecret();
  const identity = await getIdentityContext();
  try {
    const invitation = await getInvitationPreview(db, token, secret);
    if (!invitation) return { error: "invalid_token" };
    const signedIn = identity?.user.email === invitation.email;
    const password = signedIn ? "" : String(form.get("password") ?? "");
    let newPassword: string | undefined;
    if (invitation.existing && !signedIn) {
      const parsed = loginSchema.safeParse({ email: invitation.email, password });
      if (!parsed.success) return { error: firstValidationError(parsed.error) };
    } else if (!invitation.existing) {
      const parsed = passwordConfirmationSchema.safeParse(Object.fromEntries(form));
      if (!parsed.success) return { error: firstValidationError(parsed.error) };
      newPassword = parsed.data.password;
    }
    const mail = await acceptInvitation(
      db,
      token,
      { password, newPassword, userId: identity?.user.id },
      secret,
    );
    const delivery = await sendGovernanceMail(mail);
    return {
      success: signedIn ? "invitation_existing" : "invitation_accepted",
      warning: delivery === "failed" ? "mail_failed" : undefined,
    };
  } catch (error) {
    return fail(error);
  }
}

export async function platformOrganizationAction(_: FormState, form: FormData): Promise<FormState> {
  const identity = await getIdentityContext();
  if (!identity?.user.platformAdmin) return { error: "forbidden" };
  const id = formUuid.safeParse(form.get("tenantId"));
  const action = ORGANIZATION_DECISIONS.find((decision) => decision === form.get("transition"));
  const reason = String(form.get("reason") ?? "").trim();
  if (!id.success || !reason || reason.length > 500 || !action) return { error: "invalid_input" };
  try {
    const mail = await administrateOrganization(
      identity.db,
      identity.user.id,
      id.data,
      action,
      reason,
      getAuthSecret(),
    );
    const delivery = mail ? await sendGovernanceMail(mail) : null;
    revalidatePath("/platform", "layout");
    return { success: "saved", warning: delivery === "failed" ? "mail_failed" : undefined };
  } catch (error) {
    return fail(error);
  }
}

export async function changeEmailAction(_: FormState, form: FormData): Promise<FormState> {
  const identity = await getIdentityContext();
  if (!identity) return { error: "forbidden" };
  const data = loginSchema.safeParse({ email: form.get("email"), password: form.get("password") });
  if (!data.success) return { error: firstValidationError(data.error) };
  try {
    const mail = await requestEmailChange(
      identity.db,
      identity.user.id,
      data.data.email,
      data.data.password,
      await getLocale(),
      getAuthSecret(),
    );
    const delivery = await sendGovernanceMail(mail);
    return delivery === "failed"
      ? { error: "mail_failed" }
      : { success: delivery === "local" ? "verify_local" : "email_sent" };
  } catch (error) {
    return fail(error);
  }
}

export async function disablePlatformAdministratorAction(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const identity = await getIdentityContext();
  if (!identity?.user.platformAdmin) return { error: "forbidden" };
  const id = formUuid.safeParse(form.get("userId"));
  if (!id.success) return { error: "invalid_input" };
  try {
    await disablePlatformAdministrator(
      identity.db,
      identity.user.id,
      id.data,
      String(form.get("reason") ?? ""),
    );
    revalidatePath("/platform", "layout");
    return { success: "saved" };
  } catch (error) {
    return fail(error);
  }
}

export async function activationPreviewAction(form: FormData) {
  const token = form.get("token");
  if (typeof token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const [{ db }, identity] = await Promise.all([getDatabase(), getIdentityContext()]);
  const preview = await getInvitationPreview(db, token, getAuthSecret());
  if (!preview) return null;
  return {
    email: preview.email,
    name: preview.name,
    logo: preview.logo,
    existing: preview.existing,
    signedIn: identity?.user.email === preview.email,
  };
}
