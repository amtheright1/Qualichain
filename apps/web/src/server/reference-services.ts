import { randomUUID } from "node:crypto";
import {
  characteristicClasses,
  characteristicIdentities,
  characteristicProcessLinks,
  characteristics,
  customerSymbols,
  industrialCustomerRequirements,
  industrialDocumentVersions,
  industrialUnits,
  processes,
  processSteps,
  productRevisions,
  products,
  projects,
  sites,
  workElementCategories,
  workElements,
} from "@qualichain/db/schema";
import {
  type CreateCharacteristicClassInput,
  type CreateCharacteristicInput,
  type CreateCustomerSymbolInput,
  type CreateProcessInput,
  type CreateProcessStepInput,
  type CreateProductInput,
  type CreateProductRevisionInput,
  type CreateWorkElementCategoryInput,
  type CreateWorkElementInput,
  createCharacteristicSchema,
  createProductRevisionSchema,
  createProductSchema,
  type LinkCharacteristicInput,
} from "@qualichain/validation";
import { and, asc, eq, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import {
  assertOrganizationReferencePermission,
  hasOrganizationReferencePermission,
} from "./industrial-reference";
import {
  type Actor,
  assertPermission,
  type DbExecutor,
  isUniqueViolation,
  recordAudit,
  ServiceError,
} from "./services";

export { ensureReferenceCatalog } from "./services";

export type ProjectRow = {
  id: string;
  code: string;
  name: string;
  status: string;
  siteId: string | null;
  siteCode: string | null;
  siteName: string | null;
};

export type ProductRevisionRow = {
  id: string;
  productId: string;
  productCode: string;
  productName: string;
  revision: string;
  label: string | null;
  status: string;
  projectId: string | null;
  projectCode: string | null;
  projectName: string | null;
  siteId: string | null;
  siteCode: string | null;
  siteName: string | null;
  createdAt: Date;
};

export type ProductRow = {
  id: string;
  code: string;
  name: string;
  description: string | null;
  itemType: (typeof products.$inferSelect)["itemType"];
  status: (typeof products.$inferSelect)["status"];
  updatedAt: Date;
  createdAt: Date;
  revisions: ProductRevisionRow[];
};

export type ProcessRow = {
  id: string;
  code: string;
  name: string;
  productRevisionId: string;
  productCode: string;
  productName: string;
  revision: string;
  siteId: string | null;
  siteCode: string | null;
  siteName: string | null;
  createdAt: Date;
};

export type ProcessStepRow = {
  id: string;
  processId: string;
  processCode: string;
  processName: string;
  productRevisionId: string;
  sequence: number;
  code: string;
  name: string;
  description: string | null;
  elementCount: number;
};

export type WorkElementRow = {
  id: string;
  processStepId: string;
  stepCode: string;
  stepName: string;
  stepSequence: number;
  processId: string;
  processCode: string;
  processName: string;
  productRevisionId: string;
  categoryId: string;
  categoryCode: string;
  categoryLabel: string;
  name: string;
  description: string | null;
};

export type CharacteristicRow = {
  id: string;
  code: string;
  name: string;
  description: string | null;
  identityId: string;
  specificationVersion: number;
  specificationMode: (typeof characteristics.$inferSelect)["specificationMode"];
  unitId: string | null;
  lowerDeviation: number | null;
  upperDeviation: number | null;
  documentVersionId: string | null;
  customerRequirementId: string | null;
  revisionStatus: (typeof productRevisions.$inferSelect)["status"];
  specificationKind: (typeof characteristics.$inferSelect)["specificationKind"];
  nature: (typeof characteristicIdentities.$inferSelect)["kind"];
  acceptanceCriterion: string | null;
  unit: string | null;
  nominalValue: number | null;
  lowerLimit: number | null;
  upperLimit: number | null;
  classId: string;
  classCode: string;
  classLabel: string;
  customerSymbolId: string | null;
  customerSymbolCode: string | null;
  customerSymbolLabel: string | null;
  productRevisionId: string;
  revision: string;
  productId: string;
  productCode: string;
  productName: string;
  projectCode: string | null;
  projectName: string | null;
  siteName: string | null;
  createdAt: Date;
  linkCount: number;
};

export type CharacteristicLinkRow = {
  id: string;
  processStepId: string;
  stepCode: string;
  stepName: string;
  sequence: number;
  processId: string;
  processCode: string;
  processName: string;
  elementCount: number;
};

export type CharacteristicDetail = CharacteristicRow & {
  links: CharacteristicLinkRow[];
};

export type LinkableStepRow = {
  id: string;
  sequence: number;
  code: string;
  name: string;
  processId: string;
  processCode: string;
  processName: string;
  elementCount: number;
};

export type CatalogRow = {
  id: string;
  code: string;
  label: string;
  description: string | null;
  sortOrder: number;
  isActive: boolean;
};

export type ReferenceOverview = {
  products: number;
  revisions: number;
  processes: number;
  steps: number;
  characteristics: number;
  linkedCharacteristics: number;
};

function countBy<T>(items: T[], key: (item: T) => string): Map<string, number> {
  const map = new Map<string, number>();
  for (const item of items) {
    const id = key(item);
    map.set(id, (map.get(id) ?? 0) + 1);
  }
  return map;
}

async function withAudit<T>(
  db: DbExecutor,
  mutation: (tx: DbExecutor) => Promise<T>,
  event: Parameters<typeof recordAudit>[1],
): Promise<T> {
  return db.transaction(async (tx) => {
    const result = await mutation(tx);
    await recordAudit(tx, event);
    return result;
  });
}

function revisionProjectConditions() {
  return [
    or(isNull(productRevisions.projectId), isNotNull(projects.id)) ?? sql`false`,
    or(
      isNull(productRevisions.siteId),
      isNull(projects.siteId),
      eq(productRevisions.siteId, projects.siteId),
    ) ?? sql`false`,
  ];
}

export async function listProjects(db: DbExecutor, actor: Actor): Promise<ProjectRow[]> {
  assertPermission(actor, "reference:read");
  return db
    .select({
      id: projects.id,
      code: projects.code,
      name: projects.name,
      status: projects.status,
      siteId: projects.siteId,
      siteCode: sites.code,
      siteName: sites.name,
    })
    .from(projects)
    .leftJoin(sites, and(eq(sites.id, projects.siteId), eq(sites.tenantId, actor.tenantId)))
    .where(
      and(
        eq(projects.tenantId, actor.tenantId),
        ...(actor.siteId ? [eq(projects.siteId, actor.siteId)] : []),
      ),
    )
    .orderBy(asc(projects.code));
}

export async function listProductRevisions(
  db: DbExecutor,
  actor: Actor,
  options: { productId?: string } = {},
): Promise<ProductRevisionRow[]> {
  assertPermission(actor, "reference:read");
  const conditions = [
    eq(productRevisions.tenantId, actor.tenantId),
    eq(products.tenantId, actor.tenantId),
    ...revisionProjectConditions(),
  ];
  if (options.productId) {
    conditions.push(eq(productRevisions.productId, options.productId));
  }
  if (actor.siteId) {
    conditions.push(
      or(
        eq(productRevisions.siteId, actor.siteId),
        and(isNull(productRevisions.siteId), eq(projects.siteId, actor.siteId)),
      ) ?? sql`false`,
    );
  }

  return db
    .select({
      id: productRevisions.id,
      productId: productRevisions.productId,
      productCode: products.code,
      productName: products.name,
      revision: productRevisions.revision,
      label: productRevisions.label,
      status: productRevisions.status,
      projectId: productRevisions.projectId,
      projectCode: projects.code,
      projectName: projects.name,
      siteId: productRevisions.siteId,
      siteCode: sites.code,
      siteName: sites.name,
      createdAt: productRevisions.createdAt,
    })
    .from(productRevisions)
    .innerJoin(
      products,
      and(eq(products.id, productRevisions.productId), eq(products.tenantId, actor.tenantId)),
    )
    .leftJoin(
      projects,
      and(eq(projects.id, productRevisions.projectId), eq(projects.tenantId, actor.tenantId)),
    )
    .leftJoin(sites, and(eq(sites.id, productRevisions.siteId), eq(sites.tenantId, actor.tenantId)))
    .where(and(...conditions))
    .orderBy(asc(products.code), asc(productRevisions.revision));
}

export async function listProducts(db: DbExecutor, actor: Actor): Promise<ProductRow[]> {
  assertPermission(actor, "reference:read");
  const rows = await db
    .select({
      id: products.id,
      code: products.code,
      name: products.name,
      description: products.description,
      itemType: products.itemType,
      status: products.status,
      updatedAt: products.updatedAt,
      createdAt: products.createdAt,
    })
    .from(products)
    .where(eq(products.tenantId, actor.tenantId))
    .orderBy(asc(products.code));
  const revisions = await listProductRevisions(db, actor);
  return rows.map((row) => ({
    ...row,
    revisions: revisions.filter((revision) => revision.productId === row.id),
  }));
}

export async function createProduct(
  db: DbExecutor,
  actor: Actor,
  input: CreateProductInput,
): Promise<{ id: string; code: string; name: string }> {
  if (input.itemType || hasOrganizationReferencePermission(actor, "reference:define")) {
    assertOrganizationReferencePermission(actor, "reference:define");
    input = createProductSchema.parse(input);
  } else {
    assertPermission(actor, "reference:write");
  }
  const code = input.code.trim().toUpperCase();
  const name = input.name.trim();
  const existing = await db
    .select({ id: products.id })
    .from(products)
    .where(and(eq(products.tenantId, actor.tenantId), eq(products.code, code)))
    .limit(1);
  if (existing.length > 0) {
    throw new ServiceError("product_duplicate", 409);
  }

  const productId = randomUUID();
  try {
    await withAudit(
      db,
      async (tx) => {
        await tx.insert(products).values({
          id: productId,
          tenantId: actor.tenantId,
          code,
          name,
          description: input.description?.trim() || null,
          itemType: input.itemType,
          createdBy: actor.userId,
        });
      },
      {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        action: "product.created",
        entityType: "product",
        entityId: productId,
        metadata: { code, name, itemType: input.itemType ?? "unclassified" },
      },
    );
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new ServiceError("product_duplicate", 409);
    }
    throw error;
  }

  return { id: productId, code, name };
}

