import { randomUUID } from "node:crypto";
import {
  characteristicClasses,
  characteristicIdentities,
  characteristicProcessLinks,
  characteristics,
  customerSymbols,
  industrialCustomerRequirements,
  processes,
  processSteps,
  productRevisionApplicabilities,
  productRevisionContexts,
  productRevisions,
  products,
  projects,
  sites,
  users,
} from "@qualichain/db/schema";
import type { Permission } from "@qualichain/domain";
import {
  type ArchiveArticleInput,
  type AttachRevisionInput,
  archiveArticleSchema,
  attachRevisionSchema,
  type CloseApplicabilityInput,
  type CreateProductInput,
  closeApplicabilitySchema,
  createProductSchema,
  type ResolveApplicabilityInput,
  type RevisionScopeInput,
  resolveApplicabilitySchema,
  revisionScopeSchema,
  type ScheduleApplicabilityInput,
  scheduleApplicabilitySchema,
} from "@qualichain/validation";
import { and, asc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { scopedProjectIds } from "./project-role-access";
import {
  type Actor,
  actorHasPermission,
  type DbExecutor,
  recordAudit,
  ServiceError,
} from "./services";

type Scope = RevisionScopeInput;
type ContextPermission = "reference:context_read" | "reference:reuse" | "reference:apply";

export function hasOrganizationReferencePermission(actor: Actor, permission: Permission) {
  return !actor.siteId && actor.industrialAccess !== false && actorHasPermission(actor, permission);
}

export function assertOrganizationReferencePermission(actor: Actor, permission: Permission) {
  if (!hasOrganizationReferencePermission(actor, permission)) {
    throw new ServiceError("forbidden", 403);
  }
}

export async function listIndustrialScopes(
  db: DbExecutor,
  actor: Actor,
  permission: ContextPermission = "reference:context_read",
) {
  if (actor.industrialAccess === false) return [];
  const global = hasOrganizationReferencePermission(actor, permission);
  const projectIds = global ? [] : await scopedProjectIds(db, actor, permission);
  if (!global && !projectIds.length) return [];
  const siteRows = global
    ? await db
        .select({ siteId: sites.id, siteName: sites.name })
        .from(sites)
        .where(and(eq(sites.tenantId, actor.tenantId), eq(sites.status, "active")))
        .orderBy(asc(sites.name))
    : [];
  const projectRows = await db
    .select({
      projectId: projects.id,
      projectName: projects.name,
      siteId: sites.id,
      siteName: sites.name,
    })
    .from(projects)
    .innerJoin(sites, and(eq(sites.tenantId, projects.tenantId), eq(sites.id, projects.siteId)))
    .where(
      and(
        eq(projects.tenantId, actor.tenantId),
        eq(projects.status, "active"),
        eq(sites.status, "active"),
        global ? undefined : inArray(projects.id, projectIds),
      ),
    )
    .orderBy(asc(sites.name), asc(projects.name));
  return [
    ...siteRows.map((site) => ({ ...site, projectId: null, projectName: null })),
    ...projectRows,
  ];
}

async function authorizeScope(
  db: DbExecutor,
  actor: Actor,
  scope: Scope,
  permission: ContextPermission,
) {
  if (actor.industrialAccess === false || (actor.siteId && actor.siteId !== scope.siteId)) {
    throw new ServiceError("forbidden", 403);
  }
  const organizationAccess = !actor.siteId && actorHasPermission(actor, permission);
  if (
    !organizationAccess &&
    (!scope.projectId || !(await scopedProjectIds(db, actor, permission, scope.projectId)).length)
  ) {
    throw new ServiceError("forbidden", 403);
  }
  const [site] = await db
    .select({ id: sites.id })
    .from(sites)
    .where(
      and(
        eq(sites.tenantId, actor.tenantId),
        eq(sites.id, scope.siteId),
        eq(sites.status, "active"),
      ),
    );
  if (!site) throw new ServiceError("invalid_site", 404);
  if (scope.projectId) {
    const [project] = await db
      .select({ id: projects.id })
      .from(projects)
      .where(
        and(
          eq(projects.tenantId, actor.tenantId),
          eq(projects.siteId, scope.siteId),
          eq(projects.id, scope.projectId),
          eq(projects.status, "active"),
        ),
      );
    if (!project) throw new ServiceError("invalid_project", 404);
  }
  return organizationAccess;
}

export async function attachIndustrialRevision(
  db: DbExecutor,
  actor: Actor,
  raw: AttachRevisionInput,
) {
  const input = attachRevisionSchema.parse(raw);
  return db.transaction(async (tx) => {
    const organizationAccess = await authorizeScope(tx, actor, input, "reference:reuse");
    const [revision] = await tx
      .select({
        id: productRevisions.id,
        productId: products.id,
        legacyProjectId: productRevisions.projectId,
        legacySiteId: productRevisions.siteId,
        status: productRevisions.status,
        productStatus: products.status,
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
          eq(productRevisions.id, input.revisionId),
        ),
      )
      .for("share", { of: products });
    if (!revision) throw new ServiceError("invalid_product_revision", 404);
    const projectId = input.projectId ?? null;
    const contextFilter = and(
      eq(productRevisionContexts.tenantId, actor.tenantId),
      eq(productRevisionContexts.productRevisionId, revision.id),
      eq(productRevisionContexts.siteId, input.siteId),
      projectId
        ? eq(productRevisionContexts.projectId, projectId)
        : isNull(productRevisionContexts.projectId),
    );
    const [existing] = await tx.select().from(productRevisionContexts).where(contextFilter);
    if (existing) return existing;
    if (revision.productStatus !== "active")
      throw new ServiceError("industrial_article_archived", 409);
    if (!organizationAccess) {
      const [release] = await tx
        .select({ id: productRevisionContexts.id })
        .from(productRevisionContexts)
        .where(
          and(
            eq(productRevisionContexts.tenantId, actor.tenantId),
            eq(productRevisionContexts.productRevisionId, revision.id),
            eq(productRevisionContexts.siteId, input.siteId),
            isNull(productRevisionContexts.projectId),
            eq(productRevisionContexts.origin, "explicit"),
          ),
        );
      const matchesLegacyProject =
        revision.legacyProjectId === projectId &&
        (!revision.legacySiteId || revision.legacySiteId === input.siteId);
      if (!matchesLegacyProject && (!release || revision.status !== "approved")) {
        throw new ServiceError("invalid_product_revision", 404);
      }
    }
    const [created] = await tx
      .insert(productRevisionContexts)
      .values({
        id: randomUUID(),
        tenantId: actor.tenantId,
        productId: revision.productId,
        productRevisionId: revision.id,
        siteId: input.siteId,
        projectId,
        createdBy: actor.userId,
      })
      .onConflictDoNothing({
        target: [
          productRevisionContexts.tenantId,
          productRevisionContexts.productRevisionId,
          productRevisionContexts.siteId,
          productRevisionContexts.projectId,
        ],
      })
      .returning();
    if (!created) {
      const [concurrent] = await tx.select().from(productRevisionContexts).where(contextFilter);
      if (!concurrent) throw new ServiceError("industrial_context_conflict", 409);
      return concurrent;
    }
    await auditReference(
      tx,
      actor,
      "reference.revision_attached",
      "product_revision_context",
      created.id,
      {
        revisionId: revision.id,
        productId: revision.productId,
        siteId: input.siteId,
        projectId,
      },
    );
    return created;
  });
}

export async function listIndustrialRevisionsInScope(db: DbExecutor, actor: Actor, raw: Scope) {
  const scope = revisionScopeSchema.parse(raw);
  await authorizeScope(db, actor, scope, "reference:context_read");
  return db
    .select({
      contextId: productRevisionContexts.id,
      productId: products.id,
      code: products.code,
      designation: products.name,
      description: products.description,
      itemType: products.itemType,
      articleStatus: products.status,
      updatedAt: products.updatedAt,
      revisionId: productRevisions.id,
      revision: productRevisions.revision,
      status: productRevisions.status,
    })
    .from(productRevisionContexts)
    .innerJoin(
      products,
      and(
        eq(products.tenantId, productRevisionContexts.tenantId),
        eq(products.id, productRevisionContexts.productId),
      ),
    )
    .innerJoin(
      productRevisions,
      and(
        eq(productRevisions.tenantId, productRevisionContexts.tenantId),
        eq(productRevisions.id, productRevisionContexts.productRevisionId),
      ),
    )
    .where(
      and(
        eq(productRevisionContexts.tenantId, actor.tenantId),
        eq(productRevisionContexts.siteId, scope.siteId),
        scope.projectId
          ? eq(productRevisionContexts.projectId, scope.projectId)
          : isNull(productRevisionContexts.projectId),
      ),
    )
    .orderBy(asc(products.code), asc(productRevisions.revision));
}

export async function listReusableIndustrialRevisions(db: DbExecutor, actor: Actor, raw: Scope) {
  const scope = revisionScopeSchema.parse(raw);
  await authorizeScope(db, actor, scope, "reference:reuse");
  if (!scope.projectId) return [];
  return db
    .select({
      id: productRevisions.id,
      revision: productRevisions.revision,
      code: products.code,
      designation: products.name,
    })
    .from(productRevisionContexts)
    .innerJoin(
      productRevisions,
      and(
        eq(productRevisions.tenantId, productRevisionContexts.tenantId),
        eq(productRevisions.id, productRevisionContexts.productRevisionId),
      ),
    )
    .innerJoin(
      products,
      and(
        eq(products.tenantId, productRevisions.tenantId),
        eq(products.id, productRevisions.productId),
      ),
    )
    .where(
      and(
        eq(productRevisionContexts.tenantId, actor.tenantId),
        eq(productRevisionContexts.siteId, scope.siteId),
        isNull(productRevisionContexts.projectId),
        eq(productRevisionContexts.origin, "explicit"),
        eq(productRevisions.status, "approved"),
        eq(products.status, "active"),
      ),
    )
    .orderBy(asc(products.code), asc(productRevisions.revision));
}

export async function listApprovedProjectReferenceRevisions(
  db: DbExecutor,
  actor: Actor,
  scope: { projectId: string; siteId: string | null },
) {
  if (!scope.siteId) return [];
  try {
    await authorizeScope(
      db,
      actor,
      { projectId: scope.projectId, siteId: scope.siteId },
      "reference:reuse",
    );
  } catch (error) {
    if (error instanceof ServiceError && [403, 404].includes(error.status)) return [];
    throw error;
  }
  return db
    .select({
      id: productRevisions.id,
      revision: productRevisions.revision,
      productCode: products.code,
    })
    .from(productRevisionContexts)
    .innerJoin(
      productRevisions,
      and(
        eq(productRevisions.tenantId, productRevisionContexts.tenantId),
        eq(productRevisions.id, productRevisionContexts.productRevisionId),
      ),
    )
    .innerJoin(
      products,
      and(
        eq(products.id, productRevisionContexts.productId),
        eq(products.tenantId, productRevisionContexts.tenantId),
      ),
    )
    .where(
      and(
        eq(productRevisionContexts.tenantId, actor.tenantId),
        eq(productRevisionContexts.projectId, scope.projectId),
        eq(productRevisionContexts.siteId, scope.siteId),
        eq(productRevisionContexts.origin, "explicit"),
        eq(productRevisions.status, "approved"),
        eq(products.status, "active"),
      ),
    )
    .orderBy(asc(products.code), asc(productRevisions.revision));
}

export async function listVisibleRevisionContexts(
  db: DbExecutor,
  actor: Actor,
  revisionId: string,
) {
  const scopes = await listIndustrialScopes(db, actor);
  if (!scopes.length) return [];
  const rows = await db
    .select({ context: productRevisionContexts, author: users.displayName })
    .from(productRevisionContexts)
    .leftJoin(users, eq(users.id, productRevisionContexts.createdBy))
    .where(
      and(
        eq(productRevisionContexts.tenantId, actor.tenantId),
        eq(productRevisionContexts.productRevisionId, revisionId),
      ),
    );
  return rows.flatMap(({ context, author }) => {
    const scope = scopes.find(
      (scope) => scope.siteId === context.siteId && scope.projectId === context.projectId,
    );
    return scope
      ? [{ ...context, author, siteName: scope.siteName, projectName: scope.projectName }]
      : [];
  });
}

export async function listIndustrialProcessesInScope(db: DbExecutor, actor: Actor, raw: Scope) {
  const revisions = await listIndustrialRevisionsInScope(db, actor, raw);
  if (!revisions.length) return [];
  const rows = await db
    .select({
      id: processes.id,
      code: processes.code,
      name: processes.name,
      revisionId: processes.productRevisionId,
      stepId: processSteps.id,
      stepCode: processSteps.code,
      stepName: processSteps.name,
      sequence: processSteps.sequence,
    })
    .from(processes)
    .leftJoin(
      processSteps,
      and(eq(processSteps.tenantId, processes.tenantId), eq(processSteps.processId, processes.id)),
    )
    .where(
      and(
        eq(processes.tenantId, actor.tenantId),
        inArray(
          processes.productRevisionId,
          revisions.map((revision) => revision.revisionId),
        ),
        or(isNull(processes.siteId), eq(processes.siteId, raw.siteId)),
      ),
    )
    .orderBy(asc(processes.code), asc(processSteps.sequence));
  const byId = new Map(revisions.map((revision) => [revision.revisionId, revision]));
  return rows.map((row) => ({ ...row, revision: byId.get(row.revisionId) }));
}

async function authorizedContext(
  db: DbExecutor,
  actor: Actor,
  contextId: string,
  permission: ContextPermission,
) {
  const [context] = await db
    .select()
    .from(productRevisionContexts)
    .where(
      and(
        eq(productRevisionContexts.id, contextId),
        eq(productRevisionContexts.tenantId, actor.tenantId),
      ),
    );
  if (!context) throw new ServiceError("invalid_revision_context", 404);
  await authorizeScope(db, actor, context, permission);
  return context;
}

export async function getIndustrialRevisionContext(
  db: DbExecutor,
  actor: Actor,
  contextId: string,
) {
  const context = await authorizedContext(db, actor, contextId, "reference:context_read");
  const [revision] = await db
    .select({
      id: productRevisions.id,
      revision: productRevisions.revision,
      label: productRevisions.label,
      status: productRevisions.status,
      code: products.code,
      designation: products.name,
      articleStatus: products.status,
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
        eq(productRevisions.id, context.productRevisionId),
      ),
    );
  if (!revision) throw new ServiceError("invalid_product_revision", 404);
  const specifications = await db
    .select({
      id: characteristics.id,
      identityId: characteristics.identityId,
      version: characteristics.specificationVersion,
      code: characteristics.code,
      name: characteristics.name,
      description: characteristics.description,
      unit: characteristics.unit,
      nominalValue: characteristics.nominalValue,
      lowerLimit: characteristics.lowerLimit,
      upperLimit: characteristics.upperLimit,
      kind: characteristics.specificationKind,
      acceptanceCriterion: characteristics.acceptanceCriterion,
      nature: characteristicIdentities.kind,
      sourceReference: characteristics.sourceReference,
      classId: characteristics.classId,
      classCode: characteristicClasses.code,
      customerSymbolId: characteristics.customerSymbolId,
      customerSymbol: customerSymbols.code,
      requirementId: industrialCustomerRequirements.id,
      requirementCode: industrialCustomerRequirements.code,
      requirementVersion: industrialCustomerRequirements.version,
      requirementTitle: industrialCustomerRequirements.title,
    })
    .from(characteristics)
    .innerJoin(
      characteristicIdentities,
      and(
        eq(characteristicIdentities.tenantId, characteristics.tenantId),
        eq(characteristicIdentities.id, characteristics.identityId),
      ),
    )
    .innerJoin(
      characteristicClasses,
      and(
        eq(characteristicClasses.tenantId, characteristics.tenantId),
        eq(characteristicClasses.id, characteristics.classId),
      ),
    )
    .leftJoin(
      customerSymbols,
      and(
        eq(customerSymbols.tenantId, actor.tenantId),
        eq(customerSymbols.id, characteristics.customerSymbolId),
      ),
    )
    .leftJoin(
      industrialCustomerRequirements,
      and(
        eq(industrialCustomerRequirements.tenantId, actor.tenantId),
        eq(industrialCustomerRequirements.id, characteristics.customerRequirementId),
      ),
    )
    .where(
      and(
        eq(characteristics.tenantId, actor.tenantId),
        eq(characteristics.productRevisionId, context.productRevisionId),
      ),
    )
    .orderBy(asc(characteristics.code));
  const operations = await db
    .select({
      specificationId: characteristicProcessLinks.characteristicId,
      id: processSteps.id,
      code: processSteps.code,
      name: processSteps.name,
    })
    .from(characteristicProcessLinks)
    .innerJoin(
      characteristics,
      and(
        eq(characteristics.tenantId, characteristicProcessLinks.tenantId),
        eq(characteristics.id, characteristicProcessLinks.characteristicId),
      ),
    )
    .innerJoin(
      processSteps,
      and(
        eq(processSteps.tenantId, characteristicProcessLinks.tenantId),
        eq(processSteps.id, characteristicProcessLinks.processStepId),
      ),
    )
    .innerJoin(
      processes,
      and(eq(processes.tenantId, processSteps.tenantId), eq(processes.id, processSteps.processId)),
    )
    .where(
      and(
        eq(characteristicProcessLinks.tenantId, actor.tenantId),
        eq(characteristics.productRevisionId, revision.id),
        eq(processes.productRevisionId, revision.id),
        or(isNull(processes.siteId), eq(processes.siteId, context.siteId)),
      ),
    )
    .orderBy(asc(processSteps.sequence));
  const closingUser = alias(users, "closing_user");
  const applicability = await db
    .select({
      entry: productRevisionApplicabilities,
      author: users.displayName,
      closedByName: closingUser.displayName,
    })
    .from(productRevisionApplicabilities)
    .innerJoin(users, eq(users.id, productRevisionApplicabilities.createdBy))
    .leftJoin(closingUser, eq(closingUser.id, productRevisionApplicabilities.closedBy))
    .where(
      and(
        eq(productRevisionApplicabilities.tenantId, actor.tenantId),
        eq(productRevisionApplicabilities.contextId, context.id),
      ),
    )
    .orderBy(asc(productRevisionApplicabilities.startsOn));
  // Legacy owner project/site and authorship are not part of the scoped technical definition.
  return {
    context,
    revision,
    specifications: specifications.map((specification) => ({
      ...specification,
      operations: operations.filter((operation) => operation.specificationId === specification.id),
    })),
    applicability: applicability.map(({ entry, author, closedByName }) => ({
      ...entry,
      author,
      closedByName,
    })),
  };
}

export async function updateIndustrialArticle(
  db: DbExecutor,
  actor: Actor,
  input: Pick<CreateProductInput, "name" | "description" | "itemType"> & {
    productId: string;
    expectedUpdatedAt: Date;
  },
) {
  assertOrganizationReferencePermission(actor, "reference:define");
  const values = createProductSchema.omit({ code: true }).parse(input);
  return db.transaction(async (tx) => {
    const [updated] = await tx
      .update(products)
      .set({
        name: values.name,
        description: values.description || null,
        itemType: values.itemType ?? "unclassified",
        updatedAt: sql`greatest(clock_timestamp(), date_trunc('milliseconds', ${products.updatedAt}) + interval '1 millisecond')`,
      })
      .where(
        and(
          eq(products.tenantId, actor.tenantId),
          eq(products.id, input.productId),
          eq(products.status, "active"),
          sql`date_trunc('milliseconds', ${products.updatedAt}) = ${input.expectedUpdatedAt.toISOString()}::timestamptz`,
        ),
      )
      .returning();
    if (!updated) throw new ServiceError("industrial_article_conflict", 409);
    await auditReference(tx, actor, "reference.article_updated", "product", updated.id, values);
    return updated;
  });
}

export async function resolveIndustrialApplicability(
  db: DbExecutor,
  actor: Actor,
  raw: ResolveApplicabilityInput,
) {
  const input = resolveApplicabilitySchema.parse(raw);
  await authorizeScope(db, actor, input, "reference:context_read");
  const [entry] = await db
    .select({
      id: productRevisionApplicabilities.id,
      contextId: productRevisionContexts.id,
      revisionId: productRevisionContexts.productRevisionId,
      projectId: productRevisionContexts.projectId,
    })
    .from(productRevisionApplicabilities)
    .innerJoin(
      productRevisionContexts,
      and(
        eq(productRevisionContexts.tenantId, productRevisionApplicabilities.tenantId),
        eq(productRevisionContexts.id, productRevisionApplicabilities.contextId),
      ),
    )
    .where(
      and(
        eq(productRevisionContexts.tenantId, actor.tenantId),
        eq(productRevisionContexts.siteId, input.siteId),
        eq(productRevisionContexts.productId, input.productId),
        input.projectId
          ? or(
              isNull(productRevisionContexts.projectId),
              eq(productRevisionContexts.projectId, input.projectId),
            )
          : isNull(productRevisionContexts.projectId),
        sql`daterange(${productRevisionApplicabilities.startsOn},
      coalesce(${productRevisionApplicabilities.closedOn}, ${productRevisionApplicabilities.endsOn}), '[)') @> ${input.on}::date`,
      ),
    );
  return entry ?? null;
}

function applicabilityError(error: unknown): never {
  const cause = error instanceof Error && error.cause instanceof Error ? error.cause : error;
  if (
    cause instanceof Error &&
    /^industrial_(applicability_|revision_not_approved|article_archived)/.test(cause.message)
  ) {
    throw new ServiceError(cause.message, 409);
  }
  throw error;
}

export async function scheduleIndustrialApplicability(
  db: DbExecutor,
  actor: Actor,
  raw: ScheduleApplicabilityInput,
) {
  const input = scheduleApplicabilitySchema.parse(raw);
  try {
    return await db.transaction(async (tx) => {
      const context = await authorizedContext(tx, actor, input.contextId, "reference:apply");
      const id = randomUUID();
      const [entry] = await tx
        .insert(productRevisionApplicabilities)
        .values({
          id,
          tenantId: actor.tenantId,
          contextId: context.id,
          createdBy: actor.userId,
          startsOn: input.startsOn,
          endsOn: input.endsOn ?? null,
          reason: input.reason,
        })
        .returning();
      await auditReference(
        tx,
        actor,
        "reference.applicability_scheduled",
        "product_revision_applicability",
        id,
        {
          ...input,
          revisionId: context.productRevisionId,
          siteId: context.siteId,
          projectId: context.projectId,
        },
      );
      if (!entry) throw new ServiceError("industrial_applicability_conflict", 409);
      return entry;
    });
  } catch (error) {
    return applicabilityError(error);
  }
}

export async function closeIndustrialApplicability(
  db: DbExecutor,
  actor: Actor,
  raw: CloseApplicabilityInput,
) {
  const input = closeApplicabilitySchema.parse(raw);
  try {
    return await db.transaction(async (tx) => {
      const [entry] = await tx
        .select()
        .from(productRevisionApplicabilities)
        .where(
          and(
            eq(productRevisionApplicabilities.tenantId, actor.tenantId),
            eq(productRevisionApplicabilities.id, input.applicabilityId),
          ),
        );
      if (!entry) throw new ServiceError("invalid_revision_applicability", 404);
      const context = await authorizedContext(tx, actor, entry.contextId, "reference:apply");
      if (entry.closedOn || entry.endsOn !== input.expectedEndsOn) {
        throw new ServiceError("industrial_applicability_conflict", 409);
      }
      if (input.closesOn < entry.startsOn || (entry.endsOn && input.closesOn >= entry.endsOn)) {
        throw new ServiceError("industrial_applicability_dates_invalid", 409);
      }
      const [updated] = await tx
        .update(productRevisionApplicabilities)
        .set({
          closedOn: input.closesOn,
          closedBy: actor.userId,
          closedAt: new Date(),
          closureReason: input.reason,
        })
        .where(
          and(
            eq(productRevisionApplicabilities.id, entry.id),
            eq(productRevisionApplicabilities.tenantId, actor.tenantId),
            isNull(productRevisionApplicabilities.closedOn),
            entry.endsOn
              ? eq(productRevisionApplicabilities.endsOn, entry.endsOn)
              : isNull(productRevisionApplicabilities.endsOn),
          ),
        )
        .returning();
      if (!updated) throw new ServiceError("industrial_applicability_conflict", 409);
      await auditReference(
        tx,
        actor,
        "reference.applicability_closed",
        "product_revision_applicability",
        entry.id,
        {
          ...input,
          revisionId: context.productRevisionId,
          contextId: context.id,
        },
      );
      return updated;
    });
  } catch (error) {
    return applicabilityError(error);
  }
}

export async function archiveIndustrialArticle(
  db: DbExecutor,
  actor: Actor,
  raw: ArchiveArticleInput,
) {
  assertOrganizationReferencePermission(actor, "reference:archive");
  const input = archiveArticleSchema.parse(raw);
  return db.transaction(async (tx) => {
    const [updated] = await tx
      .update(products)
      .set({ status: "archived", updatedAt: sql`now()` })
      .where(
        and(
          eq(products.tenantId, actor.tenantId),
          eq(products.id, input.productId),
          eq(products.status, "active"),
          sql`date_trunc('milliseconds', ${products.updatedAt}) = ${input.expectedUpdatedAt.toISOString()}::timestamptz`,
        ),
      )
      .returning();
    if (!updated) throw new ServiceError("industrial_article_conflict", 409);
    await auditReference(tx, actor, "reference.article_archived", "product", updated.id, {
      reason: input.reason,
    });
    return updated;
  });
}

export async function listIndustrialSpecificationHistory(
  db: DbExecutor,
  actor: Actor,
  identityId: string,
) {
  assertOrganizationReferencePermission(actor, "reference:history");
  return db
    .select({ specification: characteristics, revisionStatus: productRevisions.status })
    .from(characteristics)
    .innerJoin(
      productRevisions,
      and(
        eq(productRevisions.tenantId, characteristics.tenantId),
        eq(productRevisions.id, characteristics.productRevisionId),
      ),
    )
    .where(
      and(eq(characteristics.tenantId, actor.tenantId), eq(characteristics.identityId, identityId)),
    )
    .orderBy(asc(characteristics.specificationVersion));
}

async function auditReference(
  db: DbExecutor,
  actor: Actor,
  action: string,
  entityType: string,
  entityId: string,
  metadata: Record<string, unknown>,
) {
  await recordAudit(db, {
    tenantId: actor.tenantId,
    actorUserId: actor.userId,
    action,
    entityType,
    entityId,
    metadata,
  });
}
