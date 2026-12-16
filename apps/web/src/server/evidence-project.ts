import {
  characteristics,
  productRevisionContexts as contexts,
  type msaStudies,
  productRevisionApplicabilities as periods,
  productRevisions,
  products,
  projects,
  type spcCapabilityStudies,
} from "@qualichain/db/schema";
import { and, eq, getTableName, isNull, or, sql } from "drizzle-orm";
import { assertProjectModulePermission } from "./apqp-services";
import { listApprovedProjectReferenceRevisions } from "./industrial-reference";
import { type Actor, type DbExecutor, ServiceError } from "./services";

// Legacy studies have no recorded project. Resolve only their original revision, never a reuse.
export function evidenceProject(table: typeof msaStudies | typeof spcCapabilityStudies) {
  return sql<string>`coalesce(${table.projectId},(select rev.project_id from characteristics ch join product_revisions rev on rev.id=ch.product_revision_id and rev.tenant_id=ch.tenant_id where ch.id=${table.characteristicId} and ch.tenant_id=${sql.identifier(getTableName(table))}.tenant_id))`;
}
export async function scopedCharacteristic(
  db: DbExecutor,
  actor: Actor,
  id: string,
  permission:
    | "quality:read"
    | "quality:write"
    | "quality:measure"
    | "quality:capability"
    | "msa:read"
    | "msa:manage",
  target?: string,
) {
  const error = () =>
    new ServiceError(
      permission.startsWith("msa")
        ? "msa_characteristic_not_found"
        : "spc_characteristic_not_found",
      404,
    );
  const [row] = await db
    .select({
      id: characteristics.id,
      code: characteristics.code,
      name: characteristics.name,
      unit: characteristics.unit,
      lowerLimit: characteristics.lowerLimit,
      upperLimit: characteristics.upperLimit,
      revisionId: productRevisions.id,
      original: productRevisions.projectId,
    })
    .from(characteristics)
    .innerJoin(
      productRevisions,
      and(
        eq(productRevisions.id, characteristics.productRevisionId),
        eq(productRevisions.tenantId, actor.tenantId),
      ),
    )
    .where(and(eq(characteristics.id, id), eq(characteristics.tenantId, actor.tenantId)));
  const projectId = target ?? row?.original;
  if (!row || !projectId) throw error();
  const [site] = await db
    .select({ id: projects.siteId })
    .from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.tenantId, actor.tenantId)));
  if (!site || (actor.siteId && site.id !== actor.siteId)) throw error();
  const project = await assertProjectModulePermission(db, actor, projectId, permission);
  if (row.original !== projectId) {
    const approved = await listApprovedProjectReferenceRevisions(db, actor, {
      projectId,
      siteId: project.siteId,
    });
    if (!approved.some((r) => r.id === row.revisionId)) throw error();
  }
  return { ...row, projectId, siteId: project.siteId };
}

// A schedule applies to the entire product in the site/project. An unconfigured
// product keeps the existing draft workflow. No planning information is exposed.
export async function applicableRevision(
  db: DbExecutor,
  actor: Actor,
  project: { id: string; siteId: string | null },
  revisionId: string,
  on = new Date(),
) {
  const [revision] = await db
    .select({ productId: productRevisions.productId, status: products.status })
    .from(productRevisions)
    .innerJoin(
      products,
      and(eq(products.tenantId, actor.tenantId), eq(products.id, productRevisions.productId)),
    )
    .where(and(eq(productRevisions.tenantId, actor.tenantId), eq(productRevisions.id, revisionId)));
  if (revision?.status !== "active") return false;
  if (!project.siteId) return true;
  const entries = await db
    .select({
      revision: contexts.productRevisionId,
      starts: periods.startsOn,
      ends: periods.endsOn,
      closed: periods.closedOn,
    })
    .from(contexts)
    .innerJoin(
      periods,
      and(eq(periods.tenantId, actor.tenantId), eq(periods.contextId, contexts.id)),
    )
    .where(
      and(
        eq(contexts.tenantId, actor.tenantId),
        eq(contexts.siteId, project.siteId),
        eq(contexts.productId, revision.productId),
        or(isNull(contexts.projectId), eq(contexts.projectId, project.id)),
      ),
    );
  const date = on.toISOString().slice(0, 10);
  return (
    entries.length === 0 ||
    entries.some((e) => {
      const end = e.closed ?? e.ends;
      return e.revision === revisionId && e.starts <= date && (!end || date < end);
    })
  );
}