async function assertProduct(db: DbExecutor, actor: Actor, productId: string): Promise<void> {
  const [product] = await db
    .select({ status: products.status })
    .from(products)
    .where(and(eq(products.id, productId), eq(products.tenantId, actor.tenantId)))
    .for("share");
  if (!product) {
    throw new ServiceError("invalid_product", 400);
  }
  if (product.status === "archived") throw new ServiceError("industrial_article_archived", 409);
}

async function assertSite(db: DbExecutor, actor: Actor, siteId: string): Promise<void> {
  const [site] = await db
    .select({ id: sites.id })
    .from(sites)
    .where(
      and(
        eq(sites.id, siteId),
        eq(sites.tenantId, actor.tenantId),
        ...(actor.siteId ? [eq(sites.id, actor.siteId)] : []),
      ),
    )
    .limit(1);
  if (!site) {
    throw new ServiceError("invalid_site", 400);
  }
}

async function assertProject(
  db: DbExecutor,
  actor: Actor,
  projectId: string,
): Promise<{ id: string; siteId: string | null }> {
  const [project] = await db
    .select({ id: projects.id, siteId: projects.siteId })
    .from(projects)
    .where(
      and(
        eq(projects.id, projectId),
        eq(projects.tenantId, actor.tenantId),
        ...(actor.siteId ? [eq(projects.siteId, actor.siteId)] : []),
      ),
    )
    .limit(1);
  if (!project) {
    throw new ServiceError("invalid_project", 400);
  }
  return project;
}

async function getRevision(
  db: DbExecutor,
  actor: Actor,
  productRevisionId: string,
): Promise<{
  id: string;
  productId: string;
  revision: string;
  siteId: string | null;
  projectId: string | null;
  status: string;
}> {
  const [revision] = await db
    .select({
      id: productRevisions.id,
      productId: productRevisions.productId,
      revision: productRevisions.revision,
      siteId: productRevisions.siteId,
      projectId: productRevisions.projectId,
      status: productRevisions.status,
      projectSiteId: projects.siteId,
    })
    .from(productRevisions)
    .innerJoin(
      products,
      and(eq(products.id, productRevisions.productId), eq(products.tenantId, actor.tenantId)),
    )
    .leftJoin(
      projects,
      and(eq(projects.id, productRevisions.projectId), eq(projects.tenantId, actor.tenantId)),
    )
    .where(
      and(
        eq(productRevisions.id, productRevisionId),
        eq(productRevisions.tenantId, actor.tenantId),
        ...revisionProjectConditions(),
        ...(actor.siteId
          ? [
              or(
                eq(productRevisions.siteId, actor.siteId),
                and(isNull(productRevisions.siteId), eq(projects.siteId, actor.siteId)),
              ) ?? sql`false`,
            ]
          : []),
      ),
    )
    .limit(1);
  if (!revision) {
    throw new ServiceError("invalid_product_revision", 400);
  }
  return { ...revision, siteId: revision.siteId ?? revision.projectSiteId };
}

function assertRevisionEditable(revision: { status: string }): void {
  if (revision.status !== "draft") {
    throw new ServiceError("product_revision_locked", 409);
  }
}

