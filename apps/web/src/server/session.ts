import "server-only";
import { getDatabase } from "@qualichain/db/client";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import {
  type Actor,
  type MembershipSummary,
  resolveSession,
  type SessionResolution,
} from "./services";

export const SESSION_COOKIE = "qc_session";
export const TENANT_COOKIE = "qc_tenant";
export const SITE_COOKIE = "qc_site";
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7;

export type IdentityContext = SessionResolution & {
  db: Awaited<ReturnType<typeof getDatabase>>["db"];
  token: string;
};

export type RequestContext = IdentityContext & {
  membership: MembershipSummary;
  actor: Actor;
};

export function getAuthSecret(): string {
  const secret = process.env.AUTH_SECRET;
  if (!secret || (process.env.NODE_ENV === "production" && secret.length < 32)) {
    throw new Error("Configure AUTH_SECRET with at least 32 random characters in production.");
  }
  return secret;
}

export const getIdentityContext = cache(async (): Promise<IdentityContext | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const { db } = await getDatabase();
  const resolution = await resolveSession(db, token, getAuthSecret());
  return resolution ? { ...resolution, db, token } : null;
});

export function selectMembership(
  memberships: MembershipSummary[],
  preferredTenant?: string,
  preferredSite?: string,
) {
  const tenantId = memberships.some((item) => item.tenantId === preferredTenant)
    ? preferredTenant
    : memberships[0]?.tenantId;
  const choices = memberships.filter((item) => item.tenantId === tenantId);
  return choices.find((item) => item.siteId === (preferredSite || null)) ?? choices[0];
}

export const getRequestContext = cache(
  async (allowOnboarding = false): Promise<RequestContext | null> => {
    const identity = await getIdentityContext();
    if (!identity || identity.user.platformAdmin) return null;
    const store = await cookies();
    const membership = selectMembership(
      identity.memberships,
      store.get(TENANT_COOKIE)?.value,
      store.get(SITE_COOKIE)?.value,
    );
    if (!membership || (!allowOnboarding && (membership.onboardingStep ?? 8) < 8)) return null;
    return {
      ...identity,
      membership,
      actor: {
        userId: identity.user.id,
        tenantId: membership.tenantId,
        role: membership.role,
        siteId: membership.siteId,
        industrialAccess: membership.industrialAccess,
        organizationPermissions: membership.organizationPermissions,
        sessionId: identity.sessionId,
      },
    };
  },
);

export async function requireRequestContext(allowOnboarding = false): Promise<RequestContext> {
  const context = await getRequestContext(allowOnboarding);
  if (!context) redirect("/workspace");
  return context;
}

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  };
}

export const tenantCookieOptions = sessionCookieOptions;
