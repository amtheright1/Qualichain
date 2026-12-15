import { randomUUID } from "node:crypto";
import {
  attachments,
  characteristics,
  fmeaActionEvidence,
  fmeaActions,
  fmeaApRules,
  fmeaCauses,
  fmeaFailureChains,
  fmeaFailureModes,
  fmeaFunctions,
  fmeaLibraries,
  fmeaLibraryItems,
  fmeaRatingHistory,
  fmeaRatingProfiles,
  fmeaRatingScales,
  fmeaStructureNodes,
  fmeas,
  industrialRoutings,
  industrialRoutingVersions,
  memberships,
  processes,
  processSteps,
  productRevisions,
  products,
  projectTeamMembers,
  users,
  workElementCategories,
  workElements,
} from "@qualichain/db/schema";
import type { CreateFmeaInput, CreateFmeaRatingProfileInput } from "@qualichain/validation";
import { and, asc, eq, inArray, isNotNull, isNull, or } from "drizzle-orm";
import { assertProjectModulePermission, withAudit } from "./apqp-services";
import { listApprovedProjectReferenceRevisions } from "./industrial-reference";
import { routingChildren } from "./industrial-routing";
import {
  type Actor,
  assertPermission,
  type DbExecutor,
  isUniqueViolation,
  ServiceError,
} from "./services";

type Priority = "high" | "medium" | "low";
type Rating = { severity: number; occurrence: number; detection: number };
// Navigation only: no proprietary normative descriptions or default quality decisions.
export const FMEA_STEPS = [1, 2, 3, 4, 5, 6, 7] as const;
type Rule = {
  severityMin: number;
  severityMax: number;
  occurrenceMin: number;
  occurrenceMax: number;
  detectionMin: number;
  detectionMax: number;
  actionPriority: string;
};

async function projectAccess(db: DbExecutor, actor: Actor, projectId: string, write = false) {
  return assertProjectModulePermission(
    db,
    actor,
    projectId,
    write ? "fmea:manage" : "fmea:read",
    true,
  );
}

async function fmeaAccess(db: DbExecutor, actor: Actor, fmeaId: string, write = false) {
  const [fmea] = await db
    .select()
    .from(fmeas)
    .where(and(eq(fmeas.id, fmeaId), eq(fmeas.tenantId, actor.tenantId)))
    .limit(1);
  if (!fmea) throw new ServiceError("invalid_fmea", 404);
  await projectAccess(db, actor, fmea.projectId, write);
  if (write && fmea.status !== "draft" && fmea.status !== "in_progress") {
    throw new ServiceError("fmea_immutable", 409);
  }
  return fmea;
}

async function owned<T extends { id: string }>(
  db: DbExecutor,
  actor: Actor,
  fmeaId: string,
  table:
    | typeof fmeaFunctions
    | typeof fmeaFailureChains
    | typeof fmeaFailureModes
    | typeof fmeaCauses
    | typeof fmeaActions
    | typeof fmeaStructureNodes,
  id: string,
): Promise<T> {
  const [row] = await db
    .select()
    .from(table)
    .where(and(eq(table.id, id), eq(table.tenantId, actor.tenantId), eq(table.fmeaId, fmeaId)))
    .limit(1);
  if (!row) throw new ServiceError("invalid_fmea_reference", 400);
  return row as T;
}

async function audited(
  db: DbExecutor,
  actor: Actor,
  action: string,
  entityType: string,
  id: string,
  metadata: Record<string, unknown>,
  operation: (tx: DbExecutor) => Promise<void>,
) {
  await withAudit(db, operation, {
    tenantId: actor.tenantId,
    actorUserId: actor.userId,
    action,
    entityType,
    entityId: id,
    metadata,
  });
}

function validateRules(input: CreateFmeaRatingProfileInput) {
  if (input.scaleMin >= input.scaleMax) throw new ServiceError("fmea_scale_invalid", 400);
  const levels = new Set<string>();
  for (const scale of input.scales) {
    const key = `${scale.parameter}:${scale.level}`;
    if (levels.has(key) || scale.level < input.scaleMin || scale.level > input.scaleMax) {
      throw new ServiceError("fmea_scale_invalid", 400);
    }
    levels.add(key);
  }
  for (const rule of input.apRules) {
    for (const parameter of ["severity", "occurrence", "detection"] as const) {
      if (
        rule[`${parameter}Min`] < input.scaleMin ||
        rule[`${parameter}Max`] > input.scaleMax ||
        rule[`${parameter}Min`] > rule[`${parameter}Max`]
      ) {
        throw new ServiceError("fmea_ap_rule_invalid", 400);
      }
    }
  }
  for (let i = 0; i < input.apRules.length; i++) {
    for (let j = i + 1; j < input.apRules.length; j++) {
      const a = input.apRules[i],
        b = input.apRules[j];
      if (
        a &&
        b &&
        (["severity", "occurrence", "detection"] as const).every(
          (p) => a[`${p}Min`] <= b[`${p}Max`] && b[`${p}Min`] <= a[`${p}Max`],
        )
      )
        throw new ServiceError("fmea_ap_rule_overlap", 400);
    }
  }
}

