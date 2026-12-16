import { randomUUID } from "node:crypto";
import {
  characteristicClasses,
  industrialArticleReferences,
  industrialCustomerClassifications,
  industrialCustomerRequirements,
  industrialFamilies,
  industrialLocations,
  industrialParties,
  industrialResources,
  products,
} from "@qualichain/db/schema";
import {
  industrialArticleDetailsSchema,
  industrialArticleReferenceSchema,
  industrialCustomerClassificationSchema,
  industrialCustomerRequirementSchema,
  industrialDirectoryEditSchema,
  industrialFamilySchema,
  industrialPartyArchiveSchema,
  industrialPartySchema,
} from "@qualichain/validation";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { assertOrganizationReferencePermission } from "./industrial-reference";
import {
  type Actor,
  type DbExecutor,
  isUniqueViolation,
  recordAudit,
  ServiceError,
} from "./services";

const nextClock = (
  column:
    | typeof products.updatedAt
    | typeof industrialParties.updatedAt
    | typeof industrialLocations.updatedAt
    | typeof industrialFamilies.updatedAt
    | typeof industrialResources.updatedAt,
) =>
  sql`greatest(clock_timestamp(), date_trunc('milliseconds', ${column}) + interval '1 millisecond')`;
const atVersion = (
  column:
    | typeof products.updatedAt
    | typeof industrialParties.updatedAt
    | typeof industrialLocations.updatedAt
    | typeof industrialFamilies.updatedAt
    | typeof industrialResources.updatedAt,
  version: string,
) => sql`date_trunc('milliseconds', ${column}) = ${version}::timestamptz`;

export async function listIndustrialParties(db: DbExecutor, actor: Actor) {
  assertOrganizationReferencePermission(actor, "reference:read");
  return db
    .select()
    .from(industrialParties)
    .where(eq(industrialParties.tenantId, actor.tenantId))
    .orderBy(asc(industrialParties.kind), asc(industrialParties.code));
}

export async function listIndustrialFamilies(db: DbExecutor, actor: Actor) {
  assertOrganizationReferencePermission(actor, "reference:read");
  return db
    .select()
    .from(industrialFamilies)
    .where(eq(industrialFamilies.tenantId, actor.tenantId))
    .orderBy(asc(industrialFamilies.code));
}

export async function getIndustrialParty(db: DbExecutor, actor: Actor, id: string) {
  assertOrganizationReferencePermission(actor, "reference:read");
  const [party] = await db
    .select()
    .from(industrialParties)
    .where(and(eq(industrialParties.tenantId, actor.tenantId), eq(industrialParties.id, id)));
  if (!party) return null;
  const requirements =
    party.kind === "customer"
      ? await db
          .select()
          .from(industrialCustomerRequirements)
          .where(
            and(
              eq(industrialCustomerRequirements.tenantId, actor.tenantId),
              eq(industrialCustomerRequirements.customerId, id),
            ),
          )
          .orderBy(
            asc(industrialCustomerRequirements.code),
            desc(industrialCustomerRequirements.version),
          )
      : [];
  return { party, requirements };
}

export async function getIndustrialArticleDetails(db: DbExecutor, actor: Actor, productId: string) {
  assertOrganizationReferencePermission(actor, "reference:read");
  const [article] = await db
    .select({
      familyId: products.familyId,
      sourcing: products.sourcing,
      unitCode: products.unitCode,
      familyName: industrialFamilies.name,
    })
    .from(products)
    .leftJoin(
      industrialFamilies,
      and(
        eq(industrialFamilies.tenantId, products.tenantId),
        eq(industrialFamilies.id, products.familyId),
      ),
    )
    .where(and(eq(products.tenantId, actor.tenantId), eq(products.id, productId)));
  if (!article) return null;
  const references = await db
    .select({
      id: industrialArticleReferences.id,
      reference: industrialArticleReferences.reference,
      partyId: industrialParties.id,
      name: industrialParties.name,
      code: industrialParties.code,
      kind: industrialParties.kind,
    })
    .from(industrialArticleReferences)
    .innerJoin(
      industrialParties,
      and(
        eq(industrialParties.tenantId, industrialArticleReferences.tenantId),
        eq(industrialParties.id, industrialArticleReferences.partyId),
      ),
    )
    .where(
      and(
        eq(industrialArticleReferences.tenantId, actor.tenantId),
        eq(industrialArticleReferences.productId, productId),
      ),
    );
  return { ...article, references };
}

