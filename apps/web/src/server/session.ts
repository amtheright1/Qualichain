import "server-only";
import { getDatabase } from "@qualichain/db/client";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  type Actor,
  type AuthenticatedUser,
  type MembershipSummary,
  resolveSession,
} from "./services";

export const SESSION_COOKIE = "qc_session";
export const TENANT_COOKIE = "qc_tenant";
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7;

export type RequestContext = {
  db: Awaited<ReturnType<typeof getDatabase>>["db"];
  token: string;
  sessionId: string;
  expiresAt: Date;
  user: AuthenticatedUser;
  memberships: MembershipSummary[];
  membership: MembershipSummary;
  actor: Actor;
};

export function getAuthSecret(): string {
  const secret = process.env.AUTH_SECRET;
  if (!secret) {
    throw new Error("AUTH_SECRET is not configured. Copy .env.example to .env.");
  }
  return secret;
}

export async function getRequestContext(): Promise<RequestContext | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) {
    return null;
  }

  const { db } = await getDatabase();
  const resolution = await resolveSession(db, token, getAuthSecret());
  if (!resolution) {
    return null;
  }

  const preferredTenant = store.get(TENANT_COOKIE)?.value;
  const membership =
    resolution.memberships.find((item) => item.tenantId === preferredTenant) ??
    resolution.memberships[0];
  if (!membership) {
    return null;
  }

  return {
    db,
    token,
    sessionId: resolution.sessionId,
    expiresAt: resolution.expiresAt,
    user: resolution.user,
    memberships: resolution.memberships,
    membership,
    actor: {
      userId: resolution.user.id,
      tenantId: membership.tenantId,
      role: membership.role,
      siteId: membership.siteId,
      sessionId: resolution.sessionId,
    },
  };
}

export async function requireRequestContext(): Promise<RequestContext> {
  const context = await getRequestContext();
  if (!context) {
    redirect("/login");
  }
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

export function tenantCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  };
}