export async function createFmeaRatingProfile(
  db: DbExecutor,
  actor: Actor,
  input: CreateFmeaRatingProfileInput,
) {
  assertPermission(actor, "fmea:manage");
  if (actor.role !== "admin_client") throw new ServiceError("forbidden", 403);
  validateRules(input);
  const id = randomUUID();
  try {
    await audited(
      db,
      actor,
      "fmea.rating_profile.created",
      "fmea_rating_profile",
      id,
      { code: input.code, version: input.version, demo: false },
      async (tx) => {
        await tx.insert(fmeaRatingProfiles).values({
          id,
          tenantId: actor.tenantId,
          code: input.code,
          name: input.name,
          version: input.version,
          scaleMin: input.scaleMin,
          scaleMax: input.scaleMax,
          showRpn: input.showRpn ?? true,
          isDemo: false,
        });
        if (input.scales.length)
          await tx.insert(fmeaRatingScales).values(
            input.scales.map((s) => ({
              id: randomUUID(),
              tenantId: actor.tenantId,
              profileId: id,
              ...s,
              criteria: s.criteria ?? null,
            })),
          );
        if (input.apRules.length)
          await tx.insert(fmeaApRules).values(
            input.apRules.map((r) => ({
              id: randomUUID(),
              tenantId: actor.tenantId,
              profileId: id,
              ...r,
            })),
          );
      },
    );
  } catch (error) {
    if (isUniqueViolation(error)) throw new ServiceError("fmea_rating_profile_duplicate", 409);
    throw error;
  }
  return { id };
}

export async function listFmeaRatingProfiles(db: DbExecutor, actor: Actor, projectId?: string) {
  if (projectId) await projectAccess(db, actor, projectId);
  else assertPermission(actor, "fmea:read");
  const profiles = await db
    .select()
    .from(fmeaRatingProfiles)
    .where(eq(fmeaRatingProfiles.tenantId, actor.tenantId));
  const result = [];
  for (const profile of profiles) {
    const scales = await db
      .select()
      .from(fmeaRatingScales)
      .where(
        and(
          eq(fmeaRatingScales.tenantId, actor.tenantId),
          eq(fmeaRatingScales.profileId, profile.id),
        ),
      );
    const rules = await db
      .select()
      .from(fmeaApRules)
      .where(and(eq(fmeaApRules.tenantId, actor.tenantId), eq(fmeaApRules.profileId, profile.id)));
    result.push({ ...profile, scales, rules });
  }
  return result;
}

async function profileFor(db: DbExecutor, actor: Actor, profileId: string) {
  const [profile] = await db
    .select()
    .from(fmeaRatingProfiles)
    .where(
      and(eq(fmeaRatingProfiles.id, profileId), eq(fmeaRatingProfiles.tenantId, actor.tenantId)),
    )
    .limit(1);
  if (!profile) throw new ServiceError("invalid_fmea_rating_profile", 400);
  const rules = await db
    .select()
    .from(fmeaApRules)
    .where(and(eq(fmeaApRules.profileId, profile.id), eq(fmeaApRules.tenantId, actor.tenantId)));
  return { ...profile, rules };
}

export function calculateFmeaRating(
  rating: Rating,
  profile: { scaleMin: number; scaleMax: number; rules: Rule[] },
) {
  for (const value of [rating.severity, rating.occurrence, rating.detection]) {
    if (!Number.isInteger(value) || value < profile.scaleMin || value > profile.scaleMax)
      throw new ServiceError("fmea_invalid_rating", 400);
  }
  const matches = profile.rules.filter((rule) =>
    (["severity", "occurrence", "detection"] as const).every(
      (p) => rating[p] >= rule[`${p}Min`] && rating[p] <= rule[`${p}Max`],
    ),
  );
  if (matches.length > 1) throw new ServiceError("fmea_ap_rule_overlap", 400);
  return {
    rpn: rating.severity * rating.occurrence * rating.detection,
    actionPriority: (matches[0]?.actionPriority ?? null) as Priority | null,
  };
}

