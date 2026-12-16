import { randomUUID } from "node:crypto";
import {
  characteristicIdentities,
  industrialCharacteristicInfluences,
  industrialCustomerRequirements,
  industrialDocuments,
  industrialDocumentVersions,
  industrialParties,
  industrialUnits,
} from "@qualichain/db/schema";
import {
  industrialInfluenceSchema,
  industrialUnitConversionSchema,
  industrialUnitSchema,
} from "@qualichain/validation";
import { and, asc, desc, eq, inArray, or, sql } from "drizzle-orm";
import { assertOrganizationReferencePermission } from "./industrial-reference";
import {
  type Actor,
  type DbExecutor,
  isUniqueViolation,
  recordAudit,
  ServiceError,
} from "./services";

export async function listIndustrialUnits(db: DbExecutor, actor: Actor) {
  assertOrganizationReferencePermission(actor, "reference:read");
  return db
    .select()
    .from(industrialUnits)
    .where(eq(industrialUnits.tenantId, actor.tenantId))
    .orderBy(asc(industrialUnits.dimension), asc(industrialUnits.code));
}

export async function createIndustrialUnit(db: DbExecutor, actor: Actor, raw: unknown) {
  assertOrganizationReferencePermission(actor, "reference:define");
  const input = industrialUnitSchema.parse(raw);
  const id = randomUUID();
  try {
    return await db.transaction(async (tx) => {
      await tx.insert(industrialUnits).values({ id, tenantId: actor.tenantId, ...input });
      await recordAudit(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        action: "reference.unit_created",
        entityType: "industrial_unit",
        entityId: id,
        metadata: input,
      });
      return id;
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw new ServiceError("industrial_catalogue_duplicate", 409);
    throw error;
  }
}

export async function convertIndustrialUnit(db: DbExecutor, actor: Actor, raw: unknown) {
  assertOrganizationReferencePermission(actor, "reference:read");
  const { fromId, toId, value } = industrialUnitConversionSchema.parse(raw);
  const units = await db
    .select()
    .from(industrialUnits)
    .where(
      and(
        eq(industrialUnits.tenantId, actor.tenantId),
        inArray(industrialUnits.id, [fromId, toId]),
      ),
    );
  const from = units.find((row) => row.id === fromId),
    to = units.find((row) => row.id === toId);
  if (!from || !to || from.dimension !== to.dimension)
    throw new ServiceError("industrial_unit_incompatible", 409);
  const [computed] = await db
    .select({
      value: sql<string>`round(${value}::numeric * ${from.scaleToBase}::numeric / ${to.scaleToBase}::numeric, 9)::text`,
    })
    .from(industrialUnits)
    .where(and(eq(industrialUnits.tenantId, actor.tenantId), eq(industrialUnits.id, from.id)));
  if (!computed) throw new ServiceError("industrial_catalogue_reference", 404);
  return {
    value: computed.value.replace(/\.0+$/, "").replace(/(\.\d*?)0+$/, "$1"),
    symbol: to.symbol,
  };
}

export async function specificationSourceOptions(db: DbExecutor, actor: Actor) {
  assertOrganizationReferencePermission(actor, "reference:read");
  return Promise.all([
    db
      .select({
        id: industrialDocumentVersions.id,
        code: industrialDocuments.code,
        version: industrialDocumentVersions.version,
        title: industrialDocuments.title,
      })
      .from(industrialDocumentVersions)
      .innerJoin(
        industrialDocuments,
        and(
          eq(industrialDocuments.tenantId, industrialDocumentVersions.tenantId),
          eq(industrialDocuments.id, industrialDocumentVersions.documentId),
        ),
      )
      .where(
        and(
          eq(industrialDocumentVersions.tenantId, actor.tenantId),
          eq(industrialDocumentVersions.status, "approved"),
        ),
      )
      .orderBy(asc(industrialDocuments.code)),
    db
      .select({
        id: industrialCustomerRequirements.id,
        customer: industrialParties.code,
        code: industrialCustomerRequirements.code,
        version: industrialCustomerRequirements.version,
        title: industrialCustomerRequirements.title,
      })
      .from(industrialCustomerRequirements)
      .innerJoin(
        industrialParties,
        and(
          eq(industrialParties.tenantId, industrialCustomerRequirements.tenantId),
          eq(industrialParties.id, industrialCustomerRequirements.customerId),
        ),
      )
      .where(eq(industrialCustomerRequirements.tenantId, actor.tenantId))
      .orderBy(
        asc(industrialParties.code),
        asc(industrialCustomerRequirements.code),
        desc(industrialCustomerRequirements.version),
      ),
  ]);
}

export async function listIndustrialInfluences(db: DbExecutor, actor: Actor, identityId: string) {
  assertOrganizationReferencePermission(actor, "reference:read");
  const relationships = await db
    .select()
    .from(industrialCharacteristicInfluences)
    .where(
      and(
        eq(industrialCharacteristicInfluences.tenantId, actor.tenantId),
        or(
          eq(industrialCharacteristicInfluences.processIdentityId, identityId),
          eq(industrialCharacteristicInfluences.productIdentityId, identityId),
        ),
      ),
    );
  if (!relationships.length) return [];
  const ids = [
    ...new Set(relationships.flatMap((item) => [item.processIdentityId, item.productIdentityId])),
  ];
  const identities = await db
    .select({ id: characteristicIdentities.id, code: characteristicIdentities.code })
    .from(characteristicIdentities)
    .where(
      and(
        eq(characteristicIdentities.tenantId, actor.tenantId),
        inArray(characteristicIdentities.id, ids),
      ),
    );
  const codes = new Map(identities.map((item) => [item.id, item.code]));
  return relationships.map((item) => ({
    ...item,
    processCode: codes.get(item.processIdentityId),
    productCode: codes.get(item.productIdentityId),
  }));
}

export async function addIndustrialInfluence(db: DbExecutor, actor: Actor, raw: unknown) {
  assertOrganizationReferencePermission(actor, "reference:define");
  const input = industrialInfluenceSchema.parse(raw);
  const id = randomUUID();
  try {
    return await db.transaction(async (tx) => {
      await tx
        .insert(industrialCharacteristicInfluences)
        .values({ id, tenantId: actor.tenantId, createdBy: actor.userId, ...input });
      await recordAudit(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        action: "reference.characteristic_influence_added",
        entityType: "characteristic_identity",
        entityId: input.processIdentityId,
        metadata: input,
      });
      return id;
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw new ServiceError("industrial_catalogue_duplicate", 409);
    const cause = error instanceof Error && error.cause instanceof Error ? error.cause : error;
    if (cause instanceof Error && cause.message === "industrial_influence_scope")
      throw new ServiceError("industrial_catalogue_reference", 404);
    throw error;
  }
}
