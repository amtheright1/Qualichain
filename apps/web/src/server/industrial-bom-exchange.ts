import {
  industrialBomLines,
  industrialBomVersions,
  industrialUnits,
  productRevisions,
  products,
} from "@qualichain/db/schema";
import { industrialBomLineSchema } from "@qualichain/validation";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { saveIndustrialBomLine } from "./industrial-bom";
import type { Actor, DbExecutor } from "./services";

const code = (value: string | undefined) => (value ?? "").toUpperCase();
const key = (...values: (number | string | undefined)[]) => JSON.stringify(values);
const version = (value: string | undefined) => Number(value);

export async function prepareBomExchangeRows(
  db: DbExecutor,
  actor: Actor,
  rows: Record<string, string | undefined>[],
) {
  const codes = [
    ...new Set(rows.flatMap((row) => [code(row.parentCode), code(row.componentCode)])),
  ];
  const [items, revisions, bomVersions, units] = await Promise.all([
    db
      .select({ id: products.id, code: products.code })
      .from(products)
      .where(
        and(
          eq(products.tenantId, actor.tenantId),
          eq(products.status, "active"),
          inArray(products.code, codes),
        ),
      ),
    db
      .select({
        id: productRevisions.id,
        productId: products.id,
        code: products.code,
        label: productRevisions.revision,
      })
      .from(productRevisions)
      .innerJoin(
        products,
        and(
          eq(products.tenantId, productRevisions.tenantId),
          eq(products.id, productRevisions.productId),
        ),
      )
      .where(
        and(
          eq(productRevisions.tenantId, actor.tenantId),
          eq(products.status, "active"),
          inArray(products.code, codes),
        ),
      ),
    db
      .select({ bom: industrialBomVersions, code: products.code, label: productRevisions.revision })
      .from(industrialBomVersions)
      .innerJoin(
        products,
        and(
          eq(products.tenantId, industrialBomVersions.tenantId),
          eq(products.id, industrialBomVersions.productId),
        ),
      )
      .innerJoin(
        productRevisions,
        and(
          eq(productRevisions.tenantId, industrialBomVersions.tenantId),
          eq(productRevisions.id, industrialBomVersions.productRevisionId),
        ),
      )
      .where(
        and(
          eq(industrialBomVersions.tenantId, actor.tenantId),
          eq(products.status, "active"),
          inArray(products.code, codes),
        ),
      ),
    db
      .select({ code: industrialUnits.code })
      .from(industrialUnits)
      .where(
        and(
          eq(industrialUnits.tenantId, actor.tenantId),
          inArray(industrialUnits.code, [...new Set(rows.map((row) => code(row.unitCode)))]),
        ),
      ),
  ]);
  const itemIds = new Map(items.map((item) => [item.code, item.id]));
  const revisionIds = new Map(
    revisions.map((revision) => [key(revision.code, revision.label), revision.id]),
  );
  const versions = new Map(
    bomVersions.map((row) => [key(row.code, row.label, row.bom.version), row.bom]),
  );
  const unitCodes = new Set(units.map((unit) => unit.code));
  const targetIds = rows.flatMap((row) => {
    const parent = versions.get(
      key(code(row.parentCode), row.parentRevision, version(row.bomVersion)),
    );
    return parent?.status === "draft" ? [parent.id] : [];
  });
  const positions = await db
    .select({ bomId: industrialBomLines.bomVersionId, position: industrialBomLines.position })
    .from(industrialBomLines)
    .where(
      and(
        eq(industrialBomLines.tenantId, actor.tenantId),
        inArray(industrialBomLines.bomVersionId, [...new Set(targetIds)]),
      ),
    );
  const occupied = new Set(positions.map((row) => key(row.bomId, row.position)));

  const seen = new Map<string, number>();
  for (const row of rows) {
    const positionKey = key(
      code(row.parentCode),
      row.parentRevision,
      version(row.bomVersion),
      version(row.position),
    );
    seen.set(positionKey, (seen.get(positionKey) ?? 0) + 1);
  }
  return Promise.all(
    rows.map(async (row) => {
      const parentCode = code(row.parentCode),
        componentCode = code(row.componentCode);
      const parent = versions.get(key(parentCode, row.parentRevision, version(row.bomVersion)));
      const child = versions.get(
        key(componentCode, row.componentRevision, version(row.childBomVersion)),
      );
      const componentId = itemIds.get(componentCode);
      const componentRevisionId = revisionIds.get(key(componentCode, row.componentRevision));
      const unit = code(row.unitCode);
      const errors: string[] = [];

      if (parent?.status !== "draft") errors.push("bomDraft");
      if (!componentId) errors.push("componentCode");
      if ((row.componentRevision || row.childBomVersion) && !componentRevisionId)
        errors.push("componentRevision");
      if (row.childBomVersion && child?.status !== "sealed") errors.push("childBomVersion");
      if (!unitCodes.has(unit)) errors.push("unitCode");
      if (
        (seen.get(
          key(parentCode, row.parentRevision, version(row.bomVersion), version(row.position)),
        ) ?? 0) > 1
      )
        errors.push("duplicate");
      if (parent && occupied.has(key(parent.id, version(row.position)))) errors.push("bomPosition");

      const parsed = industrialBomLineSchema.safeParse({
        bomId: parent?.id,
        expectedVersion: parent?.lockVersion,
        componentId,
        componentRevisionId,
        childBomVersionId: child?.id,
        position: row.position,
        quantity: row.quantity,
        unit,
      });
      if (parsed.error) {
        for (const issue of parsed.error.issues) {
          const field = issue.path[0];
          if (field === "position" || field === "quantity") errors.push(field);
        }
      }

      if (parent && componentId === parent.productId) errors.push("bomCycle");
      if (!errors.length && parent && child) {
        const [query] = await db
          .select({
            cycle: sql<boolean>`EXISTS (
        WITH RECURSIVE parts AS (
          SELECT component_id, child_bom_version_id FROM industrial_bom_lines
          WHERE tenant_id = ${actor.tenantId} AND bom_version_id = ${child.id}
          UNION
          SELECT line.component_id, line.child_bom_version_id FROM industrial_bom_lines line
          JOIN parts ON line.bom_version_id = parts.child_bom_version_id
          WHERE line.tenant_id = ${actor.tenantId}
        )
        SELECT 1 FROM parts WHERE component_id = ${parent.productId}
      )`,
          })
          .from(industrialBomVersions)
          .where(
            and(
              eq(industrialBomVersions.tenantId, actor.tenantId),
              eq(industrialBomVersions.id, child.id),
            ),
          );
        if (query?.cycle) errors.push("bomCycle");
      }
      return {
        code: parentCode,
        name: [row.parentRevision, row.bomVersion, row.position, componentCode]
          .filter(Boolean)
          .join(" · "),
        errors,
        data: errors.length ? undefined : parsed.data,
      };
    }),
  );
}

