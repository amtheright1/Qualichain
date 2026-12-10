import { createHmac, randomBytes } from "node:crypto";

export const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7;

export function generateSessionToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashSessionToken(token: string, secret: string): string {
  return createHmac("sha256", secret).update(token).digest("hex");
}