export async function createFmea(db: DbExecutor, actor: Actor, input: CreateFmeaInput) {
  const project = await projectAccess(db, actor, input.projectId, true);
  if (input.productRevisionId) {
    const [revision] = await db
      .select({ id: productRevisions.id })
      .from(productRevisions)
      .where(
        and(
          eq(productRevisions.id, input.productRevisionId),
          eq(productRevisions.tenantId, actor.tenantId),
          eq(productRevisions.projectId, input.projectId),
        ),
      )
      .limit(1);
    if (!revision) {
      const approved = await listApprovedProjectReferenceRevisions(db, actor, {
        projectId: project.id,
        siteId: project.siteId,
      });
      if (!approved.some((row) => row.id === input.productRevisionId))
        throw new ServiceError("invalid_product_revision", 400);
    }
  }
  if (
    input.routingVersionId &&
    (input.type !== "pfmea" ||
      !input.productRevisionId ||
      !(await listFmeaRoutingChoices(db, actor, project.id)).some(
        (row) => row.id === input.routingVersionId && row.revisionId === input.productRevisionId,
      ))
  )
    throw new ServiceError("fmea_routing_version_invalid", 400);
  if (input.processFamily) {
    const [lib] = await db
      .select({ id: fmeaLibraries.id })
      .from(fmeaLibraries)
      .where(
        and(
          eq(fmeaLibraries.tenantId, actor.tenantId),
          eq(fmeaLibraries.processFamily, input.processFamily),
        ),
      );
    if (!lib) throw new ServiceError("invalid_fmea_library", 400);
  }
  if (input.ratingProfileId) await profileFor(db, actor, input.ratingProfileId);
  const id = randomUUID();
  try {
    await audited(
      db,
      actor,
      "fmea.created",
      "fmea",
      id,
      { projectId: input.projectId, routingVersionId: input.routingVersionId ?? null },
      async (tx) => {
        await tx.insert(fmeas).values({
          id,
          tenantId: actor.tenantId,
          projectId: input.projectId,
          productRevisionId: input.productRevisionId ?? null,
          routingVersionId: input.routingVersionId ?? null,
          type: input.type,
          processFamily: input.processFamily ?? null,
          code: input.code,
          name: input.name,
          description: input.description ?? null,
          ratingProfileId: input.ratingProfileId ?? null,
          createdByUserId: actor.userId,
        });
        if (input.routingVersionId) {
          const { operations } = await routingChildren(tx, actor, input.routingVersionId);
          if (!operations.length) throw new ServiceError("fmea_routing_version_invalid", 400);
          await tx.insert(fmeaStructureNodes).values(
            operations.map((operation) => ({
              id: randomUUID(),
              tenantId: actor.tenantId,
              fmeaId: id,
              routingOperationId: operation.id,
              processStepId: operation.sourceStepId,
              sequence: operation.sequence,
              name: operation.name,
            })),
          );
        }
      },
    );
  } catch (error) {
    if (isUniqueViolation(error)) throw new ServiceError("fmea_duplicate", 409);
    throw error;
  }
  return { id };
}

export async function listFmeaRoutingChoices(db: DbExecutor, actor: Actor, projectId: string) {
  const project = await projectAccess(db, actor, projectId, true);
  if (!project.siteId || project.status !== "active") return [];
  const approved = await listApprovedProjectReferenceRevisions(db, actor, {
    projectId,
    siteId: project.siteId,
  });
  return db
    .select({
      id: industrialRoutingVersions.id,
      version: industrialRoutingVersions.version,
      revisionId: productRevisions.id,
      revision: productRevisions.revision,
      productCode: products.code,
      code: industrialRoutings.code,
      name: industrialRoutings.name,
    })
    .from(industrialRoutingVersions)
    .innerJoin(
      industrialRoutings,
      and(
        eq(industrialRoutings.tenantId, actor.tenantId),
        eq(industrialRoutings.id, industrialRoutingVersions.routingId),
      ),
    )
    .innerJoin(
      productRevisions,
      and(
        eq(productRevisions.tenantId, actor.tenantId),
        eq(productRevisions.id, industrialRoutingVersions.productRevisionId),
      ),
    )
    .innerJoin(
      products,
      and(eq(products.tenantId, actor.tenantId), eq(products.id, productRevisions.productId)),
    )
    .where(
      and(
        eq(industrialRoutingVersions.tenantId, actor.tenantId),
        eq(industrialRoutingVersions.siteId, project.siteId),
        eq(products.status, "active"),
        isNotNull(industrialRoutingVersions.sealedAt),
        or(
          eq(productRevisions.projectId, projectId),
          inArray(
            productRevisions.id,
            approved.map((row) => row.id),
          ),
        ),
      ),
    )
    .orderBy(
      asc(products.code),
      asc(productRevisions.revision),
      asc(industrialRoutings.code),
      asc(industrialRoutingVersions.version),
    );
}

export async function getFmeaRouting(db: DbExecutor, actor: Actor, fmeaId: string) {
  const fmea = await fmeaAccess(db, actor, fmeaId);
  if (!fmea.routingVersionId) return null;
  const routing = await routingChildren(db, actor, fmea.routingVersionId);
  const sourceIds = routing.operations.flatMap((operation) => operation.sourceStepId ?? []);
  const elements = await db
    .select({
      id: workElements.id,
      stepId: workElements.processStepId,
      name: workElements.name,
      category: workElementCategories.label,
    })
    .from(workElements)
    .innerJoin(
      workElementCategories,
      and(
        eq(workElementCategories.id, workElements.categoryId),
        eq(workElementCategories.tenantId, actor.tenantId),
      ),
    )
    .where(
      and(
        eq(workElements.tenantId, actor.tenantId),
        inArray(workElements.processStepId, sourceIds),
      ),
    )
    .orderBy(asc(workElementCategories.sortOrder), asc(workElements.name));
  return { id: fmea.routingVersionId, ...routing, elements };
}

