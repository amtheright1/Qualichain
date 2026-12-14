import {
  industrialCustomerRequirements,
  industrialDocumentVersions,
  industrialUnits,
} from "@qualichain/db/schema";
import type { CreateCharacteristicInput } from "@qualichain/validation";
import { and, eq } from "drizzle-orm";
import { type Actor, type DbExecutor, ServiceError } from "./services";

export async function resolveIndustrialSpecificationValues(
  db: DbExecutor,
  actor: Actor,
  input: CreateCharacteristicInput,
) {
  let unit = input.unit?.trim() || null;
  if (input.unitId) {
    const [item] = await db
      .select({ symbol: industrialUnits.symbol })
      .from(industrialUnits)
      .where(
        and(eq(industrialUnits.tenantId, actor.tenantId), eq(industrialUnits.id, input.unitId)),
      );
    if (!item) throw new ServiceError("industrial_catalogue_reference", 404);
    unit = item.symbol;
  }
  if (input.documentVersionId) {
    const [item] = await db
      .select({ id: industrialDocumentVersions.id })
      .from(industrialDocumentVersions)
      .where(
        and(
          eq(industrialDocumentVersions.tenantId, actor.tenantId),
          eq(industrialDocumentVersions.id, input.documentVersionId),
          eq(industrialDocumentVersions.status, "approved"),
        ),
      );
    if (!item) throw new ServiceError("industrial_specification_document_invalid", 409);
  }
  if (input.customerRequirementId) {
    const [item] = await db
      .select({ id: industrialCustomerRequirements.id })
      .from(industrialCustomerRequirements)
      .where(
        and(
          eq(industrialCustomerRequirements.tenantId, actor.tenantId),
          eq(industrialCustomerRequirements.id, input.customerRequirementId),
        ),
      );
    if (!item) throw new ServiceError("industrial_catalogue_reference", 404);
  }
  const mode = input.specificationMode;
  const lowerDeviation =
    mode === "symmetric"
      ? input.upperDeviation
      : mode === "asymmetric"
        ? input.lowerDeviation
        : undefined;
  const upperDeviation =
    mode === "symmetric" || mode === "asymmetric" ? input.upperDeviation : undefined;
  const lowerLimit =
    mode === "exact"
      ? input.nominalValue
      : lowerDeviation === undefined
        ? input.lowerLimit
        : Number(input.nominalValue) - lowerDeviation;
  const upperLimit =
    mode === "exact"
      ? input.nominalValue
      : upperDeviation === undefined
        ? input.upperLimit
        : Number(input.nominalValue) + upperDeviation;
  return { unit, mode, lowerDeviation, upperDeviation, lowerLimit, upperLimit };
}
