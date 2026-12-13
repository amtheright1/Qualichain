import { getDatabase } from "@qualichain/db/client";
import { handleMobileSyncHttp } from "@/server/mobile-sync-http";
import { resolveSession } from "@/server/services";
import { getAuthSecret } from "@/server/session";

export async function POST(request: Request) {
  return handleMobileSyncHttp(request, async (token, tenantId) => {
    const { db } = await getDatabase();
    const session = await resolveSession(db, token, getAuthSecret());
    const membership = session?.memberships.find((entry) => entry.tenantId === tenantId);
    if (
      !session ||
      session.user.platformAdmin ||
      !membership ||
      membership.industrialAccess === false ||
      (membership.onboardingStep ?? 8) < 8
    )
      return null;
    return {
      db,
      actor: {
        userId: session.user.id,
        tenantId: membership.tenantId,
        siteId: membership.siteId,
        role: membership.role,
        sessionId: session.sessionId,
      },
    };
  });
}