export async function listFmeas(db: DbExecutor, actor: Actor, projectId: string) {
  await projectAccess(db, actor, projectId);
  return db
    .select()
    .from(fmeas)
    .where(and(eq(fmeas.tenantId, actor.tenantId), eq(fmeas.projectId, projectId)))
    .orderBy(asc(fmeas.code));
}

export async function listFmeaSteps(db: DbExecutor, actor: Actor, fmeaId: string) {
  const fmea = await fmeaAccess(db, actor, fmeaId);
  if (!fmea.productRevisionId) return [];
  const project = await projectAccess(db, actor, fmea.projectId);
  return db
    .select({
      id: processSteps.id,
      code: processSteps.code,
      name: processSteps.name,
      sequence: processSteps.sequence,
      processId: processSteps.processId,
    })
    .from(processSteps)
    .innerJoin(processes, eq(processSteps.processId, processes.id))
    .where(
      and(
        eq(processSteps.tenantId, actor.tenantId),
        eq(processes.tenantId, actor.tenantId),
        eq(processes.productRevisionId, fmea.productRevisionId),
        project.siteId
          ? or(isNull(processes.siteId), eq(processes.siteId, project.siteId))
          : isNull(processes.siteId),
      ),
    )
    .orderBy(asc(processSteps.sequence));
}

export async function listFmeaWorkElements(
  db: DbExecutor,
  actor: Actor,
  fmeaId: string,
  stepId: string,
) {
  const steps = await listFmeaSteps(db, actor, fmeaId);
  if (!steps.some((s) => s.id === stepId)) throw new ServiceError("invalid_process_step", 400);
  return db
    .select()
    .from(workElements)
    .where(and(eq(workElements.tenantId, actor.tenantId), eq(workElements.processStepId, stepId)));
}

export async function addFmeaStructureNode(
  db: DbExecutor,
  actor: Actor,
  input: {
    fmeaId: string;
    name: string;
    parentId?: string | null;
    processStepId?: string | null;
  },
) {
  await fmeaAccess(db, actor, input.fmeaId, true);
  if (input.parentId) await owned(db, actor, input.fmeaId, fmeaStructureNodes, input.parentId);
  if (input.processStepId) {
    const steps = await listFmeaSteps(db, actor, input.fmeaId);
    if (!steps.some((s) => s.id === input.processStepId))
      throw new ServiceError("invalid_process_step", 400);
  }
  const id = randomUUID();
  await audited(
    db,
    actor,
    "fmea.structure.created",
    "fmea_structure_node",
    id,
    { fmeaId: input.fmeaId, processStepId: input.processStepId ?? null },
    async (tx) => {
      await tx.insert(fmeaStructureNodes).values({
        id,
        tenantId: actor.tenantId,
        fmeaId: input.fmeaId,
        parentId: input.parentId ?? null,
        processStepId: input.processStepId ?? null,
        name: input.name,
        sequence: 1,
      });
    },
  );
  return { id };
}

export async function listFmeaStructure(db: DbExecutor, actor: Actor, fmeaId: string) {
  await fmeaAccess(db, actor, fmeaId);
  return db
    .select({
      id: fmeaStructureNodes.id,
      parentId: fmeaStructureNodes.parentId,
      name: fmeaStructureNodes.name,
      processStepId: fmeaStructureNodes.processStepId,
      routingOperationId: fmeaStructureNodes.routingOperationId,
      currentStepCode: processSteps.code,
      currentStepName: processSteps.name,
      currentStepSequence: processSteps.sequence,
    })
    .from(fmeaStructureNodes)
    .leftJoin(
      processSteps,
      and(
        eq(processSteps.id, fmeaStructureNodes.processStepId),
        eq(processSteps.tenantId, actor.tenantId),
      ),
    )
    .where(
      and(eq(fmeaStructureNodes.tenantId, actor.tenantId), eq(fmeaStructureNodes.fmeaId, fmeaId)),
    )
    .orderBy(asc(fmeaStructureNodes.sequence));
}

export async function addFmeaFunction(
  db: DbExecutor,
  actor: Actor,
  input: {
    fmeaId: string;
    structureNodeId: string;
    functionText: string;
    requirement?: string;
  },
) {
  await fmeaAccess(db, actor, input.fmeaId, true);
  await owned(db, actor, input.fmeaId, fmeaStructureNodes, input.structureNodeId);
  const id = randomUUID();
  await audited(
    db,
    actor,
    "fmea.function.created",
    "fmea_function",
    id,
    { fmeaId: input.fmeaId },
    async (tx) => {
      await tx.insert(fmeaFunctions).values({
        id,
        tenantId: actor.tenantId,
        fmeaId: input.fmeaId,
        structureNodeId: input.structureNodeId,
        functionText: input.functionText,
        requirement: input.requirement ?? null,
        sequence: 1,
      });
    },
  );
  return { id };
}

