import { randomUUID } from "node:crypto";
import {
  characteristicIdentities,
  characteristics,
  industrialProcessSpecificationVersions,
} from "@qualichain/db/schema";
import {
  createCharacteristicSchema,
  versionProcessSpecificationSchema,
} from "@qualichain/validation";
import { and, desc, eq } from "drizzle-orm";
import { assertOrganizationReferencePermission } from "./industrial-reference";
import { resolveIndustrialSpecificationValues } from "./industrial-specification-values";
import { type Actor, type DbExecutor, recordAudit, ServiceError } from "./services";

function processOrigin(db: DbExecutor, tenantId: string, sourceId: string) {
  return db
    .select({ source: characteristics })
    .from(characteristics)
    .innerJoin(
      characteristicIdentities,
      and(
        eq(characteristicIdentities.tenantId, characteristics.tenantId),
        eq(characteristicIdentities.id, characteristics.identityId),
      ),
    )
    .where(
      and(
        eq(characteristics.tenantId, tenantId),
        eq(characteristics.id, sourceId),
        eq(characteristicIdentities.kind, "process"),
      ),
    );
}

export async function listIndustrialProcessSpecificationVersions(
  db: DbExecutor,
  actor: Actor,
  sourceId: string,
) {
  assertOrganizationReferencePermission(actor, "reference:read");
  const [origin] = await processOrigin(db, actor.tenantId, sourceId);
  if (!origin) return null;
  const { source } = origin;
  const versions = await db
    .select()
    .from(industrialProcessSpecificationVersions)
    .where(
      and(
        eq(industrialProcessSpecificationVersions.tenantId, actor.tenantId),
        eq(industrialProcessSpecificationVersions.identityId, source.identityId),
      ),
    )
    .orderBy(desc(industrialProcessSpecificationVersions.version));
  return { source, versions };
}

export async function versionIndustrialProcessSpecification(
  db: DbExecutor,
  actor: Actor,
  raw: Record<string, unknown>,
) {
  assertOrganizationReferencePermission(actor, "reference:define");
  const { sourceSpecificationId, expectedVersion, changeReason } =
    versionProcessSpecificationSchema.parse(raw);
  return db.transaction(async (tx) => {
    const [origin] = await processOrigin(tx, actor.tenantId, sourceSpecificationId).for("update", {
      of: characteristicIdentities,
    });
    if (!origin) throw new ServiceError("industrial_process_identity_required", 404);
    const { source } = origin;
    const [current] = await tx
      .select({ version: industrialProcessSpecificationVersions.version })
      .from(industrialProcessSpecificationVersions)
      .where(
        and(
          eq(industrialProcessSpecificationVersions.tenantId, actor.tenantId),
          eq(industrialProcessSpecificationVersions.identityId, source.identityId),
        ),
      )
      .orderBy(desc(industrialProcessSpecificationVersions.version))
      .limit(1);
    if ((current?.version ?? 0) !== expectedVersion)
      throw new ServiceError("industrial_catalogue_conflict", 409);
    const input = createCharacteristicSchema.parse({
      ...raw,
      productRevisionId: source.productRevisionId,
      classId: source.classId,
      code: source.code,
      kind: undefined,
      previousSpecificationId: undefined,
    });
    const resolved = await resolveIndustrialSpecificationValues(tx, actor, input);
    const [result] = await tx
      .insert(industrialProcessSpecificationVersions)
      .values({
        id: randomUUID(),
        tenantId: actor.tenantId,
        identityId: source.identityId,
        sourceSpecificationId,
        version: expectedVersion + 1,
        name: input.name,
        reason: changeReason,
        unitId: input.unitId,
        documentVersionId: input.documentVersionId,
        customerRequirementId: input.customerRequirementId,
        createdBy: actor.userId,
        definition: {
          description: input.description ?? null,
          specificationMode: resolved.mode ?? null,
          unit: resolved.unit,
          nominalValue: input.nominalValue ?? null,
          lowerLimit: resolved.lowerLimit ?? null,
          upperLimit: resolved.upperLimit ?? null,
          lowerDeviation: resolved.lowerDeviation ?? null,
          upperDeviation: resolved.upperDeviation ?? null,
          acceptanceCriterion: input.acceptanceCriterion ?? null,
          sourceReference: input.sourceReference ?? null,
        },
      })
      .returning();
    if (!result) throw new ServiceError("industrial_catalogue_conflict", 409);
    await recordAudit(tx, {
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      action: "reference.process_specification_versioned",
      entityType: "industrial_process_specification",
      entityId: result.id,
      metadata: {
        identityId: source.identityId,
        sourceSpecificationId,
        version: result.version,
        changeReason,
      },
    });
    return result;
  });
}
