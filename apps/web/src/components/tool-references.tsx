import {
  characteristics,
  industrialCustomerClassifications as classes,
  productRevisions,
  industrialCustomerRequirements as req,
} from "@qualichain/db/schema";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { getLocale } from "@/lib/i18n";
import { getCoreToolReference, listCoreToolProjectReferences } from "@/server/core-tool-reference";
import { requireRequestContext } from "@/server/session";
export async function ToolReferences({
  module,
  binding,
  revisionId,
  projectId,
  characteristicId,
}: {
  binding?: { requirementId: string | null; classificationIds: string[] };
  module: "fmea" | "control_plan" | "msa" | "spc" | "ppap";
  revisionId?: string | null;
  projectId?: string | null;
  characteristicId?: string | null;
}) {
  const { db, actor } = await requireRequestContext();
  let revision = revisionId,
    project = projectId;
  if (characteristicId) {
    const [source] = await db
      .select({ revision: productRevisions.id, project: productRevisions.projectId })
      .from(characteristics)
      .innerJoin(
        productRevisions,
        and(
          eq(productRevisions.tenantId, actor.tenantId),
          eq(productRevisions.id, characteristics.productRevisionId),
        ),
      )
      .where(
        and(eq(characteristics.tenantId, actor.tenantId), eq(characteristics.id, characteristicId)),
      );
    revision = source?.revision;
    project = project ?? source?.project;
  }
  if (!revision || !project) return null;
  const context = (await listCoreToolProjectReferences(db, actor, project, module)).find(
    (r) => r.revisionId === revision,
  );
  if (!context) return null;
  const input = { module, projectId: project, contextId: context.contextId };
  const detail = await getCoreToolReference(db, actor, input);
  const specs = detail.specifications.filter((s) => !characteristicId || s.id === characteristicId);
  const parties = new Map(detail.availableCustomers.map((p) => [p.id, p.name]));
  const [rule] = binding?.requirementId
    ? await db
        .select({
          code: req.code,
          version: req.version,
          title: req.title,
          customerId: req.customerId,
        })
        .from(req)
        .where(
          and(
            eq(req.tenantId, actor.tenantId),
            eq(req.id, binding.requirementId),
            inArray(req.customerId, [...parties.keys()]),
          ),
        )
    : [];
  const scoped = and(
    eq(classes.tenantId, actor.tenantId),
    inArray(classes.customerId, [...parties.keys()]),
  );
  const customers = binding?.requirementId
    ? await db
        .select()
        .from(classes)
        .where(and(scoped, inArray(classes.id, binding.classificationIds)))
    : await db
        .selectDistinctOn([classes.customerId, classes.code])
        .from(classes)
        .where(scoped)
        .orderBy(asc(classes.customerId), asc(classes.code), desc(classes.version));
  const fr = (await getLocale()) === "fr";
  if (!specs.length && !rule) return null;
  return (
    <details className="card">
      <summary>
        {fr
          ? "Caractéristiques et classifications client"
          : "Characteristics and customer classifications"}{" "}
        · {context.code} · {context.revision}
      </summary>
      {rule ? (
        <p>
          {parties.get(rule.customerId)} · {rule.code} v{rule.version} · {rule.title}
        </p>
      ) : (
        <p>{fr ? "Catalogue actuel, hors décision" : "Current catalogue, outside decision"}</p>
      )}
      {specs.map((s) => (
        <p key={s.id}>
          <strong>
            {s.code} v{s.version} · {s.name}
          </strong>{" "}
          · {s.classCode} · {s.customerSymbol ?? "—"}{" "}
          {s.requirementCode && (
            <span>
              {" "}
              · {s.requirementCode} v{s.requirementVersion} · {s.requirementTitle}
            </span>
          )}
          {customers
            .filter(
              (c) =>
                c.classId === s.classId &&
                (!c.requirementId ||
                  c.requirementId === s.requirementId ||
                  c.requirementId === binding?.requirementId),
            )
            .map((c) => (
              <span key={c.id}>
                {" "}
                · {parties.get(c.customerId)} · {c.code} v{c.version} · {c.label} {c.symbol}
              </span>
            ))}
        </p>
      ))}
    </details>
  );
}