export async function addFmeaFailureChain(
  db: DbExecutor,
  actor: Actor,
  input: {
    fmeaId: string;
    functionId: string;
    effect: string;
    severity: number;
  },
) {
  const fmea = await fmeaAccess(db, actor, input.fmeaId, true);
  await owned(db, actor, input.fmeaId, fmeaFunctions, input.functionId);
  if (!fmea.ratingProfileId) throw new ServiceError("fmea_profile_required", 400);
  const profile = await profileFor(db, actor, fmea.ratingProfileId);
  calculateFmeaRating(
    { severity: input.severity, occurrence: profile.scaleMin, detection: profile.scaleMin },
    profile,
  );
  const id = randomUUID();
  await audited(
    db,
    actor,
    "fmea.chain.created",
    "fmea_failure_chain",
    id,
    { fmeaId: input.fmeaId },
    async (tx) => {
      await tx.insert(fmeaFailureChains).values({
        id,
        tenantId: actor.tenantId,
        fmeaId: input.fmeaId,
        functionId: input.functionId,
        effect: input.effect,
        severity: input.severity,
      });
    },
  );
  return { id };
}

async function libraryItem(
  db: DbExecutor,
  actor: Actor,
  itemId: string,
  expected: "cause" | "failure_mode",
  family: string | null,
) {
  const [item] = await db
    .select()
    .from(fmeaLibraryItems)
    .innerJoin(fmeaLibraries, eq(fmeaLibraryItems.libraryId, fmeaLibraries.id))
    .where(
      and(
        eq(fmeaLibraryItems.id, itemId),
        eq(fmeaLibraryItems.tenantId, actor.tenantId),
        eq(fmeaLibraries.tenantId, actor.tenantId),
      ),
    )
    .limit(1);
  if (
    !item ||
    item.fmea_library_items.itemType !== expected ||
    (item.fmea_libraries.processFamily && item.fmea_libraries.processFamily !== family)
  )
    throw new ServiceError("invalid_fmea_library_item", 400);
  return item.fmea_library_items;
}

export async function addFmeaFailureMode(
  db: DbExecutor,
  actor: Actor,
  input: {
    fmeaId: string;
    chainId: string;
    text?: string;
    libraryItemId?: string;
  },
) {
  const document = await fmeaAccess(db, actor, input.fmeaId, true);
  await owned(db, actor, input.fmeaId, fmeaFailureChains, input.chainId);
  const item = input.libraryItemId
    ? await libraryItem(db, actor, input.libraryItemId, "failure_mode", document.processFamily)
    : null;
  const text = item?.text ?? input.text?.trim();
  if (!text) throw new ServiceError("fmea_text_required", 400);
  const id = randomUUID();
  await audited(
    db,
    actor,
    "fmea.mode.created",
    "fmea_failure_mode",
    id,
    { fmeaId: input.fmeaId, libraryItemId: item?.id ?? null },
    async (tx) => {
      await tx.insert(fmeaFailureModes).values({
        id,
        tenantId: actor.tenantId,
        fmeaId: input.fmeaId,
        failureChainId: input.chainId,
        modeText: text,
        libraryItemId: item?.id ?? null,
        sequence: 1,
      });
    },
  );
  return { id };
}

export async function addFmeaCause(
  db: DbExecutor,
  actor: Actor,
  input: {
    fmeaId: string;
    modeId: string;
    text?: string;
    libraryItemId?: string;
    characteristicId?: string;
    stepId?: string;
    elementId?: string;
    occurrence: number;
    detection: number;
  },
) {
  const fmea = await fmeaAccess(db, actor, input.fmeaId, true);
  const mode = await owned<{ id: string; failureChainId: string }>(
    db,
    actor,
    input.fmeaId,
    fmeaFailureModes,
    input.modeId,
  );
  const chain = await owned<{ id: string; severity: number }>(
    db,
    actor,
    input.fmeaId,
    fmeaFailureChains,
    mode.failureChainId,
  );
  if (!fmea.ratingProfileId) throw new ServiceError("fmea_profile_required", 400);
  const profile = await profileFor(db, actor, fmea.ratingProfileId);
  const rating = {
    severity: chain.severity,
    occurrence: input.occurrence,
    detection: input.detection,
  };
  const calculated = calculateFmeaRating(rating, profile);
  const item = input.libraryItemId
    ? await libraryItem(db, actor, input.libraryItemId, "cause", fmea.processFamily)
    : null;
  const text = item?.text ?? input.text?.trim();
  if (!text) throw new ServiceError("fmea_text_required", 400);
  if (input.characteristicId) {
    const [characteristic] = await db
      .select({ id: characteristics.id })
      .from(characteristics)
      .where(
        and(
          eq(characteristics.id, input.characteristicId),
          eq(characteristics.tenantId, actor.tenantId),
          eq(characteristics.productRevisionId, fmea.productRevisionId ?? ""),
        ),
      )
      .limit(1);
    if (!characteristic) throw new ServiceError("invalid_characteristic", 400);
  }
  if (input.stepId) {
    const steps = await listFmeaSteps(db, actor, input.fmeaId);
    if (!steps.some((s) => s.id === input.stepId))
      throw new ServiceError("invalid_process_step", 400);
  }
  if (input.elementId) {
    if (!input.stepId) throw new ServiceError("invalid_work_element", 400);
    const elements = await listFmeaWorkElements(db, actor, input.fmeaId, input.stepId);
    if (!elements.some((e) => e.id === input.elementId))
      throw new ServiceError("invalid_work_element", 400);
  }
  const id = randomUUID();
  await audited(
    db,
    actor,
    "fmea.cause.created",
    "fmea_cause",
    id,
    { fmeaId: input.fmeaId, characteristicId: input.characteristicId ?? null, ...calculated },
    async (tx) => {
      await tx.insert(fmeaCauses).values({
        id,
        tenantId: actor.tenantId,
        fmeaId: input.fmeaId,
        failureModeId: mode.id,
        causeText: text,
        libraryItemId: item?.id ?? null,
        characteristicId: input.characteristicId ?? null,
        processStepId: input.stepId ?? null,
        workElementId: input.elementId ?? null,
        severity: rating.severity,
        occurrence: rating.occurrence,
        detection: rating.detection,
        sequence: 1,
      });
      await tx.insert(fmeaRatingHistory).values({
        id: randomUUID(),
        tenantId: actor.tenantId,
        fmeaId: input.fmeaId,
        causeId: id,
        actorUserId: actor.userId,
        ...rating,
        ...calculated,
        comment: "initial",
      });
    },
  );
  return { id, ...calculated };
}

