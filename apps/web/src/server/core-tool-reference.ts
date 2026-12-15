import {
  industrialArticleReferences,
  industrialCustomerClassifications,
  industrialCustomerRequirements,
  industrialParties,
  industrialProcessSpecificationVersions,
} from "@qualichain/db/schema";
import { coreToolReferenceContextSchema } from "@qualichain/validation";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { assertProjectModulePermission } from "./apqp-services";
import {
  getIndustrialRevisionContext,
  listIndustrialRevisionsInScope,
} from "./industrial-reference";
import { type Actor, type DbExecutor, ServiceError } from "./services";

const modulePermissions = {
  apqp: "apqp:read",
  fmea: "fmea:read",
  control_plan: "control_plan:read",
  msa: "msa:read",
  spc: "quality:read",
  ppap: "ppap:read",
} as const;

export async function listCoreToolProjectReferences(
  db: DbExecutor,
  actor: Actor,
  projectId: string,
  module: keyof typeof modulePermissions,
) {
  const project = await assertProjectModulePermission(
    db,
    actor,
    projectId,
    modulePermissions[module],
    module === "fmea",
  );
  if (project.status !== "active" || !project.siteId) return [];
  try {
    return await listIndustrialRevisionsInScope(db, actor, { projectId, siteId: project.siteId });
  } catch (error) {
    if (error instanceof ServiceError && [403, 404].includes(error.status)) return [];
    throw error;
  }
}

/** Exact references for a Core Tool. Module approval and release checks remain with the consumer. */
export async function getCoreToolReference(db: DbExecutor, actor: Actor, raw: unknown) {
  const input = coreToolReferenceContextSchema.parse(raw);
  const project = await assertProjectModulePermission(
    db,
    actor,
    input.projectId,
    modulePermissions[input.module],
    input.module === "fmea",
  );
  const definition = await getIndustrialRevisionContext(db, actor, input.contextId);
  if (
    !project.siteId ||
    definition.context.siteId !== project.siteId ||
    definition.context.projectId !== project.id
  )
    throw new ServiceError("invalid_revision_context", 404);

  let customer: { id: string; name: string } | null = null;
  let requirements: {
    id: string;
    code: string;
    version: number;
    module: string;
    title: string;
    content: string;
    sourceReference: string | null;
  }[] = [];
  let classifications: {
    id: string;
    code: string;
    version: number;
    label: string;
    symbol: string | null;
    classId: string;
    requirementId: string | null;
  }[] = [];
  const availableCustomers = await db
    .selectDistinct({ id: industrialParties.id, name: industrialParties.name })
    .from(industrialParties)
    .innerJoin(
      industrialArticleReferences,
      and(
        eq(industrialArticleReferences.tenantId, industrialParties.tenantId),
        eq(industrialArticleReferences.partyId, industrialParties.id),
      ),
    )
    .where(
      and(
        eq(industrialParties.tenantId, actor.tenantId),
        eq(industrialParties.kind, "customer"),
        eq(industrialArticleReferences.productId, definition.context.productId),
      ),
    )
    .orderBy(asc(industrialParties.name));
  if (input.customerId) {
    const party = availableCustomers.find(({ id }) => id === input.customerId);
    if (!party) throw new ServiceError("industrial_catalogue_reference", 404);
    customer = party;
    const requirementVersions = await db
      .selectDistinctOn([industrialCustomerRequirements.code], {
        id: industrialCustomerRequirements.id,
        code: industrialCustomerRequirements.code,
        version: industrialCustomerRequirements.version,
        module: industrialCustomerRequirements.module,
        title: industrialCustomerRequirements.title,
        content: industrialCustomerRequirements.content,
        sourceReference: industrialCustomerRequirements.sourceReference,
      })
      .from(industrialCustomerRequirements)
      .where(
        and(
          eq(industrialCustomerRequirements.tenantId, actor.tenantId),
          eq(industrialCustomerRequirements.customerId, party.id),
        ),
      )
      .orderBy(
        asc(industrialCustomerRequirements.code),
        desc(industrialCustomerRequirements.version),
      );
    requirements = requirementVersions.filter((row) =>
      ["general", "special", input.module].includes(row.module),
    );
    classifications = await db
      .selectDistinctOn([industrialCustomerClassifications.code], {
        id: industrialCustomerClassifications.id,
        code: industrialCustomerClassifications.code,
        version: industrialCustomerClassifications.version,
        label: industrialCustomerClassifications.label,
        symbol: industrialCustomerClassifications.symbol,
        classId: industrialCustomerClassifications.classId,
        requirementId: industrialCustomerClassifications.requirementId,
      })
      .from(industrialCustomerClassifications)
      .where(
        and(
          eq(industrialCustomerClassifications.tenantId, actor.tenantId),
          eq(industrialCustomerClassifications.customerId, party.id),
        ),
      )
      .orderBy(
        asc(industrialCustomerClassifications.code),
        desc(industrialCustomerClassifications.version),
      );
  }
  const table = industrialProcessSpecificationVersions;
  const processWorkingVersions = await db
    .selectDistinctOn([table.identityId], {
      id: table.id,
      identityId: table.identityId,
      sourceSpecificationId: table.sourceSpecificationId,
      version: table.version,
      name: table.name,
      definition: table.definition,
      unitId: table.unitId,
      documentVersionId: table.documentVersionId,
      customerRequirementId: table.customerRequirementId,
    })
    .from(table)
    .where(
      and(
        eq(table.tenantId, actor.tenantId),
        inArray(
          table.sourceSpecificationId,
          definition.specifications.map((item) => item.id),
        ),
      ),
    )
    .orderBy(asc(table.identityId), desc(table.version));
  return {
    contractVersion: 1 as const,
    module: input.module,
    projectId: project.id,
    siteId: project.siteId,
    contextId: definition.context.id,
    articleId: definition.context.productId,
    revision: definition.revision,
    specifications: definition.specifications,
    availableCustomers,
    customer,
    requirements,
    classifications,
    processWorkingVersions,
  };
}
