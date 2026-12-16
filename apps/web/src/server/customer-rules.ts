import {
  industrialCustomerClassifications as classes,
  industrialArticleReferences as links,
  industrialParties as parties,
  productRevisions,
  industrialCustomerRequirements as req,
} from "@qualichain/db/schema";
import { and, asc, desc, eq, inArray, isNull, or } from "drizzle-orm";
import { type Actor, actorHasPermission, type DbExecutor, ServiceError } from "./services";

type Module = "spc" | "control_plan" | "ppap";
export async function customerRules(db: DbExecutor, actor: Actor, module: Module) {
  if (
    actor.siteId ||
    !actorHasPermission(actor, "reference:read") ||
    actor.industrialAccess === false
  )
    return [];
  const rows = await db
    .select({
      id: req.id,
      code: req.code,
      customer: parties.name,
      version: req.version,
      title: req.title,
    })
    .from(req)
    .innerJoin(
      parties,
      and(
        eq(parties.id, req.customerId),
        eq(parties.tenantId, actor.tenantId),
        eq(parties.kind, "customer"),
      ),
    )
    .where(
      and(eq(req.tenantId, actor.tenantId), inArray(req.module, [module, "general", "special"])),
    )
    .orderBy(asc(parties.name), asc(req.code), desc(req.version));
  return rows.map((r) => ({
    id: r.id,
    label: `${r.customer} · ${r.code} v${r.version} · ${r.title}`,
  }));
}
export async function pinRule(db: DbExecutor, actor: Actor, module: Module, id?: string) {
  if (!id) return { requirementId: null, classificationIds: [] };
  if (!(await customerRules(db, actor, module)).some((r) => r.id === id))
    throw new ServiceError("customer_rule_invalid", 400);
  const rows = await db
    .selectDistinctOn([classes.code], { id: classes.id })
    .from(classes)
    .innerJoin(
      req,
      and(eq(req.tenantId, actor.tenantId), eq(req.id, id), eq(req.customerId, classes.customerId)),
    )
    .where(
      and(
        eq(classes.tenantId, actor.tenantId),
        or(isNull(classes.requirementId), eq(classes.requirementId, id)),
      ),
    )
    .orderBy(asc(classes.code), desc(classes.version));
  return { requirementId: id, classificationIds: rows.map((row) => row.id) };
}
export async function checkRule(
  db: DbExecutor,
  actor: Actor,
  requirementId: string | null,
  revisionId: string | null,
) {
  if (!requirementId) return;
  if (!revisionId) throw new ServiceError("customer_rule_invalid", 409);
  const [row] = await db
    .select({ id: req.id })
    .from(req)
    .innerJoin(links, and(eq(links.tenantId, actor.tenantId), eq(links.partyId, req.customerId)))
    .innerJoin(
      productRevisions,
      and(
        eq(productRevisions.id, revisionId),
        eq(productRevisions.tenantId, actor.tenantId),
        eq(productRevisions.productId, links.productId),
      ),
    )
    .where(and(eq(req.tenantId, actor.tenantId), eq(req.id, requirementId)))
    .limit(1);
  if (!row) throw new ServiceError("customer_rule_invalid", 409);
}