export async function rateFmeaCause(
  db: DbExecutor,
  actor: Actor,
  input: {
    fmeaId: string;
    causeId: string;
    occurrence: number;
    detection: number;
    actionId?: string;
    comment: string;
  },
) {
  const fmea = await fmeaAccess(db, actor, input.fmeaId, true);
  const cause = await owned<{ id: string; severity: number | null }>(
    db,
    actor,
    input.fmeaId,
    fmeaCauses,
    input.causeId,
  );
  if (!fmea.ratingProfileId || cause.severity === null)
    throw new ServiceError("fmea_profile_required", 400);
  if (!input.comment.trim()) throw new ServiceError("fmea_comment_required", 400);
  if (input.actionId) {
    const action = await owned<{ id: string; causeId: string }>(
      db,
      actor,
      input.fmeaId,
      fmeaActions,
      input.actionId,
    );
    if (action.causeId !== cause.id) throw new ServiceError("invalid_fmea_action", 400);
  }
  const rating = {
    severity: cause.severity,
    occurrence: input.occurrence,
    detection: input.detection,
  };
  const calculated = calculateFmeaRating(rating, await profileFor(db, actor, fmea.ratingProfileId));
  await audited(
    db,
    actor,
    "fmea.cause.rated",
    "fmea_cause",
    cause.id,
    { fmeaId: input.fmeaId, actionId: input.actionId ?? null, ...calculated },
    async (tx) => {
      await tx
        .update(fmeaCauses)
        .set({
          occurrence: input.occurrence,
          detection: input.detection,
          updatedAt: new Date(),
        })
        .where(and(eq(fmeaCauses.id, cause.id), eq(fmeaCauses.tenantId, actor.tenantId)));
      await tx.insert(fmeaRatingHistory).values({
        id: randomUUID(),
        tenantId: actor.tenantId,
        fmeaId: input.fmeaId,
        causeId: cause.id,
        actionId: input.actionId ?? null,
        actorUserId: actor.userId,
        comment: input.comment,
        ...rating,
        ...calculated,
      });
    },
  );
  return calculated;
}

// Source controls are explicit draft PFMEA data, never inferred from failure text.
export async function setPfmeaControl(
  db: DbExecutor,
  actor: Actor,
  input: {
    fmeaId: string;
    sourceKind: "mode" | "cause";
    sourceId: string;
    controlKind: "prevention" | "detection";
    text: string;
  },
) {
  if (
    !["mode", "cause"].includes(input.sourceKind) ||
    !["prevention", "detection"].includes(input.controlKind)
  )
    throw new ServiceError("fmea_control_invalid", 400);
  const source = await fmeaAccess(db, actor, input.fmeaId, true);
  if (source.type !== "pfmea") throw new ServiceError("pfmea_required", 400);
  const value = input.text.trim();
  if (!value || value.length > 2000) throw new ServiceError("fmea_control_text_invalid", 400);
  const table = input.sourceKind === "mode" ? fmeaFailureModes : fmeaCauses;
  const column = input.controlKind === "prevention" ? "preventionControl" : "detectionControl";
  await owned(db, actor, input.fmeaId, table, input.sourceId);
  await audited(
    db,
    actor,
    "fmea.control.updated",
    "fmea_control",
    input.sourceId,
    {
      fmeaId: input.fmeaId,
      sourceKind: input.sourceKind,
      controlKind: input.controlKind,
      text: value,
    },
    async (tx) => {
      if (input.sourceKind === "mode") {
        await tx
          .update(fmeaFailureModes)
          .set({ [column]: value })
          .where(
            and(
              eq(fmeaFailureModes.id, input.sourceId),
              eq(fmeaFailureModes.tenantId, actor.tenantId),
              eq(fmeaFailureModes.fmeaId, input.fmeaId),
            ),
          );
      } else {
        await tx
          .update(fmeaCauses)
          .set({ [column]: value })
          .where(
            and(
              eq(fmeaCauses.id, input.sourceId),
              eq(fmeaCauses.tenantId, actor.tenantId),
              eq(fmeaCauses.fmeaId, input.fmeaId),
            ),
          );
      }
    },
  );
}