export async function createProductRevision(
  db: DbExecutor,
  actor: Actor,
  input: CreateProductRevisionInput,
): Promise<{ id: string; revision: string }> {
  const previousRevisionId = input.previousRevisionId;
  if (previousRevisionId) {
    assertOrganizationReferencePermission(actor, "reference:define");
    input = createProductRevisionSchema.parse(input);
    if (!input.changeReason) throw new ServiceError("industrial_change_reason_required", 400);
    const previous = await getRevision(db, actor, previousRevisionId);
    if (
      previous.productId !== input.productId ||
      !["approved", "superseded"].includes(previous.status)
    ) {
      throw new ServiceError("industrial_revision_predecessor_invalid", 409);
    }
  } else if (hasOrganizationReferencePermission(actor, "reference:define")) {
    input = createProductRevisionSchema.parse(input);
  } else {
    assertPermission(actor, "reference:write");
  }
  const project = input.projectId ? await assertProject(db, actor, input.projectId) : null;
  const siteId = input.siteId ?? project?.siteId ?? actor.siteId ?? null;
  if (input.siteId) {
    await assertSite(db, actor, input.siteId);
  }
  if (project?.siteId && siteId !== project.siteId) {
    throw new ServiceError("project_site_mismatch", 400);
  }

  const revision = input.revision.trim().toUpperCase();
  const existing = await db
    .select({ id: productRevisions.id })
    .from(productRevisions)
    .where(
      and(eq(productRevisions.productId, input.productId), eq(productRevisions.revision, revision)),
    )
    .limit(1);
  if (existing.length > 0) {
    throw new ServiceError("product_revision_duplicate", 409);
  }

  const revisionId = randomUUID();
  try {
    await withAudit(
      db,
      async (tx) => {
        await assertProduct(tx, actor, input.productId);
        await tx.insert(productRevisions).values({
          id: revisionId,
          tenantId: actor.tenantId,
          productId: input.productId,
          projectId: input.projectId ?? null,
          siteId,
          revision,
          previousRevisionId: input.previousRevisionId,
          createdBy: actor.userId,
          changeReason: input.changeReason?.trim() || null,
          label: input.label?.trim() || null,
          status: "draft",
        });
      },
      {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        action: "product_revision.created",
        entityType: "product_revision",
        entityId: revisionId,
        metadata: {
          productId: input.productId,
          revision,
          projectId: input.projectId ?? null,
          siteId,
          previousRevisionId: input.previousRevisionId ?? null,
          reason: input.changeReason ?? null,
        },
      },
    );
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new ServiceError("product_revision_duplicate", 409);
    }
    throw error;
  }

  return { id: revisionId, revision };
}

export async function listProcesses(db: DbExecutor, actor: Actor): Promise<ProcessRow[]> {
  assertPermission(actor, "reference:read");
  return db
    .select({
      id: processes.id,
      code: processes.code,
      name: processes.name,
      productRevisionId: processes.productRevisionId,
      productCode: products.code,
      productName: products.name,
      revision: productRevisions.revision,
      siteId: processes.siteId,
      siteCode: sites.code,
      siteName: sites.name,
      createdAt: processes.createdAt,
    })
    .from(processes)
    .innerJoin(
      productRevisions,
      and(
        eq(productRevisions.id, processes.productRevisionId),
        eq(productRevisions.tenantId, actor.tenantId),
      ),
    )
    .innerJoin(
      products,
      and(eq(products.id, productRevisions.productId), eq(products.tenantId, actor.tenantId)),
    )
    .leftJoin(
      projects,
      and(eq(projects.id, productRevisions.projectId), eq(projects.tenantId, actor.tenantId)),
    )
    .leftJoin(sites, and(eq(sites.id, processes.siteId), eq(sites.tenantId, actor.tenantId)))
    .where(
      and(
        eq(processes.tenantId, actor.tenantId),
        ...revisionProjectConditions(),
        ...(actor.siteId
          ? [
              or(
                eq(processes.siteId, actor.siteId),
                and(
                  isNull(processes.siteId),
                  or(
                    eq(productRevisions.siteId, actor.siteId),
                    and(isNull(productRevisions.siteId), eq(projects.siteId, actor.siteId)),
                  ),
                ),
              ) ?? sql`false`,
            ]
          : []),
      ),
    )
    .orderBy(asc(products.code), asc(productRevisions.revision), asc(processes.code));
}

export async function createProcess(
  db: DbExecutor,
  actor: Actor,
  input: CreateProcessInput,
): Promise<{ id: string; code: string }> {
  assertPermission(actor, "reference:write");
  const revision = await getRevision(db, actor, input.productRevisionId);
  assertRevisionEditable(revision);
  if (input.siteId) {
    await assertSite(db, actor, input.siteId);
  }
  if (input.siteId && revision.siteId && input.siteId !== revision.siteId) {
    throw new ServiceError("project_site_mismatch", 400);
  }
  const processSiteId = input.siteId ?? revision.siteId ?? actor.siteId ?? null;

  const code = input.code.trim().toUpperCase();
  const existing = await db
    .select({ id: processes.id })
    .from(processes)
    .where(and(eq(processes.productRevisionId, input.productRevisionId), eq(processes.code, code)))
    .limit(1);
  if (existing.length > 0) {
    throw new ServiceError("process_duplicate", 409);
  }

  const processId = randomUUID();
  try {
    await withAudit(
      db,
      async (tx) => {
        await tx.insert(processes).values({
          id: processId,
          tenantId: actor.tenantId,
          productRevisionId: input.productRevisionId,
          siteId: processSiteId,
          code,
          name: input.name.trim(),
        });
      },
      {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        action: "process.created",
        entityType: "process",
        entityId: processId,
        metadata: { code, productRevisionId: input.productRevisionId },
      },
    );
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new ServiceError("process_duplicate", 409);
    }
    throw error;
  }

  return { id: processId, code };
}

async function getProcess(
  db: DbExecutor,
  actor: Actor,
  processId: string,
): Promise<{ id: string; productRevisionId: string; revisionStatus: string }> {
  const [process] = await db
    .select({
      id: processes.id,
      productRevisionId: processes.productRevisionId,
      revisionStatus: productRevisions.status,
    })
    .from(processes)
    .innerJoin(
      productRevisions,
      and(
        eq(productRevisions.id, processes.productRevisionId),
        eq(productRevisions.tenantId, actor.tenantId),
      ),
    )
    .leftJoin(
      projects,
      and(eq(projects.id, productRevisions.projectId), eq(projects.tenantId, actor.tenantId)),
    )
    .where(
      and(
        eq(processes.id, processId),
        eq(processes.tenantId, actor.tenantId),
        ...revisionProjectConditions(),
        ...(actor.siteId
          ? [
              or(
                eq(processes.siteId, actor.siteId),
                and(
                  isNull(processes.siteId),
                  or(
                    eq(productRevisions.siteId, actor.siteId),
                    and(isNull(productRevisions.siteId), eq(projects.siteId, actor.siteId)),
                  ),
                ),
              ) ?? sql`false`,
            ]
          : []),
      ),
    )
    .limit(1);
  if (!process) {
    throw new ServiceError("invalid_process", 400);
  }
  return process;
}