async function auditMutation<T>(
  db: DbExecutor,
  actor: Actor,
  action: string,
  entityType: string,
  mutation: (
    tx: DbExecutor,
  ) => Promise<{ id: string; result: T; metadata?: Record<string, unknown> }>,
) {
  try {
    return await db.transaction(async (tx) => {
      const { id, result, metadata } = await mutation(tx);
      await recordAudit(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        action,
        entityType,
        entityId: id,
        metadata,
      });
      return result;
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw new ServiceError("industrial_catalogue_duplicate", 409);
    throw error;
  }
}

export async function saveIndustrialParty(db: DbExecutor, actor: Actor, raw: unknown) {
  assertOrganizationReferencePermission(actor, "reference:define");
  const { id, expectedUpdatedAt, kind, code, ...fields } = industrialPartySchema.parse(raw);
  const profile = {
    ...fields,
    sector: fields.sector || null,
    country: fields.country || null,
    address: fields.address || null,
    qualityContact: fields.qualityContact || null,
    qualityEmail: fields.qualityEmail || null,
    externalReference: fields.externalReference || null,
  };
  return auditMutation(
    db,
    actor,
    id ? "reference.party_updated" : "reference.party_created",
    "industrial_party",
    async (tx) => {
      const [party] =
        id && expectedUpdatedAt
          ? await tx
              .update(industrialParties)
              .set({ ...profile, updatedAt: nextClock(industrialParties.updatedAt) })
              .where(
                and(
                  eq(industrialParties.tenantId, actor.tenantId),
                  eq(industrialParties.id, id),
                  eq(industrialParties.status, "active"),
                  eq(industrialParties.kind, kind),
                  eq(industrialParties.code, code),
                  atVersion(industrialParties.updatedAt, expectedUpdatedAt),
                ),
              )
              .returning()
          : id
            ? []
            : await tx
                .insert(industrialParties)
                .values({ ...profile, id: randomUUID(), tenantId: actor.tenantId, kind, code })
                .returning();
      if (!party) throw new ServiceError("industrial_catalogue_conflict", 409);
      return { id: party.id, result: party, metadata: { kind, code } };
    },
  );
}

export async function archiveIndustrialParty(db: DbExecutor, actor: Actor, raw: unknown) {
  assertOrganizationReferencePermission(actor, "reference:archive");
  const { id, expectedUpdatedAt, reason } = industrialPartyArchiveSchema.parse(raw);
  return auditMutation(db, actor, "reference.party_archived", "industrial_party", async (tx) => {
    const [party] = await tx
      .update(industrialParties)
      .set({ status: "archived", updatedAt: nextClock(industrialParties.updatedAt) })
      .where(
        and(
          eq(industrialParties.tenantId, actor.tenantId),
          eq(industrialParties.id, id),
          eq(industrialParties.status, "active"),
          atVersion(industrialParties.updatedAt, expectedUpdatedAt),
        ),
      )
      .returning();
    if (!party) throw new ServiceError("industrial_catalogue_conflict", 409);
    return { id, result: party, metadata: { reason } };
  });
}

export async function createIndustrialFamily(db: DbExecutor, actor: Actor, raw: unknown) {
  assertOrganizationReferencePermission(actor, "reference:define");
  const values = industrialFamilySchema.parse(raw);
  const id = randomUUID();
  return auditMutation(db, actor, "reference.family_created", "industrial_family", async (tx) => {
    if (values.parentId) {
      const [parent] = await tx
        .select({ id: industrialFamilies.id })
        .from(industrialFamilies)
        .where(
          and(
            eq(industrialFamilies.tenantId, actor.tenantId),
            eq(industrialFamilies.id, values.parentId),
            eq(industrialFamilies.archived, false),
          ),
        )
        .for("share");
      if (!parent) throw new ServiceError("industrial_catalogue_reference", 404);
    }
    await tx.insert(industrialFamilies).values({ id, tenantId: actor.tenantId, ...values });
    return { id, result: id, metadata: values };
  });
}

export async function saveIndustrialArticleDetails(db: DbExecutor, actor: Actor, raw: unknown) {
  assertOrganizationReferencePermission(actor, "reference:define");
  const { productId, expectedUpdatedAt, familyId, sourcing, unitCode } =
    industrialArticleDetailsSchema.parse(raw);
  return auditMutation(db, actor, "reference.article_metadata_updated", "product", async (tx) => {
    if (familyId) {
      const [family] = await tx
        .select({ id: industrialFamilies.id })
        .from(industrialFamilies)
        .where(
          and(
            eq(industrialFamilies.tenantId, actor.tenantId),
            eq(industrialFamilies.id, familyId),
            eq(industrialFamilies.archived, false),
          ),
        )
        .for("share");
      if (!family) throw new ServiceError("industrial_catalogue_reference", 404);
    }
    const [product] = await tx
      .update(products)
      .set({
        familyId: familyId ?? null,
        sourcing: sourcing ?? null,
        unitCode: unitCode || null,
        updatedAt: nextClock(products.updatedAt),
      })
      .where(
        and(
          eq(products.tenantId, actor.tenantId),
          eq(products.id, productId),
          eq(products.status, "active"),
          atVersion(products.updatedAt, expectedUpdatedAt),
        ),
      )
      .returning({ id: products.id });
    if (!product) throw new ServiceError("industrial_catalogue_conflict", 409);
    return { id: productId, result: product, metadata: { familyId, sourcing, unitCode } };
  });
}

export async function linkIndustrialArticleReference(db: DbExecutor, actor: Actor, raw: unknown) {
  assertOrganizationReferencePermission(actor, "reference:define");
  const values = industrialArticleReferenceSchema.parse(raw);
  const id = randomUUID();
  return auditMutation(db, actor, "reference.article_party_linked", "product", async (tx) => {
    const [product] = await tx
      .select({ id: products.id })
      .from(products)
      .where(
        and(
          eq(products.tenantId, actor.tenantId),
          eq(products.id, values.productId),
          eq(products.status, "active"),
        ),
      )
      .for("share");
    const [party] = await tx
      .select({ id: industrialParties.id })
      .from(industrialParties)
      .where(
        and(
          eq(industrialParties.tenantId, actor.tenantId),
          eq(industrialParties.id, values.partyId),
          eq(industrialParties.status, "active"),
        ),
      )
      .for("share");
    if (!product || !party) throw new ServiceError("industrial_catalogue_reference", 404);
    await tx
      .insert(industrialArticleReferences)
      .values({ ...values, id, tenantId: actor.tenantId });
    return { id: values.productId, result: id, metadata: values };
  });
}

export async function versionIndustrialCustomerRequirement(
  db: DbExecutor,
  actor: Actor,
  raw: unknown,
) {
  assertOrganizationReferencePermission(actor, "reference:define");
  const { expectedVersion, ...values } = industrialCustomerRequirementSchema.parse(raw);
  const id = randomUUID();
  return auditMutation(
    db,
    actor,
    "reference.customer_requirement_versioned",
    "industrial_customer_requirement",
    async (tx) => {
      const [customer] = await tx
        .select({ id: industrialParties.id })
        .from(industrialParties)
        .where(
          and(
            eq(industrialParties.tenantId, actor.tenantId),
            eq(industrialParties.id, values.customerId),
            eq(industrialParties.kind, "customer"),
            eq(industrialParties.status, "active"),
          ),
        )
        .for("update");
      if (!customer) throw new ServiceError("industrial_catalogue_reference", 404);
      const [current] = await tx
        .select({ version: industrialCustomerRequirements.version })
        .from(industrialCustomerRequirements)
        .where(
          and(
            eq(industrialCustomerRequirements.tenantId, actor.tenantId),
            eq(industrialCustomerRequirements.customerId, customer.id),
            eq(industrialCustomerRequirements.code, values.code),
          ),
        )
        .orderBy(desc(industrialCustomerRequirements.version))
        .limit(1);
      if ((current?.version ?? 0) !== expectedVersion)
        throw new ServiceError("industrial_catalogue_conflict", 409);
      const version = expectedVersion + 1;
      await tx
        .insert(industrialCustomerRequirements)
        .values({ ...values, id, tenantId: actor.tenantId, version, createdBy: actor.userId });
      return {
        id,
        result: { id, version },
        metadata: { customerId: customer.id, code: values.code, version },
      };
    },
  );
}

export async function listIndustrialCustomerClassifications(
  db: DbExecutor,
  actor: Actor,
  customerId: string,
) {
  assertOrganizationReferencePermission(actor, "reference:read");
  return db
    .select({
      id: industrialCustomerClassifications.id,
      code: industrialCustomerClassifications.code,
      label: industrialCustomerClassifications.label,
      symbol: industrialCustomerClassifications.symbol,
      classCode: characteristicClasses.code,
      version: industrialCustomerClassifications.version,
      requirementId: industrialCustomerClassifications.requirementId,
    })
    .from(industrialCustomerClassifications)
    .innerJoin(
      characteristicClasses,
      and(
        eq(characteristicClasses.tenantId, industrialCustomerClassifications.tenantId),
        eq(characteristicClasses.id, industrialCustomerClassifications.classId),
      ),
    )
    .where(
      and(
        eq(industrialCustomerClassifications.tenantId, actor.tenantId),
        eq(industrialCustomerClassifications.customerId, customerId),
      ),
    )
    .orderBy(
      asc(industrialCustomerClassifications.code),
      desc(industrialCustomerClassifications.version),
    );
}

export async function versionIndustrialCustomerClassification(
  db: DbExecutor,
  actor: Actor,
  raw: unknown,
) {
  assertOrganizationReferencePermission(actor, "reference:define");
  const { expectedVersion, ...input } = industrialCustomerClassificationSchema.parse(raw);
  return auditMutation(
    db,
    actor,
    "reference.customer_classification_versioned",
    "industrial_customer_classification",
    async (tx) => {
      const [customer] = await tx
        .select({ id: industrialParties.id })
        .from(industrialParties)
        .where(
          and(
            eq(industrialParties.tenantId, actor.tenantId),
            eq(industrialParties.id, input.customerId),
            eq(industrialParties.kind, "customer"),
            eq(industrialParties.status, "active"),
          ),
        )
        .for("update");
      if (!customer) throw new ServiceError("industrial_catalogue_reference", 404);
      const [characteristicClass] = await tx
        .select({ id: characteristicClasses.id })
        .from(characteristicClasses)
        .where(
          and(
            eq(characteristicClasses.tenantId, actor.tenantId),
            eq(characteristicClasses.id, input.classId),
            eq(characteristicClasses.isActive, true),
          ),
        )
        .for("share");
      if (!characteristicClass) throw new ServiceError("industrial_catalogue_reference", 404);
      if (input.requirementId) {
        const [requirement] = await tx
          .select({ id: industrialCustomerRequirements.id })
          .from(industrialCustomerRequirements)
          .where(
            and(
              eq(industrialCustomerRequirements.tenantId, actor.tenantId),
              eq(industrialCustomerRequirements.customerId, customer.id),
              eq(industrialCustomerRequirements.id, input.requirementId),
            ),
          );
        if (!requirement) throw new ServiceError("industrial_catalogue_reference", 404);
      }
      const [current] = await tx
        .select({ version: industrialCustomerClassifications.version })
        .from(industrialCustomerClassifications)
        .where(
          and(
            eq(industrialCustomerClassifications.tenantId, actor.tenantId),
            eq(industrialCustomerClassifications.customerId, customer.id),
            eq(industrialCustomerClassifications.code, input.code),
          ),
        )
        .orderBy(desc(industrialCustomerClassifications.version))
        .limit(1);
      if ((current?.version ?? 0) !== expectedVersion)
        throw new ServiceError("industrial_catalogue_conflict", 409);
      const id = randomUUID(),
        version = expectedVersion + 1;
      await tx
        .insert(industrialCustomerClassifications)
        .values({ ...input, id, tenantId: actor.tenantId, version, createdBy: actor.userId });
      return {
        id,
        result: { id, version },
        metadata: {
          customerId: customer.id,
          code: input.code,
          version,
          classId: input.classId,
          requirementId: input.requirementId,
        },
      };
    },
  );
}

/** Keep stable codes and ancestry. Unlink live dependencies before retiring a directory entry. */
export async function editIndustrialDirectory(db: DbExecutor, actor: Actor, raw: unknown) {
  const { id, target, expectedUpdatedAt, action, name, reason } =
    industrialDirectoryEditSchema.parse(raw);
  const archive = action === "archive";
  assertOrganizationReferencePermission(actor, archive ? "reference:archive" : "reference:define");
  const table =
    target === "family"
      ? industrialFamilies
      : target === "location"
        ? industrialLocations
        : industrialResources;
  return auditMutation(
    db,
    actor,
    archive ? "reference.directory_archived" : "reference.directory_renamed",
    `industrial_${target}`,
    async (tx) => {
      const [entry] = await tx
        .select({ name: table.name })
        .from(table)
        .where(
          and(
            eq(table.id, id),
            eq(table.tenantId, actor.tenantId),
            atVersion(table.updatedAt, expectedUpdatedAt),
            "archived" in table
              ? eq(table.archived, false)
              : sql`${industrialResources.status} <> 'archived'`,
          ),
        )
        .for("update");
      if (!entry) throw new ServiceError("industrial_catalogue_conflict", 409);
      if (archive) {
        const occupied =
          target === "family"
            ? (
                await tx
                  .select({ used: sql<number>`1` })
                  .from(sql`(SELECT 1 FROM industrial_families WHERE tenant_id=${actor.tenantId} AND parent_id=${id} AND NOT archived
 UNION ALL SELECT 1 FROM products WHERE tenant_id=${actor.tenantId} AND family_id=${id} LIMIT 1) AS dependencies`)
              ).length
            : (
                await tx
                  .select({ used: sql<number>`1` })
                  .from(sql`(SELECT 1 FROM industrial_locations WHERE tenant_id=${actor.tenantId} AND parent_id=${id} AND NOT archived
 UNION ALL SELECT 1 FROM industrial_resources WHERE tenant_id=${actor.tenantId} AND location_id=${id}
 UNION ALL SELECT 1 FROM industrial_routing_operations WHERE tenant_id=${actor.tenantId} AND workstation_id=${id}
 UNION ALL SELECT 1 FROM control_plan_lines WHERE tenant_id=${actor.tenantId} AND workstation_id=${id} LIMIT 1) AS dependencies`)
              ).length;
        if (occupied) throw new ServiceError("industrial_directory_used", 409);
      }
      await tx
        .update(table)
        .set({
          ...(archive ? { archived: true } : { name }),
          updatedAt: nextClock(table.updatedAt),
        })
        .where(and(eq(table.tenantId, actor.tenantId), eq(table.id, id)));
      return {
        id,
        result: id,
        metadata: { reason, previousName: entry.name, name: archive ? entry.name : name },
      };
    },
  );
}