export async function listFmeaChains(db: DbExecutor, actor: Actor, fmeaId: string) {
  const fmea = await fmeaAccess(db, actor, fmeaId);
  const profile = fmea.ratingProfileId ? await profileFor(db, actor, fmea.ratingProfileId) : null;
  const chains = await db
    .select()
    .from(fmeaFailureChains)
    .where(
      and(eq(fmeaFailureChains.fmeaId, fmeaId), eq(fmeaFailureChains.tenantId, actor.tenantId)),
    );
  const modes = await db
    .select()
    .from(fmeaFailureModes)
    .where(and(eq(fmeaFailureModes.fmeaId, fmeaId), eq(fmeaFailureModes.tenantId, actor.tenantId)));
  const causes = await db
    .select()
    .from(fmeaCauses)
    .where(and(eq(fmeaCauses.fmeaId, fmeaId), eq(fmeaCauses.tenantId, actor.tenantId)));
  return chains.map((chain) => ({
    ...chain,
    modes: modes
      .filter((mode) => mode.failureChainId === chain.id)
      .map((mode) => ({
        ...mode,
        causes: causes
          .filter((cause) => cause.failureModeId === mode.id)
          .map((cause) => ({
            ...cause,
            rating:
              cause.severity === null || !profile
                ? null
                : calculateFmeaRating(
                    {
                      severity: cause.severity,
                      occurrence: cause.occurrence,
                      detection: cause.detection,
                    },
                    profile,
                  ),
          })),
      })),
  }));
}

export async function listFmeaActions(db: DbExecutor, actor: Actor, fmeaId: string, asOf: string) {
  await fmeaAccess(db, actor, fmeaId);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(asOf) || !Number.isFinite(Date.parse(asOf))) {
    throw new ServiceError("invalid_fmea_date", 400);
  }
  const rows = await db
    .select()
    .from(fmeaActions)
    .where(and(eq(fmeaActions.tenantId, actor.tenantId), eq(fmeaActions.fmeaId, fmeaId)))
    .orderBy(asc(fmeaActions.dueDate));
  return rows.map((row) => ({
    ...row,
    overdue: row.dueDate < asOf && row.status !== "completed" && row.status !== "cancelled",
  }));
}

export async function listFmeaActionOwners(db: DbExecutor, actor: Actor, fmeaId: string) {
  const fmea = await fmeaAccess(db, actor, fmeaId);
  const project = await projectAccess(db, actor, fmea.projectId);
  return db
    .selectDistinct({ id: users.id, label: users.displayName })
    .from(users)
    .innerJoin(memberships, eq(memberships.userId, users.id))
    .innerJoin(projectTeamMembers, eq(projectTeamMembers.membershipId, memberships.id))
    .where(
      and(
        eq(users.isActive, true),
        eq(memberships.tenantId, actor.tenantId),
        eq(memberships.status, "active"),
        eq(memberships.scopeEnabled, true),
        eq(memberships.industrialAccess, true),
        or(
          isNull(memberships.siteId),
          project.siteId ? eq(memberships.siteId, project.siteId) : undefined,
        ),
        eq(projectTeamMembers.tenantId, actor.tenantId),
        eq(projectTeamMembers.projectId, project.id),
      ),
    )
    .orderBy(asc(users.displayName));
}

export async function addFmeaAction(
  db: DbExecutor,
  actor: Actor,
  input: {
    fmeaId: string;
    causeId: string;
    description: string;
    ownerUserId: string;
    dueDate: string;
    actionType: "prevention" | "detection" | "both";
  },
) {
  const fmea = await fmeaAccess(db, actor, input.fmeaId, true);
  await owned(db, actor, input.fmeaId, fmeaCauses, input.causeId);
  const owner = (await listFmeaActionOwners(db, actor, fmea.id)).some(
    ({ id }) => id === input.ownerUserId,
  );
  if (!owner) throw new ServiceError("invalid_fmea_owner", 400);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.dueDate) || !Number.isFinite(Date.parse(input.dueDate))) {
    throw new ServiceError("invalid_fmea_date", 400);
  }
  const id = randomUUID();
  await audited(
    db,
    actor,
    "fmea.action.created",
    "fmea_action",
    id,
    { fmeaId: input.fmeaId, causeId: input.causeId },
    async (tx) => {
      await tx.insert(fmeaActions).values({
        id,
        tenantId: actor.tenantId,
        fmeaId: input.fmeaId,
        causeId: input.causeId,
        description: input.description,
        actionType: input.actionType,
        ownerUserId: input.ownerUserId,
        dueDate: input.dueDate,
        createdByUserId: actor.userId,
      });
    },
  );
  return { id };
}

