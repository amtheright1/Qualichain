import { characteristics, productRevisions, projects } from "@qualichain/db/schema";
import { and, asc, eq } from "drizzle-orm";
import { assertProjectRead } from "./apqp-services";
import type { Actor, DbExecutor } from "./services";

export type SpcCharacteristic = {
  id: string;
  code: string;
  name: string;
  unit: string | null;
  lowerLimit: number | null;
  upperLimit: number | null;
  projectId: string;
  projectCode: string;
  projectName: string;
  siteId: string | null;
};

const columns = {
  id: characteristics.id,
  code: characteristics.code,
  name: characteristics.name,
  unit: characteristics.unit,
  lowerLimit: characteristics.lowerLimit,
  upperLimit: characteristics.upperLimit,
  projectId: projects.id,
  projectCode: projects.code,
  projectName: projects.name,
  siteId: projects.siteId,
};

/**
 * Read-only helper for the SPC screens. Access is bounded by tenant, site and
 * project membership through the same assertion the SPC services use.
 */
export async function listAccessibleCharacteristics(
  db: DbExecutor,
  actor: Actor,
): Promise<SpcCharacteristic[]> {
  const rows = await db
    .select(columns)
    .from(characteristics)
    .innerJoin(productRevisions, eq(characteristics.productRevisionId, productRevisions.id))
    .innerJoin(projects, eq(productRevisions.projectId, projects.id))
    .where(
      and(
        eq(characteristics.tenantId, actor.tenantId),
        eq(productRevisions.tenantId, actor.tenantId),
        eq(projects.tenantId, actor.tenantId),
        ...(actor.siteId ? [eq(projects.siteId, actor.siteId)] : []),
      ),
    )
    .orderBy(asc(characteristics.code));
  const access = new Map<string, boolean>();
  await Promise.all(
    [...new Set(rows.map((row) => row.projectId))].map(async (projectId) => {
      try {
        await assertProjectRead(db, actor, projectId);
        access.set(projectId, true);
      } catch {
        access.set(projectId, false);
      }
    }),
  );
  return rows.filter((row) => access.get(row.projectId) === true);
}

export async function getAccessibleCharacteristic(
  db: DbExecutor,
  actor: Actor,
  characteristicId: string,
): Promise<SpcCharacteristic | null> {
  const [row] = await db
    .select(columns)
    .from(characteristics)
    .innerJoin(productRevisions, eq(characteristics.productRevisionId, productRevisions.id))
    .innerJoin(projects, eq(productRevisions.projectId, projects.id))
    .where(
      and(
        eq(characteristics.tenantId, actor.tenantId),
        eq(productRevisions.tenantId, actor.tenantId),
        eq(projects.tenantId, actor.tenantId),
        eq(characteristics.id, characteristicId),
        ...(actor.siteId ? [eq(projects.siteId, actor.siteId)] : []),
      ),
    )
    .limit(1);
  if (!row) return null;
  try {
    await assertProjectRead(db, actor, row.projectId);
  } catch {
    return null;
  }
  return row;
}