export async function listProcessSteps(
  db: DbExecutor,
  actor: Actor,
  options: { processId?: string; productRevisionId?: string } = {},
): Promise<ProcessStepRow[]> {
  assertPermission(actor, "reference:read");
  const conditions = [eq(processSteps.tenantId, actor.tenantId), ...revisionProjectConditions()];
  if (options.processId) {
    conditions.push(eq(processSteps.processId, options.processId));
  }
  if (options.productRevisionId) {
    conditions.push(eq(processes.productRevisionId, options.productRevisionId));
  }
  if (actor.siteId) {
    conditions.push(
      or(
        eq(processes.siteId, actor.siteId),
        and(
          isNull(processes.siteId),
          or(
            eq(productRevisions.siteId, actor.siteId),
            and(isNull(productRevisions.siteId), eq(projects.siteId, actor.siteId)),
          ),
        ),
      ) ?? sql`false`,
    );
  }

  const rows = await db
    .select({
      id: processSteps.id,
      processId: processSteps.processId,
      processCode: processes.code,
      processName: processes.name,
      productRevisionId: processes.productRevisionId,
      sequence: processSteps.sequence,
      code: processSteps.code,
      name: processSteps.name,
      description: processSteps.description,
    })
    .from(processSteps)
    .innerJoin(
      processes,
      and(eq(processes.id, processSteps.processId), eq(processes.tenantId, actor.tenantId)),
    )
    .innerJoin(
      productRevisions,
      and(
        eq(productRevisions.id, processes.productRevisionId),
        eq(productRevisions.tenantId, actor.tenantId),
      ),
    )
    .leftJoin(
      projects,
      and(eq(projects.id, productRevisions.projectId), eq(projects.tenantId, actor.tenantId)),
    )
    .where(and(...conditions))
    .orderBy(asc(processes.code), asc(processSteps.sequence));

  const elements = await listWorkElements(db, actor);
  const elementCounts = countBy(elements, (element) => element.processStepId);
  return rows.map((row) => ({
    ...row,
    elementCount: elementCounts.get(row.id) ?? 0,
  }));
}

export async function createProcessStep(
  db: DbExecutor,
  actor: Actor,
  input: CreateProcessStepInput,
): Promise<{ id: string; code: string; sequence: number }> {
  assertPermission(actor, "reference:write");
  const process = await getProcess(db, actor, input.processId);
  assertRevisionEditable({ status: process.revisionStatus });
  const code = input.code.trim().toUpperCase();

  const existing = await db
    .select({ id: processSteps.id })
    .from(processSteps)
    .where(and(eq(processSteps.processId, input.processId), eq(processSteps.code, code)))
    .limit(1);
  if (existing.length > 0) {
    throw new ServiceError("process_step_duplicate", 409);
  }

  const stepId = randomUUID();
  try {
    await withAudit(
      db,
      async (tx) => {
        await tx.insert(processSteps).values({
          id: stepId,
          tenantId: actor.tenantId,
          processId: input.processId,
          sequence: input.sequence,
          code,
          name: input.name.trim(),
          description: input.description?.trim() || null,
        });
      },
      {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        action: "process_step.created",
        entityType: "process_step",
        entityId: stepId,
        metadata: { processId: input.processId, code, sequence: input.sequence },
      },
    );
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new ServiceError("process_step_duplicate", 409);
    }
    throw error;
  }

  return { id: stepId, code, sequence: input.sequence };
}

async function getStep(
  db: DbExecutor,
  actor: Actor,
  processStepId: string,
): Promise<{
  id: string;
  processId: string;
  productRevisionId: string;
  revisionStatus: string;
}> {
  const [step] = await db
    .select({
      id: processSteps.id,
      processId: processSteps.processId,
      productRevisionId: processes.productRevisionId,
      revisionStatus: productRevisions.status,
    })
    .from(processSteps)
    .innerJoin(
      processes,
      and(eq(processes.id, processSteps.processId), eq(processes.tenantId, actor.tenantId)),
    )
    .innerJoin(
      productRevisions,
      and(
        eq(productRevisions.id, processes.productRevisionId),
        eq(productRevisions.tenantId, actor.tenantId),
      ),
    )
    .leftJoin(
      projects,
      and(eq(projects.id, productRevisions.projectId), eq(projects.tenantId, actor.tenantId)),
    )
    .where(
      and(
        eq(processSteps.id, processStepId),
        eq(processSteps.tenantId, actor.tenantId),
        ...revisionProjectConditions(),
        ...(actor.siteId
          ? [
              or(
                eq(processes.siteId, actor.siteId),
                and(
                  isNull(processes.siteId),
                  or(
                    eq(productRevisions.siteId, actor.siteId),
                    and(isNull(productRevisions.siteId), eq(projects.siteId, actor.siteId)),
                  ),
                ),
              ) ?? sql`false`,
            ]
          : []),
      ),
    )
    .limit(1);
  if (!step) {
    throw new ServiceError("invalid_process_step", 404);
  }
  return step;
}

export async function listWorkElements(
  db: DbExecutor,
  actor: Actor,
  options: { processId?: string; processStepId?: string } = {},
): Promise<WorkElementRow[]> {
  assertPermission(actor, "reference:read");
  const conditions = [eq(workElements.tenantId, actor.tenantId), ...revisionProjectConditions()];
  if (options.processId) {
    conditions.push(eq(processSteps.processId, options.processId));
  }
  if (options.processStepId) {
    conditions.push(eq(workElements.processStepId, options.processStepId));
  }
  if (actor.siteId) {
    conditions.push(
      or(
        eq(processes.siteId, actor.siteId),
        and(
          isNull(processes.siteId),
          or(
            eq(productRevisions.siteId, actor.siteId),
            and(isNull(productRevisions.siteId), eq(projects.siteId, actor.siteId)),
          ),
        ),
      ) ?? sql`false`,
    );
  }

  return db
    .select({
      id: workElements.id,
      processStepId: workElements.processStepId,
      stepCode: processSteps.code,
      stepName: processSteps.name,
      stepSequence: processSteps.sequence,
      processId: processes.id,
      processCode: processes.code,
      processName: processes.name,
      productRevisionId: processes.productRevisionId,
      categoryId: workElementCategories.id,
      categoryCode: workElementCategories.code,
      categoryLabel: workElementCategories.label,
      name: workElements.name,
      description: workElements.description,
    })
    .from(workElements)
    .innerJoin(
      processSteps,
      and(
        eq(processSteps.id, workElements.processStepId),
        eq(processSteps.tenantId, actor.tenantId),
      ),
    )
    .innerJoin(
      processes,
      and(eq(processes.id, processSteps.processId), eq(processes.tenantId, actor.tenantId)),
    )
    .innerJoin(
      productRevisions,
      and(
        eq(productRevisions.id, processes.productRevisionId),
        eq(productRevisions.tenantId, actor.tenantId),
      ),
    )
    .leftJoin(
      projects,
      and(eq(projects.id, productRevisions.projectId), eq(projects.tenantId, actor.tenantId)),
    )
    .innerJoin(
      workElementCategories,
      and(
        eq(workElementCategories.id, workElements.categoryId),
        eq(workElementCategories.tenantId, actor.tenantId),
      ),
    )
    .where(and(...conditions))
    .orderBy(
      asc(processes.code),
      asc(processSteps.sequence),
      asc(workElementCategories.sortOrder),
      asc(workElements.name),
    );
}

