import { hashSessionToken } from "@qualichain/auth";
import { authRateLimits } from "@qualichain/db/schema";
import { sql } from "drizzle-orm";
import type { DbExecutor } from "./services";

export async function allowAuthAttempt(
  db: DbExecutor,
  purpose: string,
  identifier: string,
  secret: string,
  limit: number,
): Promise<boolean> {
  const key = hashSessionToken(`${purpose}:${identifier}`, secret);
  const now = new Date();
  const resetsAt = new Date(now.getTime() + 15 * 60_000);
  const [row] = await db
    .insert(authRateLimits)
    .values({ key, attempts: 1, resetsAt })
    .onConflictDoUpdate({
      target: authRateLimits.key,
      set: {
        attempts: sql`case when ${authRateLimits.resetsAt} <= ${now.toISOString()}::timestamptz then 1 else least(${authRateLimits.attempts} + 1, ${limit + 1}) end`,
        resetsAt: sql`case when ${authRateLimits.resetsAt} <= ${now.toISOString()}::timestamptz then excluded.resets_at else ${authRateLimits.resetsAt} end`,
      },
    })
    .returning({ attempts: authRateLimits.attempts });
  return !!row && row.attempts <= limit;
}
