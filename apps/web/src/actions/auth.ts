"use server";

import { getDatabase } from "@qualichain/db/client";
import { firstValidationError, localeSchema, loginSchema } from "@qualichain/validation";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { type FormState, safeRedirectPath } from "@/lib/form-state";
import { LOCALE_COOKIE } from "@/lib/i18n";
import { allowAuthAttempt } from "@/server/auth-rate-limit";
import { getRequestMeta } from "@/server/request-meta";
import { authenticate, recordAudit, revokeSession, ServiceError } from "@/server/services";
import {
  getAuthSecret,
  getIdentityContext,
  getRequestContext,
  SESSION_COOKIE,
  SITE_COOKIE,
  sessionCookieOptions,
  TENANT_COOKIE,
  tenantCookieOptions,
} from "@/server/session";

export async function loginAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const parsed = loginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) return { error: firstValidationError(parsed.error) };
  const { db } = await getDatabase();
  const meta = await getRequestMeta();
  const secret = getAuthSecret();
  try {
    if (
      process.env.TRUST_PROXY_IP === "1" &&
      meta.ipAddress &&
      !(await allowAuthAttempt(db, "login_network", meta.ipAddress, secret, 60))
    ) {
      return { error: "invalid_credentials" };
    }
    const result = await authenticate(db, parsed.data, secret, meta);
    const store = await cookies();
    const previousToken = store.get(SESSION_COOKIE)?.value;
    if (previousToken) await revokeSession(db, previousToken, secret);
    store.set(SESSION_COOKIE, result.token, sessionCookieOptions());
    store.delete(SITE_COOKIE);
    store.delete(TENANT_COOKIE);
    if (result.user.locale === "fr" || result.user.locale === "en") {
      store.set(LOCALE_COOKIE, result.user.locale, {
        ...sessionCookieOptions(),
        maxAge: 31_536_000,
      });
    }
  } catch (error) {
    return { error: error instanceof ServiceError ? error.code : "unknown" };
  }
  redirect("/workspace");
}

export async function logoutAction(): Promise<void> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) {
    const identity = await getIdentityContext();
    const { db } = await getDatabase();
    await revokeSession(db, token, getAuthSecret());
    if (identity)
      await recordAudit(db, {
        tenantId: (await getRequestContext(true))?.actor.tenantId ?? null,
        actorUserId: identity.user.id,
        action: "auth.logout",
        entityType: "session",
        entityId: identity.sessionId,
      });
  }
  store.delete(SESSION_COOKIE);
  store.delete(TENANT_COOKIE);
  store.delete(SITE_COOKIE);
  redirect("/login?signedOut=1");
}

export async function setLocaleAction(formData: FormData): Promise<void> {
  const parsed = localeSchema.safeParse(formData.get("locale"));
  const next = safeRedirectPath(formData.get("next"));
  if (!parsed.success || (parsed.data !== "fr" && parsed.data !== "en")) redirect(next);
  const store = await cookies();
  store.set(LOCALE_COOKIE, parsed.data, { ...sessionCookieOptions(), maxAge: 31_536_000 });
  redirect(next);
}

export async function switchTenantAction(formData: FormData): Promise<void> {
  const identity = await getIdentityContext();
  if (!identity) redirect("/login");
  const tenantId = formData.get("tenantId");
  const membership = identity.memberships.find((item) => item.tenantId === tenantId);
  if (!membership) redirect("/workspace");
  const store = await cookies();
  store.set(TENANT_COOKIE, membership.tenantId, tenantCookieOptions());
  store.delete(SITE_COOKIE);
  await recordAudit(identity.db, {
    tenantId: membership.tenantId,
    actorUserId: identity.user.id,
    action: "tenant.switched",
    entityType: "tenant",
    entityId: membership.tenantId,
  });
  redirect("/workspace");
}

export async function switchSiteAction(formData: FormData): Promise<void> {
  const context = await getRequestContext(true);
  if (!context) redirect("/workspace");
  const siteId = formData.get("siteId") || null;
  const scope = context.memberships.find(
    (item) => item.tenantId === context.actor.tenantId && item.siteId === siteId,
  );
  if (!scope) redirect("/workspace");
  const store = await cookies();
  if (scope.siteId) store.set(SITE_COOKIE, scope.siteId, tenantCookieOptions());
  else store.delete(SITE_COOKIE);
  redirect("/workspace");
}