export async function createWorkElement(
  db: DbExecutor,
  actor: Actor,
  input: CreateWorkElementInput,
): Promise<{ id: string; name: string }> {
  assertPermission(actor, "reference:write");
  const step = await getStep(db, actor, input.processStepId);
  assertRevisionEditable({ status: step.revisionStatus });
  const [category] = await db
    .select({ id: workElementCategories.id })
    .from(workElementCategories)
    .where(
      and(
        eq(workElementCategories.id, input.categoryId),
        eq(workElementCategories.tenantId, actor.tenantId),
      ),
    )
    .limit(1);
  if (!category) {
    throw new ServiceError("invalid_work_element_category", 400);
  }

  const elementId = randomUUID();
  const name = input.name.trim();
  try {
    await withAudit(
      db,
      async (tx) => {
        await tx.insert(workElements).values({
          id: elementId,
          tenantId: actor.tenantId,
          processStepId: input.processStepId,
          categoryId: input.categoryId,
          name,
          description: input.description?.trim() || null,
        });
      },
      {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        action: "work_element.created",
        entityType: "work_element",
        entityId: elementId,
        metadata: { processStepId: input.processStepId, categoryId: input.categoryId, name },
      },
    );
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new ServiceError("work_element_duplicate", 409);
    }
    throw error;
  }

  return { id: elementId, name };
}

export async function listCharacteristicClasses(
  db: DbExecutor,
  actor: Actor,
): Promise<CatalogRow[]> {
  assertPermission(actor, "reference:read");
  return db
    .select({
      id: characteristicClasses.id,
      code: characteristicClasses.code,
      label: characteristicClasses.label,
      description: characteristicClasses.description,
      sortOrder: characteristicClasses.sortOrder,
      isActive: characteristicClasses.isActive,
    })
    .from(characteristicClasses)
    .where(eq(characteristicClasses.tenantId, actor.tenantId))
    .orderBy(asc(characteristicClasses.sortOrder), asc(characteristicClasses.code));
}

export async function listCustomerSymbols(db: DbExecutor, actor: Actor): Promise<CatalogRow[]> {
  assertPermission(actor, "reference:read");
  return db
    .select({
      id: customerSymbols.id,
      code: customerSymbols.code,
      label: customerSymbols.label,
      description: customerSymbols.description,
      sortOrder: customerSymbols.sortOrder,
      isActive: customerSymbols.isActive,
    })
    .from(customerSymbols)
    .where(eq(customerSymbols.tenantId, actor.tenantId))
    .orderBy(asc(customerSymbols.sortOrder), asc(customerSymbols.code));
}

export async function listWorkElementCategories(
  db: DbExecutor,
  actor: Actor,
): Promise<CatalogRow[]> {
  assertPermission(actor, "reference:read");
  return db
    .select({
      id: workElementCategories.id,
      code: workElementCategories.code,
      label: workElementCategories.label,
      description: workElementCategories.description,
      sortOrder: workElementCategories.sortOrder,
      isActive: workElementCategories.isActive,
    })
    .from(workElementCategories)
    .where(eq(workElementCategories.tenantId, actor.tenantId))
    .orderBy(asc(workElementCategories.sortOrder), asc(workElementCategories.code));
}

export async function createCustomerSymbol(
  db: DbExecutor,
  actor: Actor,
  input: CreateCustomerSymbolInput,
): Promise<{ id: string; code: string }> {
  assertPermission(actor, "reference:admin");
  const code = input.code.trim().toUpperCase();
  const existing = await db
    .select({ id: customerSymbols.id })
    .from(customerSymbols)
    .where(and(eq(customerSymbols.tenantId, actor.tenantId), eq(customerSymbols.code, code)))
    .limit(1);
  if (existing.length > 0) {
    throw new ServiceError("customer_symbol_duplicate", 409);
  }

  const symbolId = randomUUID();
  try {
    await withAudit(
      db,
      async (tx) => {
        await tx.insert(customerSymbols).values({
          id: symbolId,
          tenantId: actor.tenantId,
          code,
          label: input.label.trim(),
          description: input.description?.trim() || null,
        });
      },
      {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        action: "customer_symbol.created",
        entityType: "customer_symbol",
        entityId: symbolId,
        metadata: { code, label: input.label.trim() },
      },
    );
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new ServiceError("customer_symbol_duplicate", 409);
    }
    throw error;
  }

  return { id: symbolId, code };
}

export async function createCharacteristicClass(
  db: DbExecutor,
  actor: Actor,
  input: CreateCharacteristicClassInput,
): Promise<{ id: string; code: string }> {
  assertPermission(actor, "reference:admin");
  const code = input.code.trim().toUpperCase();
  const existing = await db
    .select({ id: characteristicClasses.id })
    .from(characteristicClasses)
    .where(
      and(eq(characteristicClasses.tenantId, actor.tenantId), eq(characteristicClasses.code, code)),
    )
    .limit(1);
  if (existing.length > 0) {
    throw new ServiceError("characteristic_class_duplicate", 409);
  }

  const classId = randomUUID();
  try {
    await withAudit(
      db,
      async (tx) => {
        await tx.insert(characteristicClasses).values({
          id: classId,
          tenantId: actor.tenantId,
          code,
          label: input.label.trim(),
          description: input.description?.trim() || null,
        });
      },
      {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        action: "characteristic_class.created",
        entityType: "characteristic_class",
        entityId: classId,
        metadata: { code, label: input.label.trim() },
      },
    );
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new ServiceError("characteristic_class_duplicate", 409);
    }
    throw error;
  }

  return { id: classId, code };
}

