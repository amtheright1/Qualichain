import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import type { Database } from "./client";
import { DEFAULT_PPAP_DEMO_PROFILE } from "./demo";
import { ppapClientProfiles, ppapElementRequirements } from "./schema";

type PpapDemoExecutor = Pick<Database, "select" | "insert">;

/**
 * Installs the generic 18-element demo checklist. It deliberately creates no
 * submission-level rules: levels 1–5 and the customer matrix must be configured
 * explicitly by the tenant because no validated PPAP reference is embedded.
 */
export async function ensurePpapDemoCatalog(
  db: PpapDemoExecutor,
  tenantId: string,
  createdByUserId: string,
): Promise<{ profileId: string; created: number }> {
  let created = 0;
  const [existingProfile] = await db
    .select({ id: ppapClientProfiles.id })
    .from(ppapClientProfiles)
    .where(
      and(
        eq(ppapClientProfiles.tenantId, tenantId),
        eq(ppapClientProfiles.code, DEFAULT_PPAP_DEMO_PROFILE.code),
        eq(ppapClientProfiles.version, DEFAULT_PPAP_DEMO_PROFILE.version),
      ),
    )
    .limit(1);

  const profileId = existingProfile?.id ?? randomUUID();
  if (!existingProfile) {
    await db.insert(ppapClientProfiles).values({
      id: profileId,
      tenantId,
      code: DEFAULT_PPAP_DEMO_PROFILE.code,
      name: DEFAULT_PPAP_DEMO_PROFILE.name,
      version: DEFAULT_PPAP_DEMO_PROFILE.version,
      demo: true,
      provenance: DEFAULT_PPAP_DEMO_PROFILE.provenance,
      createdByUserId,
    });
    created += 1;
  }

  const existingElements = await db
    .select({ code: ppapElementRequirements.code })
    .from(ppapElementRequirements)
    .where(eq(ppapElementRequirements.profileId, profileId));
  const existingCodes = new Set(existingElements.map((element) => element.code));

  for (const element of DEFAULT_PPAP_DEMO_PROFILE.elements) {
    if (existingCodes.has(element.code)) continue;
    await db.insert(ppapElementRequirements).values({
      id: randomUUID(),
      tenantId,
      profileId,
      code: element.code,
      label: element.label,
      sequence: element.sequence,
      sourceKind: element.sourceKind,
      sourceSelector: "sourceSelector" in element ? element.sourceSelector : null,
      demo: true,
    });
    created += 1;
  }

  return { profileId, created };
}
