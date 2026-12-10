"use server";

import { getDatabase } from "@qualichain/db/client";
import {
  firstValidationError,
  localeSchema,
  loginSchema,
  registerSchema,
} from "@qualichain/validation";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { type FormState, safeRedirectPath } from "@/lib/form-state";
import { LOCALE_COOKIE } from "@/lib/i18n";
import { getRequestMeta } from "@/server/request-meta";
import {
  authenticate,
  recordAudit,
  registerTenant,
  revokeSession,
  ServiceError,
} from "@/server/services";
import {
  getAuthSecret,
  getRequestContext,
  SESSION_COOKIE,
  sessionCookieOptions,
  TENANT_COOKIE,
  tenantCookieOptions,
} from "@/server/session";

function errorCode(error: unknown): string {
  return error instanceof ServiceError ? error.code : "unknown";
}

export async function loginAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const parsed = loginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) {
    return { error: firstValidationError(parsed.error) };
  }

  const { db } = await getDatabase();
  const meta = await getRequestMeta();

  try {
    const result = await authenticate(db, parsed.data, getAuthSecret(), meta);
    const firstMembership = result.memberships[0];
    if (!firstMembership) {
      await revokeSession(db, result.token, getAuthSecret());
      return { error: "no_membership" };
    }

    const store = await cookies();
    store.set(SESSION_COOKIE, result.token, sessionCookieOptions());
    store.set(TENANT_COOKIE, firstMembership.tenantId, tenantCookieOptions());
  } catch (error) {
    return { error: errorCode(error) };
  }

  redirect("/dashboard");
}

export async function registerAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const parsed = registerSchema.safeParse({
    tenantName: formData.get("tenantName"),
    displayName: formData.get("displayName"),
    email: formData.get("email"),
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword"),
  });
  if (!parsed.success) {
    return { error: firstValidationError(parsed.error) };
  }

  const { db } = await getDatabase();
  const meta = await getRequestMeta();

  try {
    await registerTenant(db, {
      tenantName: parsed.data.tenantName,
      displayName: parsed.data.displayName,
      email: parsed.data.email,
      password: parsed.data.password,
    });
    const result = await authenticate(
      db,
      { email: parsed.data.email, password: parsed.data.password },
      getAuthSecret(),
      meta,
    );
    const store = await cookies();
    store.set(SESSION_COOKIE, result.token, sessionCookieOptions());
    store.set(TENANT_COOKIE, result.memberships[0]?.tenantId ?? "", tenantCookieOptions());
  } catch (error) {
    return { error: errorCode(error) };
  }

  redirect("/dashboard");
}

export async function logoutAction(): Promise<void> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  const context = await getRequestContext();

  if (token) {
    const { db } = await getDatabase();
    if (context) {
      await recordAudit(db, {
        tenantId: context.actor.tenantId,
        actorUserId: context.actor.userId,
        action: "auth.logout",
        entityType: "session",
        entityId: context.sessionId,
      });
    }
    await revokeSession(db, token, getAuthSecret());
  }

  store.delete(SESSION_COOKIE);
  store.delete(TENANT_COOKIE);
  redirect("/login?signedOut=1");
}

export async function setLocaleAction(formData: FormData): Promise<void> {
  const parsed = localeSchema.safeParse(formData.get("locale"));
  const next = safeRedirectPath(formData.get("next"));

  if (!parsed.success || (parsed.data !== "fr" && parsed.data !== "en")) {
    redirect(next);
  }

  const store = await cookies();
  store.set(LOCALE_COOKIE, parsed.data, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });

  const context = await getRequestContext();
  if (context) {
    const { db } = await getDatabase();
    await recordAudit(db, {
      tenantId: context.actor.tenantId,
      actorUserId: context.actor.userId,
      action: "locale.changed",
      entityType: "user",
      entityId: context.actor.userId,
      metadata: { locale: parsed.data },
    });
  }

  redirect(next);
}

export async function switchTenantAction(formData: FormData): Promise<void> {
  const context = await getRequestContext();
  if (!context) {
    redirect("/login");
  }

  const tenantId = formData.get("tenantId");
  const membership = context.memberships.find((item) => item.tenantId === tenantId);
  if (!membership) {
    redirect("/dashboard");
  }

  const store = await cookies();
  store.set(TENANT_COOKIE, membership.tenantId, tenantCookieOptions());

  await recordAudit(context.db, {
    tenantId: membership.tenantId,
    actorUserId: context.actor.userId,
    action: "tenant.switched",
    entityType: "tenant",
    entityId: membership.tenantId,
    metadata: { from: context.actor.tenantId },
  });

  redirect("/dashboard");
}