export async function createWorkElementCategory(
  db: DbExecutor,
  actor: Actor,
  input: CreateWorkElementCategoryInput,
): Promise<{ id: string; code: string }> {
  assertPermission(actor, "reference:admin");
  const code = input.code.trim().toUpperCase();
  const existing = await db
    .select({ id: workElementCategories.id })
    .from(workElementCategories)
    .where(
      and(eq(workElementCategories.tenantId, actor.tenantId), eq(workElementCategories.code, code)),
    )
    .limit(1);
  if (existing.length > 0) {
    throw new ServiceError("work_element_category_duplicate", 409);
  }

  const categoryId = randomUUID();
  try {
    await withAudit(
      db,
      async (tx) => {
        await tx.insert(workElementCategories).values({
          id: categoryId,
          tenantId: actor.tenantId,
          code,
          label: input.label.trim(),
          description: input.description?.trim() || null,
        });
      },
      {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        action: "work_element_category.created",
        entityType: "work_element_category",
        entityId: categoryId,
        metadata: { code, label: input.label.trim() },
      },
    );
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new ServiceError("work_element_category_duplicate", 409);
    }
    throw error;
  }

  return { id: categoryId, code };
}

async function characteristicBaseQuery(db: DbExecutor, actor: Actor, characteristicId?: string) {
  const conditions = [
    eq(characteristics.tenantId, actor.tenantId),
    eq(productRevisions.tenantId, actor.tenantId),
    eq(products.tenantId, actor.tenantId),
    eq(characteristicClasses.tenantId, actor.tenantId),
    ...revisionProjectConditions(),
  ];
  if (characteristicId) {
    conditions.push(eq(characteristics.id, characteristicId));
  }
  if (actor.siteId) {
    conditions.push(
      or(
        eq(productRevisions.siteId, actor.siteId),
        and(isNull(productRevisions.siteId), eq(projects.siteId, actor.siteId)),
      ) ?? sql`false`,
    );
  }

  return db
    .select({
      id: characteristics.id,
      code: characteristics.code,
      name: characteristics.name,
      description: characteristics.description,
      identityId: characteristics.identityId,
      specificationVersion: characteristics.specificationVersion,
      specificationMode: characteristics.specificationMode,
      unitId: characteristics.unitId,
      lowerDeviation: characteristics.lowerDeviation,
      upperDeviation: characteristics.upperDeviation,
      documentVersionId: characteristics.documentVersionId,
      customerRequirementId: characteristics.customerRequirementId,
      revisionStatus: productRevisions.status,
      specificationKind: characteristics.specificationKind,
      nature: characteristicIdentities.kind,
      acceptanceCriterion: characteristics.acceptanceCriterion,
      unit: characteristics.unit,
      nominalValue: characteristics.nominalValue,
      lowerLimit: characteristics.lowerLimit,
      upperLimit: characteristics.upperLimit,
      classId: characteristics.classId,
      classCode: characteristicClasses.code,
      classLabel: characteristicClasses.label,
      customerSymbolId: characteristics.customerSymbolId,
      customerSymbolCode: customerSymbols.code,
      customerSymbolLabel: customerSymbols.label,
      productRevisionId: characteristics.productRevisionId,
      revision: productRevisions.revision,
      productId: productRevisions.productId,
      productCode: products.code,
      productName: products.name,
      projectCode: projects.code,
      projectName: projects.name,
      siteName: sites.name,
      createdAt: characteristics.createdAt,
    })
    .from(characteristics)
    .innerJoin(productRevisions, eq(productRevisions.id, characteristics.productRevisionId))
    .innerJoin(products, eq(products.id, productRevisions.productId))
    .innerJoin(characteristicClasses, eq(characteristicClasses.id, characteristics.classId))
    .innerJoin(
      characteristicIdentities,
      and(
        eq(characteristicIdentities.id, characteristics.identityId),
        eq(characteristicIdentities.tenantId, characteristics.tenantId),
      ),
    )
    .leftJoin(
      customerSymbols,
      and(
        eq(customerSymbols.id, characteristics.customerSymbolId),
        eq(customerSymbols.tenantId, actor.tenantId),
      ),
    )
    .leftJoin(
      projects,
      and(eq(projects.id, productRevisions.projectId), eq(projects.tenantId, actor.tenantId)),
    )
    .leftJoin(sites, and(eq(sites.id, productRevisions.siteId), eq(sites.tenantId, actor.tenantId)))
    .where(and(...conditions))
    .orderBy(asc(products.code), asc(productRevisions.revision), asc(characteristics.code));
}

async function linkCounts(
  db: DbExecutor,
  actor: Actor,
  characteristicIds: string[],
): Promise<Map<string, number>> {
  if (characteristicIds.length === 0) {
    return new Map();
  }
  const rows = await db
    .select({ characteristicId: characteristicProcessLinks.characteristicId })
    .from(characteristicProcessLinks)
    .innerJoin(
      characteristics,
      and(
        eq(characteristics.id, characteristicProcessLinks.characteristicId),
        eq(characteristics.tenantId, actor.tenantId),
      ),
    )
    .innerJoin(
      processSteps,
      and(
        eq(processSteps.id, characteristicProcessLinks.processStepId),
        eq(processSteps.tenantId, actor.tenantId),
      ),
    )
    .innerJoin(
      processes,
      and(eq(processes.id, processSteps.processId), eq(processes.tenantId, actor.tenantId)),
    )
    .where(
      and(
        eq(characteristicProcessLinks.tenantId, actor.tenantId),
        inArray(characteristicProcessLinks.characteristicId, characteristicIds),
        eq(processes.productRevisionId, characteristics.productRevisionId),
        ...(actor.siteId
          ? [or(isNull(processes.siteId), eq(processes.siteId, actor.siteId)) ?? sql`false`]
          : []),
      ),
    );
  return countBy(rows, (row) => row.characteristicId);
}

export async function listCharacteristics(
  db: DbExecutor,
  actor: Actor,
  options: { productRevisionId?: string } = {},
): Promise<CharacteristicRow[]> {
  assertPermission(actor, "reference:read");
  const rows = await characteristicBaseQuery(db, actor);
  const visibleRows = rows.filter(
    (row) => !options.productRevisionId || row.productRevisionId === options.productRevisionId,
  );
  const counts = await linkCounts(
    db,
    actor,
    visibleRows.map((row) => row.id),
  );
  return visibleRows.map((row) => ({ ...row, linkCount: counts.get(row.id) ?? 0 }));
}