export async function confirmBomExchangeRows(
  db: DbExecutor,
  actor: Actor,
  rows: { data?: Record<string, unknown> }[],
) {
  const offsets = new Map<string, number>();
  for (const row of rows) {
    const data = industrialBomLineSchema.parse(row.data);
    const offset = offsets.get(data.bomId) ?? 0;
    await saveIndustrialBomLine(db, actor, {
      ...data,
      expectedVersion: data.expectedVersion + offset,
    });
    offsets.set(data.bomId, offset + 1);
  }
}

export async function exportBomExchangeRows(db: DbExecutor, actor: Actor) {
  const parent = alias(products, "parent_product");
  const component = alias(products, "component_product");
  const revision = alias(productRevisions, "parent_revision");
  const componentRevision = alias(productRevisions, "component_revision");
  const child = alias(industrialBomVersions, "child_bom");
  const lines = await db
    .select({
      parentCode: parent.code,
      parentRevision: revision.revision,
      version: industrialBomVersions.version,
      position: industrialBomLines.position,
      componentCode: component.code,
      quantity: industrialBomLines.quantity,
      unit: industrialBomLines.unit,
      componentRevision: componentRevision.revision,
      childVersion: child.version,
    })
    .from(industrialBomLines)
    .innerJoin(
      industrialBomVersions,
      and(
        eq(industrialBomVersions.id, industrialBomLines.bomVersionId),
        eq(industrialBomVersions.tenantId, industrialBomLines.tenantId),
      ),
    )
    .innerJoin(
      parent,
      and(
        eq(parent.tenantId, industrialBomLines.tenantId),
        eq(parent.id, industrialBomVersions.productId),
      ),
    )
    .innerJoin(
      revision,
      and(
        eq(revision.tenantId, industrialBomLines.tenantId),
        eq(revision.id, industrialBomVersions.productRevisionId),
      ),
    )
    .innerJoin(
      component,
      and(
        eq(component.tenantId, industrialBomLines.tenantId),
        eq(component.id, industrialBomLines.componentId),
      ),
    )
    .leftJoin(
      componentRevision,
      and(
        eq(componentRevision.tenantId, industrialBomLines.tenantId),
        eq(componentRevision.id, industrialBomLines.componentRevisionId),
      ),
    )
    .leftJoin(
      child,
      and(
        eq(child.tenantId, industrialBomLines.tenantId),
        eq(child.id, industrialBomLines.childBomVersionId),
      ),
    )
    .where(eq(industrialBomLines.tenantId, actor.tenantId))
    .orderBy(
      asc(parent.code),
      asc(revision.revision),
      asc(industrialBomVersions.version),
      asc(industrialBomLines.position),
    )
    .limit(10001);
  return lines.map((row) => [
    row.parentCode,
    row.parentRevision,
    String(row.version),
    String(row.position),
    row.componentCode,
    row.quantity,
    row.unit,
    row.componentRevision ?? "",
    row.childVersion?.toString() ?? "",
  ]);
}