export async function setFmeaActionStatus(
  db: DbExecutor,
  actor: Actor,
  input: {
    fmeaId: string;
    actionId: string;
    status: "open" | "in_progress" | "completed" | "cancelled";
  },
) {
  await fmeaAccess(db, actor, input.fmeaId, true);
  await owned(db, actor, input.fmeaId, fmeaActions, input.actionId);
  await audited(
    db,
    actor,
    "fmea.action.status_changed",
    "fmea_action",
    input.actionId,
    { fmeaId: input.fmeaId, status: input.status },
    async (tx) => {
      await tx
        .update(fmeaActions)
        .set({ status: input.status, updatedAt: new Date() })
        .where(and(eq(fmeaActions.id, input.actionId), eq(fmeaActions.tenantId, actor.tenantId)));
    },
  );
}

export async function addFmeaActionEvidence(
  db: DbExecutor,
  actor: Actor,
  input: {
    fmeaId: string;
    actionId: string;
    attachmentId: string;
    description?: string;
  },
) {
  const fmea = await fmeaAccess(db, actor, input.fmeaId, true);
  await owned(db, actor, input.fmeaId, fmeaActions, input.actionId);
  const [attachment] = await db
    .select({ id: attachments.id })
    .from(attachments)
    .where(
      and(
        eq(attachments.id, input.attachmentId),
        eq(attachments.tenantId, actor.tenantId),
        eq(attachments.projectId, fmea.projectId),
        ...(fmea.productRevisionId
          ? [eq(attachments.productRevisionId, fmea.productRevisionId)]
          : []),
      ),
    )
    .limit(1);
  if (!attachment) throw new ServiceError("invalid_attachment", 400);
  const id = randomUUID();
  await audited(
    db,
    actor,
    "fmea.action.evidence_added",
    "fmea_action_evidence",
    id,
    { fmeaId: input.fmeaId, actionId: input.actionId },
    async (tx) => {
      await tx.insert(fmeaActionEvidence).values({
        id,
        tenantId: actor.tenantId,
        actionId: input.actionId,
        attachmentId: input.attachmentId,
        description: input.description ?? null,
        createdByUserId: actor.userId,
      });
    },
  );
  return { id };
}

export async function createFmeaLibrary(
  db: DbExecutor,
  actor: Actor,
  input: {
    code: string;
    name: string;
    processFamily?: string;
  },
) {
  assertPermission(actor, "fmea:manage");
  if (actor.role !== "admin_client") throw new ServiceError("forbidden", 403);
  const id = randomUUID();
  try {
    await audited(
      db,
      actor,
      "fmea.library.created",
      "fmea_library",
      id,
      { code: input.code },
      async (tx) => {
        await tx.insert(fmeaLibraries).values({
          id,
          tenantId: actor.tenantId,
          scope: "tenant",
          code: input.code,
          name: input.name,
          processFamily: input.processFamily?.trim() || null,
          createdByUserId: actor.userId,
        });
      },
    );
  } catch (error) {
    if (isUniqueViolation(error)) throw new ServiceError("fmea_library_duplicate", 409);
    throw error;
  }
  return { id };
}

export async function addFmeaLibraryItem(
  db: DbExecutor,
  actor: Actor,
  input: {
    libraryId: string;
    itemType: "failure_mode" | "cause";
    text: string;
  },
) {
  assertPermission(actor, "fmea:manage");
  if (actor.role !== "admin_client") throw new ServiceError("forbidden", 403);
  const [library] = await db
    .select({ id: fmeaLibraries.id })
    .from(fmeaLibraries)
    .where(and(eq(fmeaLibraries.id, input.libraryId), eq(fmeaLibraries.tenantId, actor.tenantId)))
    .limit(1);
  if (!library) throw new ServiceError("invalid_fmea_library", 404);
  const id = randomUUID();
  try {
    await audited(
      db,
      actor,
      "fmea.library.item_added",
      "fmea_library_item",
      id,
      { libraryId: library.id },
      async (tx) => {
        await tx.insert(fmeaLibraryItems).values({
          id,
          tenantId: actor.tenantId,
          libraryId: library.id,
          itemType: input.itemType,
          text: input.text,
          sequence: 1,
        });
      },
    );
  } catch (error) {
    if (isUniqueViolation(error)) throw new ServiceError("fmea_library_item_duplicate", 409);
    throw error;
  }
  return { id };
}

export async function listFmeaLibraries(db: DbExecutor, actor: Actor) {
  assertPermission(actor, "fmea:read");
  return db.select().from(fmeaLibraries).where(eq(fmeaLibraries.tenantId, actor.tenantId));
}

export async function listFmeaLibraryItems(db: DbExecutor, actor: Actor, libraryId: string) {
  assertPermission(actor, "fmea:read");
  const [library] = await db
    .select({ id: fmeaLibraries.id })
    .from(fmeaLibraries)
    .where(and(eq(fmeaLibraries.id, libraryId), eq(fmeaLibraries.tenantId, actor.tenantId)))
    .limit(1);
  if (!library) throw new ServiceError("invalid_fmea_library", 404);
  return db
    .select()
    .from(fmeaLibraryItems)
    .where(
      and(eq(fmeaLibraryItems.tenantId, actor.tenantId), eq(fmeaLibraryItems.libraryId, libraryId)),
    );
}