export async function getCharacteristic(
  db: DbExecutor,
  actor: Actor,
  characteristicId: string,
): Promise<CharacteristicDetail | null> {
  assertPermission(actor, "reference:read");
  const [row] = await characteristicBaseQuery(db, actor, characteristicId);
  if (!row) {
    return null;
  }
  const counts = await linkCounts(db, actor, [row.id]);

  const linkRows = await db
    .select({
      id: characteristicProcessLinks.id,
      processStepId: processSteps.id,
      stepCode: processSteps.code,
      stepName: processSteps.name,
      sequence: processSteps.sequence,
      processId: processes.id,
      processCode: processes.code,
      processName: processes.name,
    })
    .from(characteristicProcessLinks)
    .innerJoin(
      processSteps,
      and(
        eq(processSteps.id, characteristicProcessLinks.processStepId),
        eq(processSteps.tenantId, actor.tenantId),
      ),
    )
    .innerJoin(
      processes,
      and(eq(processes.id, processSteps.processId), eq(processes.tenantId, actor.tenantId)),
    )
    .where(
      and(
        eq(characteristicProcessLinks.tenantId, actor.tenantId),
        eq(characteristicProcessLinks.characteristicId, characteristicId),
        eq(processes.productRevisionId, row.productRevisionId),
        ...(actor.siteId
          ? [or(isNull(processes.siteId), eq(processes.siteId, actor.siteId)) ?? sql`false`]
          : []),
      ),
    )
    .orderBy(asc(processes.code), asc(processSteps.sequence));

  const stepIds = linkRows.map((link) => link.processStepId);
  const elements =
    stepIds.length > 0
      ? await db
          .select({ processStepId: workElements.processStepId })
          .from(workElements)
          .where(
            and(
              eq(workElements.tenantId, actor.tenantId),
              inArray(workElements.processStepId, stepIds),
            ),
          )
      : [];
  const elementCounts = countBy(elements, (element) => element.processStepId);

  return {
    ...row,
    linkCount: counts.get(row.id) ?? 0,
    links: linkRows.map((link) => ({
      ...link,
      elementCount: elementCounts.get(link.processStepId) ?? 0,
    })),
  };
}

export async function listLinkableProcessSteps(
  db: DbExecutor,
  actor: Actor,
  characteristicId: string,
): Promise<LinkableStepRow[]> {
  assertPermission(actor, "reference:read");
  const [characteristic] = await characteristicBaseQuery(db, actor, characteristicId);
  if (!characteristic) {
    throw new ServiceError("invalid_characteristic", 404);
  }

  const rows = await db
    .select({
      id: processSteps.id,
      sequence: processSteps.sequence,
      code: processSteps.code,
      name: processSteps.name,
      processId: processes.id,
      processCode: processes.code,
      processName: processes.name,
    })
    .from(processSteps)
    .innerJoin(
      processes,
      and(eq(processes.id, processSteps.processId), eq(processes.tenantId, actor.tenantId)),
    )
    .leftJoin(
      characteristicProcessLinks,
      and(
        eq(characteristicProcessLinks.processStepId, processSteps.id),
        eq(characteristicProcessLinks.characteristicId, characteristicId),
        eq(characteristicProcessLinks.tenantId, actor.tenantId),
      ),
    )
    .where(
      and(
        eq(processSteps.tenantId, actor.tenantId),
        eq(processes.productRevisionId, characteristic.productRevisionId),
        ...(actor.siteId
          ? [or(isNull(processes.siteId), eq(processes.siteId, actor.siteId)) ?? sql`false`]
          : []),
        isNull(characteristicProcessLinks.id),
      ),
    )
    .orderBy(asc(processes.code), asc(processSteps.sequence));

  const linkableStepIds = rows.map((row) => row.id);
  const elements =
    linkableStepIds.length > 0
      ? await db
          .select({ processStepId: workElements.processStepId })
          .from(workElements)
          .where(
            and(
              eq(workElements.tenantId, actor.tenantId),
              inArray(workElements.processStepId, linkableStepIds),
            ),
          )
      : [];
  const elementCounts = countBy(elements, (element) => element.processStepId);

  return rows.map((row) => ({
    ...row,
    elementCount: elementCounts.get(row.id) ?? 0,
  }));
}

export async function createCharacteristic(
  db: DbExecutor,
  actor: Actor,
  input: CreateCharacteristicInput,
): Promise<{ id: string; code: string }> {
  if (
    input.kind ||
    input.previousSpecificationId ||
    input.sourceReference ||
    input.acceptanceCriterion ||
    input.specificationMode ||
    input.unitId ||
    input.documentVersionId ||
    input.customerRequirementId ||
    hasOrganizationReferencePermission(actor, "reference:define")
  ) {
    assertOrganizationReferencePermission(actor, "reference:define");
    input = createCharacteristicSchema.parse(input);
  } else {
    assertPermission(actor, "reference:write");
  }
  const revision = await getRevision(db, actor, input.productRevisionId);
  assertRevisionEditable(revision);

  const [characteristicClass] = await db
    .select({ id: characteristicClasses.id })
    .from(characteristicClasses)
    .where(
      and(
        eq(characteristicClasses.id, input.classId),
        eq(characteristicClasses.tenantId, actor.tenantId),
      ),
    )
    .limit(1);
  if (!characteristicClass) {
    throw new ServiceError("invalid_characteristic_class", 400);
  }

  if (input.customerSymbolId) {
    const [symbol] = await db
      .select({ id: customerSymbols.id })
      .from(customerSymbols)
      .where(
        and(
          eq(customerSymbols.id, input.customerSymbolId),
          eq(customerSymbols.tenantId, actor.tenantId),
        ),
      )
      .limit(1);
    if (!symbol) {
      throw new ServiceError("invalid_customer_symbol", 400);
    }
  }

  if (
    input.lowerLimit !== undefined &&
    input.upperLimit !== undefined &&
    input.lowerLimit > input.upperLimit
  ) {
    throw new ServiceError("characteristic_limits_invalid", 400);
  }

  const code = input.code.trim().toUpperCase();
  const characteristicId = randomUUID();
  try {
    await withAudit(
      db,
      async (tx) => {
        await assertProduct(tx, actor, revision.productId);
        let unit = input.unit?.trim() || null;
        if (input.unitId) {
          const [item] = await tx
            .select({ symbol: industrialUnits.symbol })
            .from(industrialUnits)
            .where(
              and(
                eq(industrialUnits.tenantId, actor.tenantId),
                eq(industrialUnits.id, input.unitId),
              ),
            );
          if (!item) throw new ServiceError("industrial_catalogue_reference", 404);
          unit = item.symbol;
        }
        if (input.documentVersionId) {
          const [item] = await tx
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
          const [item] = await tx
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
        let identityId: string | undefined;
        let specificationVersion = 1;
        if (input.previousSpecificationId) {
          if (!input.changeReason) throw new ServiceError("industrial_change_reason_required", 400);
          if (input.kind) throw new ServiceError("industrial_characteristic_kind_immutable", 400);
          const [previous] = await tx
            .select({
              identityId: characteristics.identityId,
              version: characteristics.specificationVersion,
              revisionStatus: productRevisions.status,
            })
            .from(characteristics)
            .innerJoin(
              productRevisions,
              and(
                eq(productRevisions.tenantId, characteristics.tenantId),
                eq(productRevisions.id, characteristics.productRevisionId),
              ),
            )
            .where(
              and(
                eq(characteristics.tenantId, actor.tenantId),
                eq(characteristics.productId, revision.productId),
                eq(characteristics.code, code),
                eq(characteristics.id, input.previousSpecificationId),
              ),
            );
          if (!previous || !["approved", "superseded"].includes(previous.revisionStatus)) {
            throw new ServiceError("industrial_specification_predecessor_invalid", 409);
          }
          identityId = previous.identityId;
          specificationVersion = previous.version + 1;
        } else if (input.kind) {
          identityId = characteristicId;
          await tx.insert(characteristicIdentities).values({
            id: identityId,
            tenantId: actor.tenantId,
            productId: revision.productId,
            code,
            kind: input.kind,
          });
        }
        await tx.insert(characteristics).values({
          id: characteristicId,
          tenantId: actor.tenantId,
          productRevisionId: input.productRevisionId,
          identityId,
          specificationVersion,
          previousSpecificationId: input.previousSpecificationId,
          specificationKind: input.acceptanceCriterion ? "qualitative" : undefined,
          specificationMode: mode,
          lowerDeviation,
          upperDeviation,
          unitId: input.unitId,
          documentVersionId: input.documentVersionId,
          customerRequirementId: input.customerRequirementId,
          acceptanceCriterion: input.acceptanceCriterion ?? null,
          sourceReference: input.sourceReference?.trim() || null,
          createdBy: actor.userId,
          changeReason: input.changeReason?.trim() || null,
          classId: input.classId,
          customerSymbolId: input.customerSymbolId ?? null,
          code,
          name: input.name.trim(),
          description: input.description?.trim() || null,
          unit,
          nominalValue: input.nominalValue ?? null,
          lowerLimit: lowerLimit ?? null,
          upperLimit: upperLimit ?? null,
        });
      },
      {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        action: "characteristic.created",
        entityType: "characteristic",
        entityId: characteristicId,
        metadata: {
          code,
          productRevisionId: input.productRevisionId,
          classId: input.classId,
          customerSymbolId: input.customerSymbolId ?? null,
          previousSpecificationId: input.previousSpecificationId ?? null,
          reason: input.changeReason ?? null,
        },
      },
    );
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new ServiceError("characteristic_duplicate", 409);
    }
    throw error;
  }

  return { id: characteristicId, code };
}

export async function linkCharacteristicToStep(
  db: DbExecutor,
  actor: Actor,
  input: LinkCharacteristicInput,
): Promise<{ id: string }> {
  assertPermission(actor, "reference:write");
  const [characteristic] = await characteristicBaseQuery(db, actor, input.characteristicId);
  if (!characteristic) {
    throw new ServiceError("invalid_characteristic", 404);
  }
  assertRevisionEditable(await getRevision(db, actor, characteristic.productRevisionId));

  let step: { id: string; processId: string; productRevisionId: string };
  try {
    step = await getStep(db, actor, input.processStepId);
  } catch {
    throw new ServiceError("invalid_process_step", 400);
  }

  if (step.productRevisionId !== characteristic.productRevisionId) {
    throw new ServiceError("characteristic_step_revision_mismatch", 400);
  }

  const existing = await db
    .select({ id: characteristicProcessLinks.id })
    .from(characteristicProcessLinks)
    .where(
      and(
        eq(characteristicProcessLinks.characteristicId, input.characteristicId),
        eq(characteristicProcessLinks.processStepId, input.processStepId),
      ),
    )
    .limit(1);
  if (existing.length > 0) {
    throw new ServiceError("characteristic_link_duplicate", 409);
  }

  const linkId = randomUUID();
  try {
    await withAudit(
      db,
      async (tx) => {
        await tx.insert(characteristicProcessLinks).values({
          id: linkId,
          tenantId: actor.tenantId,
          characteristicId: input.characteristicId,
          processStepId: input.processStepId,
        });
      },
      {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        action: "characteristic.linked",
        entityType: "characteristic",
        entityId: input.characteristicId,
        metadata: { processStepId: input.processStepId, processId: step.processId },
      },
    );
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new ServiceError("characteristic_link_duplicate", 409);
    }
    throw error;
  }

  return { id: linkId };
}

export async function unlinkCharacteristicFromStep(
  db: DbExecutor,
  actor: Actor,
  input: LinkCharacteristicInput,
): Promise<void> {
  assertPermission(actor, "reference:write");
  const [characteristic] = await characteristicBaseQuery(db, actor, input.characteristicId);
  if (!characteristic) {
    throw new ServiceError("invalid_characteristic", 404);
  }
  assertRevisionEditable(await getRevision(db, actor, characteristic.productRevisionId));
  const step = await getStep(db, actor, input.processStepId);
  if (step.productRevisionId !== characteristic.productRevisionId) {
    throw new ServiceError("characteristic_step_revision_mismatch", 400);
  }

  await withAudit(
    db,
    async (tx) => {
      const deleted = await tx
        .delete(characteristicProcessLinks)
        .where(
          and(
            eq(characteristicProcessLinks.tenantId, actor.tenantId),
            eq(characteristicProcessLinks.characteristicId, input.characteristicId),
            eq(characteristicProcessLinks.processStepId, input.processStepId),
          ),
        )
        .returning({ id: characteristicProcessLinks.id });

      if (deleted.length === 0) {
        throw new ServiceError("link_not_found", 404);
      }
    },
    {
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      action: "characteristic.unlinked",
      entityType: "characteristic",
      entityId: input.characteristicId,
      metadata: { processStepId: input.processStepId },
    },
  );
}

export async function getReferenceOverview(
  db: DbExecutor,
  actor: Actor,
): Promise<ReferenceOverview> {
  assertPermission(actor, "reference:read");
  const [revisions, processRows, steps, characteristicRows] = await Promise.all([
    listProductRevisions(db, actor),
    listProcesses(db, actor),
    listProcessSteps(db, actor),
    listCharacteristics(db, actor),
  ]);
  return {
    products: new Set(revisions.map((revision) => revision.productId)).size,
    revisions: revisions.length,
    processes: processRows.length,
    steps: steps.length,
    characteristics: characteristicRows.length,
    linkedCharacteristics: characteristicRows.filter((item) => item.linkCount > 0).length,
  };
}
