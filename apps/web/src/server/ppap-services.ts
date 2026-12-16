import { randomUUID } from "node:crypto";
import {
  attachments,
  characteristics,
  controlPlanRevisions,
  controlPlans,
  fmeas,
  msaInstruments,
  msaStudies,
  msaStudyReviews,
  type PpapItemStatus,
  type PpapSourceKind,
  type PpapSubmissionStatus,
  ppapClientProfiles,
  ppapElementRequirements,
  ppapLevelRequirements,
  ppapLevelRules,
  ppapPsw,
  ppapSubmissionItems,
  ppapSubmissions,
  productRevisionContexts,
  productRevisions,
  products,
  projectDeliverables,
  projectGateReviews,
  projectPhases,
  spcCapabilityStudies,
} from "@qualichain/db/schema";
import type { Permission } from "@qualichain/domain";
import { and, asc, desc, eq, exists, getTableColumns, or } from "drizzle-orm";
import { assertProjectModulePermission } from "./apqp-services";
import { checkRule, pinRule } from "./customer-rules";
import { applicableRevision, evidenceProject } from "./evidence-project";
import { listApprovedProjectReferenceRevisions } from "./industrial-reference";
import {
  type Actor,
  assertPermission,
  type DbExecutor,
  isUniqueViolation,
  recordAudit,
  ServiceError,
} from "./services";

export const PPAP_LEVELS = [1, 2, 3, 4, 5] as const;
export const PPAP_SOURCE_KINDS = [
  "product_revision",
  "apqp_deliverable",
  "apqp_gate_review",
  "fmea_dfmea",
  "fmea_pfmea",
  "control_plan",
  "msa_study",
  "spc_capability",
  "attachment",
  "psw",
  "manual",
] as const satisfies readonly PpapSourceKind[];

const PPAP_DEMO_PROVENANCE =
  "DÉMO — éléments, niveaux et matrice non normatifs ; référentiel PPAP/client à fournir et valider.";

export type PpapElementInput = {
  code: string;
  label: string;
  sequence: number;
  sourceKind: PpapSourceKind;
  sourceSelector?: string | null;
};

export type PpapLevelInput = {
  level: number;
  label: string;
  requiredElementCodes: string[];
};

type ElementRow = typeof ppapElementRequirements.$inferSelect;
type LevelRuleRow = typeof ppapLevelRules.$inferSelect;
type ProfileRow = typeof ppapClientProfiles.$inferSelect;
type SubmissionRow = typeof ppapSubmissions.$inferSelect;
type ItemRow = typeof ppapSubmissionItems.$inferSelect;
type RevisionContext = {
  projectId: string;
  siteId: string | null;
  revisionId: string;
  revisionLabel: string;
  productCode: string;
  submissionStatus: PpapSubmissionStatus;
};

type SourceResolution = {
  status: PpapItemStatus;
  sourceKind: PpapSourceKind;
  sourceEntityId: string | null;
  sourceVersion: string | null;
  sourceLabel: string | null;
  note: string | null;
};

function text(value: string | null | undefined, field: string): string {
  const trimmed = value?.trim();
  if (!trimmed) throw new ServiceError(`ppap_${field}_required`, 400);
  return trimmed;
}

function missing(sourceKind: PpapSourceKind, note: string | null = null): SourceResolution {
  return {
    status: "missing",
    sourceKind,
    sourceEntityId: null,
    sourceVersion: null,
    sourceLabel: null,
    note,
  };
}

function sourceKindIsValid(value: string): value is PpapSourceKind {
  return (PPAP_SOURCE_KINDS as readonly string[]).includes(value);
}

export async function createPpapProfile(
  db: DbExecutor,
  actor: Actor,
  input: {
    requirementId?: string;
    code: string;
    name: string;
    version: number;
    elements: PpapElementInput[];
    levels: PpapLevelInput[];
  },
): Promise<{
  profileId: string;
  elementIds: Record<string, string>;
  levelRuleIds: Record<number, string>;
}> {
  assertPermission(actor, "ppap:manage");
  const binding = await pinRule(db, actor, "ppap", input.requirementId);
  const code = text(input.code, "profile_code");
  const name = text(input.name, "profile_name");
  if (!Number.isInteger(input.version) || input.version < 1)
    throw new ServiceError("ppap_profile_version_invalid", 400);
  if (input.elements.length === 0) throw new ServiceError("ppap_elements_required", 400);
  if (input.elements.length > 100) throw new ServiceError("ppap_elements_limit", 400);
  if (input.levels.length === 0) throw new ServiceError("ppap_levels_required", 400);

  const elementCodes = new Set<string>();
  const sequences = new Set<number>();
  for (const element of input.elements) {
    const elementCode = text(element.code, "element_code");
    text(element.label, "element_label");
    if (!Number.isInteger(element.sequence) || element.sequence < 1)
      throw new ServiceError("ppap_element_sequence_invalid", 400);
    if (!sourceKindIsValid(element.sourceKind))
      throw new ServiceError("ppap_source_kind_invalid", 400);
    if (elementCodes.has(elementCode)) throw new ServiceError("ppap_element_code_duplicate", 400);
    if (sequences.has(element.sequence))
      throw new ServiceError("ppap_element_sequence_duplicate", 400);
    elementCodes.add(elementCode);
    sequences.add(element.sequence);
  }

  const levels = new Set<number>();
  for (const level of input.levels) {
    if (!Number.isInteger(level.level) || level.level < 1 || level.level > 5)
      throw new ServiceError("ppap_level_invalid", 400);
    if (levels.has(level.level)) throw new ServiceError("ppap_level_duplicate", 400);
    levels.add(level.level);
    text(level.label, "level_label");
    if (level.requiredElementCodes.length === 0)
      throw new ServiceError("ppap_level_requirements_required", 400);
    for (const required of level.requiredElementCodes) {
      if (!elementCodes.has(required))
        throw new ServiceError("ppap_level_requirement_unknown", 400);
    }
  }

  const profileId = randomUUID();
  const elementIds: Record<string, string> = {};
  const levelRuleIds: Record<number, string> = {};
  try {
    await db.transaction(async (tx) => {
      await tx.insert(ppapClientProfiles).values({
        ...binding,
        id: profileId,
        tenantId: actor.tenantId,
        code,
        name,
        version: input.version,
        demo: true,
        provenance: PPAP_DEMO_PROVENANCE,
        createdByUserId: actor.userId,
      });
      for (const element of input.elements) {
        const elementId = randomUUID();
        elementIds[element.code] = elementId;
        await tx.insert(ppapElementRequirements).values({
          id: elementId,
          tenantId: actor.tenantId,
          profileId,
          code: element.code.trim(),
          label: element.label.trim(),
          sequence: element.sequence,
          sourceKind: element.sourceKind,
          sourceSelector: element.sourceSelector?.trim() || null,
          demo: true,
        });
      }
      for (const level of input.levels) {
        const levelRuleId = randomUUID();
        levelRuleIds[level.level] = levelRuleId;
        await tx.insert(ppapLevelRules).values({
          id: levelRuleId,
          tenantId: actor.tenantId,
          profileId,
          level: level.level,
          label: level.label.trim(),
          demo: true,
          provenance: PPAP_DEMO_PROVENANCE,
          createdByUserId: actor.userId,
        });
        const requirementIds = [...new Set(level.requiredElementCodes)].map((elementCode) => {
          const requirementId = elementIds[elementCode];
          if (!requirementId) throw new ServiceError("ppap_level_requirement_unknown", 400);
          return requirementId;
        });
        await tx.insert(ppapLevelRequirements).values(
          requirementIds.map((requirementId) => ({
            id: randomUUID(),
            tenantId: actor.tenantId,
            levelRuleId,
            requirementId,
          })),
        );
      }
      await recordAudit(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        action: "ppap.profile.created",
        entityType: "ppap_client_profile",
        entityId: profileId,
        metadata: {
          ...binding,
          code,
          version: input.version,
          elements: input.elements.length,
          levels: input.levels.map((level) => level.level),
          demo: true,
        },
      });
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw new ServiceError("ppap_profile_exists", 409);
    throw error;
  }
  return { profileId, elementIds, levelRuleIds };
}

export async function listPpapProfiles(db: DbExecutor, actor: Actor, projectId?: string) {
  if (projectId) await assertProjectModulePermission(db, actor, projectId, "ppap:read");
  else assertPermission(actor, "ppap:read");
  return db
    .select()
    .from(ppapClientProfiles)
    .where(eq(ppapClientProfiles.tenantId, actor.tenantId))
    .orderBy(asc(ppapClientProfiles.code), desc(ppapClientProfiles.version));
}

async function loadProfileElements(
  db: DbExecutor,
  actor: Actor,
  profileId: string,
): Promise<{ profile: ProfileRow; elements: ElementRow[] }> {
  const [profile] = await db
    .select()
    .from(ppapClientProfiles)
    .where(
      and(eq(ppapClientProfiles.id, profileId), eq(ppapClientProfiles.tenantId, actor.tenantId)),
    )
    .limit(1);
  if (!profile) throw new ServiceError("invalid_ppap_profile", 404);
  const elements = await db
    .select()
    .from(ppapElementRequirements)
    .where(
      and(
        eq(ppapElementRequirements.tenantId, actor.tenantId),
        eq(ppapElementRequirements.profileId, profileId),
      ),
    )
    .orderBy(asc(ppapElementRequirements.sequence));
  if (elements.length === 0) throw new ServiceError("ppap_profile_elements_missing", 409);
  return { profile, elements };
}

async function loadLevelRule(
  db: DbExecutor,
  actor: Actor,
  profileId: string,
  level: number,
): Promise<LevelRuleRow> {
  const [levelRule] = await db
    .select()
    .from(ppapLevelRules)
    .where(
      and(
        eq(ppapLevelRules.tenantId, actor.tenantId),
        eq(ppapLevelRules.profileId, profileId),
        eq(ppapLevelRules.level, level),
      ),
    )
    .limit(1);
  if (!levelRule) throw new ServiceError("ppap_level_not_configured", 400);
  return levelRule;
}

async function loadRequiredRequirementIds(
  db: DbExecutor,
  actor: Actor,
  levelRuleId: string,
): Promise<Set<string>> {
  const rows = await db
    .select({ requirementId: ppapLevelRequirements.requirementId })
    .from(ppapLevelRequirements)
    .where(
      and(
        eq(ppapLevelRequirements.tenantId, actor.tenantId),
        eq(ppapLevelRequirements.levelRuleId, levelRuleId),
      ),
    );
  return new Set(rows.map((row) => row.requirementId));
}

async function submissionAccess(
  db: DbExecutor,
  actor: Actor,
  submissionId: string,
  permission: Permission,
  lock = false,
) {
  const query = db
    .select({
      submission: ppapSubmissions,
      profile: ppapClientProfiles,
      levelRule: ppapLevelRules,
    })
    .from(ppapSubmissions)
    .innerJoin(
      ppapClientProfiles,
      and(
        eq(ppapSubmissions.profileId, ppapClientProfiles.id),
        eq(ppapClientProfiles.tenantId, actor.tenantId),
      ),
    )
    .innerJoin(
      ppapLevelRules,
      and(
        eq(ppapSubmissions.levelRuleId, ppapLevelRules.id),
        eq(ppapLevelRules.tenantId, actor.tenantId),
      ),
    )
    .where(
      and(
        eq(ppapSubmissions.id, submissionId),
        eq(ppapSubmissions.tenantId, actor.tenantId),
        eq(ppapClientProfiles.tenantId, actor.tenantId),
        eq(ppapLevelRules.tenantId, actor.tenantId),
      ),
    )
    .limit(1);
  const [row] = await (lock ? query.for("update", { of: ppapSubmissions }) : query);
  if (!row) throw new ServiceError("invalid_ppap_submission", 404);
  const project = await assertProjectModulePermission(
    db,
    actor,
    row.submission.projectId,
    permission,
  );
  return { ...row, project };
}

async function loadApprovedRevision(
  db: DbExecutor,
  actor: Actor,
  project: { id: string; siteId: string | null },
  revisionId: string,
  creating = false,
): Promise<Pick<RevisionContext, "revisionId" | "revisionLabel" | "productCode" | "siteId">> {
  const attached = project.siteId
    ? exists(
        db
          .select({ id: productRevisionContexts.id })
          .from(productRevisionContexts)
          .where(
            and(
              eq(productRevisionContexts.tenantId, actor.tenantId),
              eq(productRevisionContexts.productRevisionId, productRevisions.id),
              eq(productRevisionContexts.productId, products.id),
              eq(productRevisionContexts.siteId, project.siteId),
              eq(productRevisionContexts.projectId, project.id),
              eq(productRevisionContexts.origin, "explicit"),
            ),
          ),
      )
    : undefined;
  const [row] = await db
    .select({
      revision: productRevisions,
      product: products,
    })
    .from(productRevisions)
    .innerJoin(
      products,
      and(eq(productRevisions.productId, products.id), eq(products.tenantId, actor.tenantId)),
    )
    .where(
      and(
        eq(productRevisions.id, revisionId),
        eq(productRevisions.tenantId, actor.tenantId),
        or(eq(productRevisions.projectId, project.id), attached),
      ),
    )
    .limit(1);
  if (!row) throw new ServiceError("invalid_ppap_product_revision", 404);
  if (creating && row.revision.projectId !== project.id) {
    const reusable = await listApprovedProjectReferenceRevisions(db, actor, {
      projectId: project.id,
      siteId: project.siteId,
    });
    if (!reusable.some((item) => item.id === revisionId))
      throw new ServiceError("invalid_ppap_product_revision", 404);
  }
  if (!(await applicableRevision(db, actor, project, revisionId)))
    throw new ServiceError("revision_not_applicable", 409);
  if (row.revision.status !== "approved")
    throw new ServiceError("ppap_product_revision_approved_required", 409);
  return {
    revisionId: row.revision.id,
    revisionLabel: row.revision.revision,
    productCode: row.product.code,
    siteId: project.siteId,
  };
}

function readyStatus(
  elements: ElementRow[],
  itemsByRequirement: Map<string, ItemRow>,
  requiredIds: Set<string>,
): PpapSubmissionStatus {
  const incomplete = elements.some((element) => {
    if (!requiredIds.has(element.id) || element.sourceKind === "psw") return false;
    return itemsByRequirement.get(element.id)?.status !== "available";
  });
  return incomplete ? "draft" : "ready";
}

async function resolveSource(
  db: DbExecutor,
  actor: Actor,
  submissionId: string,
  context: RevisionContext,
  element: ElementRow,
  previousSourceId?: string | null,
): Promise<SourceResolution> {
  const selector = element.sourceSelector?.trim() || null;
  switch (element.sourceKind) {
    case "product_revision":
      return {
        status: "available",
        sourceKind: element.sourceKind,
        sourceEntityId: context.revisionId,
        sourceVersion: context.revisionLabel,
        sourceLabel: `${context.productCode} / ${context.revisionLabel}`,
        note: null,
      };

    case "apqp_deliverable": {
      const [deliverable] = await db
        .select()
        .from(projectDeliverables)
        .where(
          and(
            eq(projectDeliverables.tenantId, actor.tenantId),
            eq(projectDeliverables.projectId, context.projectId),
            selector ? eq(projectDeliverables.code, selector) : undefined,
          ),
        )
        .orderBy(asc(projectDeliverables.code))
        .limit(1);
      if (!deliverable) return missing(element.sourceKind, "Aucun livrable APQP correspondant.");
      return {
        status:
          deliverable.status === "complete"
            ? "available"
            : deliverable.status === "blocked"
              ? "rejected"
              : "draft",
        sourceKind: element.sourceKind,
        sourceEntityId: deliverable.id,
        sourceVersion: deliverable.status,
        sourceLabel: `${deliverable.code} · ${deliverable.title}`,
        note: null,
      };
    }

    case "apqp_gate_review": {
      const sequence = selector ? Number.parseInt(selector, 10) : null;
      const [gate] = await db
        .select({ review: projectGateReviews, phase: projectPhases })
        .from(projectGateReviews)
        .innerJoin(
          projectPhases,
          and(
            eq(projectGateReviews.phaseId, projectPhases.id),
            eq(projectPhases.tenantId, actor.tenantId),
          ),
        )
        .where(
          and(
            eq(projectGateReviews.tenantId, actor.tenantId),
            eq(projectGateReviews.projectId, context.projectId),
            sequence !== null && Number.isFinite(sequence)
              ? eq(projectPhases.sequence, sequence)
              : undefined,
          ),
        )
        .orderBy(desc(projectGateReviews.reviewedAt))
        .limit(1);
      if (!gate) return missing(element.sourceKind, "Aucune revue de jalon correspondante.");
      return {
        status:
          gate.review.decision === "go"
            ? "available"
            : gate.review.decision === "stop"
              ? "rejected"
              : "draft",
        sourceKind: element.sourceKind,
        sourceEntityId: gate.review.id,
        sourceVersion: gate.review.decision,
        sourceLabel: `${gate.phase.name} · ${gate.review.decision}`,
        note: null,
      };
    }

    case "fmea_dfmea":
    case "fmea_pfmea": {
      const type = element.sourceKind === "fmea_dfmea" ? "dfmea" : "pfmea";
      const rows = await db
        .select()
        .from(fmeas)
        .where(
          and(
            eq(fmeas.tenantId, actor.tenantId),
            eq(fmeas.projectId, context.projectId),
            eq(fmeas.productRevisionId, context.revisionId),
            eq(fmeas.type, type),
          ),
        )
        .orderBy(desc(fmeas.version));
      const fmea = rows.find((row) => row.status === "approved") ?? rows[0];
      if (!fmea)
        return missing(element.sourceKind, "Aucune AMDEC correspondante sur cette révision.");
      return {
        status:
          fmea.status === "approved"
            ? "available"
            : fmea.status === "withdrawn"
              ? "rejected"
              : "draft",
        sourceKind: element.sourceKind,
        sourceEntityId: fmea.id,
        sourceVersion: `v${fmea.version}`,
        sourceLabel: `${fmea.code} · v${fmea.version}`,
        note: null,
      };
    }

    case "control_plan": {
      const [row] = await db
        .select({ plan: controlPlans, revision: controlPlanRevisions })
        .from(controlPlanRevisions)
        .innerJoin(
          controlPlans,
          and(
            eq(controlPlanRevisions.planId, controlPlans.id),
            eq(controlPlans.tenantId, actor.tenantId),
          ),
        )
        .innerJoin(
          fmeas,
          and(
            eq(fmeas.tenantId, actor.tenantId),
            eq(fmeas.id, controlPlanRevisions.sourceFmeaId),
            eq(fmeas.projectId, context.projectId),
            eq(fmeas.productRevisionId, context.revisionId),
          ),
        )
        .where(
          and(
            eq(controlPlanRevisions.tenantId, actor.tenantId),
            eq(controlPlans.tenantId, actor.tenantId),
            eq(controlPlans.projectId, context.projectId),
          ),
        )
        .orderBy(desc(controlPlanRevisions.version), desc(controlPlanRevisions.createdAt))
        .limit(1);
      if (!row) return missing(element.sourceKind, "Aucun plan de surveillance correspondant.");
      return {
        // Publication PDS-04/05 is still closed: a draft plan is never treated as approved.
        status: "draft",
        sourceKind: element.sourceKind,
        sourceEntityId: row.revision.id,
        sourceVersion: `v${row.revision.version} · ${row.revision.status}`,
        sourceLabel: `${row.plan.code} · v${row.revision.version}`,
        note: "La revue web ne vaut pas publication au poste.",
      };
    }

    case "msa_study": {
      if (!context.siteId) return missing(element.sourceKind, "Aucun site associé au projet.");
      const [row] = await db
        .select({ study: msaStudies, instrument: msaInstruments, review: msaStudyReviews })
        .from(msaStudies)
        .innerJoin(
          characteristics,
          and(
            eq(msaStudies.characteristicId, characteristics.id),
            eq(characteristics.tenantId, actor.tenantId),
          ),
        )
        .innerJoin(
          msaInstruments,
          and(
            eq(msaStudies.instrumentId, msaInstruments.id),
            eq(msaInstruments.tenantId, actor.tenantId),
            eq(msaInstruments.siteId, context.siteId),
          ),
        )
        .leftJoin(
          msaStudyReviews,
          and(
            eq(msaStudyReviews.tenantId, actor.tenantId),
            eq(msaStudyReviews.studyId, msaStudies.id),
          ),
        )
        .where(
          and(
            eq(msaStudies.tenantId, actor.tenantId),
            eq(characteristics.productRevisionId, context.revisionId),
            eq(evidenceProject(msaStudies), context.projectId),
          ),
        )
        .orderBy(desc(msaStudies.createdAt))
        .limit(1);
      if (!row) return missing(element.sourceKind, "Aucune étude MSA liée à la révision.");
      return {
        status:
          row.review?.decision === "rejected" || row.study.acceptable === false
            ? "rejected"
            : row.study.acceptable === true && row.review?.decision === "approved"
              ? "available"
              : "draft",
        sourceKind: element.sourceKind,
        sourceEntityId: row.study.id,
        sourceVersion: row.study.kind,
        sourceLabel: `${row.instrument?.code ?? "Instrument"} · ${row.study.kind}`,
        note:
          row.review?.decision === "rejected"
            ? "Étude rejetée durant la revue qualité."
            : row.study.acceptable === null
              ? "Conclusion MSA non validée (aucun seuil client validé)."
              : row.study.acceptable === true && !row.review
                ? "Étude conforme aux seuils, en attente de revue qualité."
                : null,
      };
    }

    case "spc_capability": {
      if (!context.siteId) return missing(element.sourceKind, "Aucun site associé au projet.");
      const [row] = await db
        .select({ study: spcCapabilityStudies, characteristic: characteristics })
        .from(spcCapabilityStudies)
        .innerJoin(
          characteristics,
          and(
            eq(spcCapabilityStudies.characteristicId, characteristics.id),
            eq(characteristics.tenantId, actor.tenantId),
          ),
        )
        .innerJoin(
          msaInstruments,
          and(
            eq(spcCapabilityStudies.instrumentId, msaInstruments.id),
            eq(msaInstruments.tenantId, actor.tenantId),
            eq(msaInstruments.siteId, context.siteId),
          ),
        )
        .where(
          and(
            eq(spcCapabilityStudies.tenantId, actor.tenantId),
            eq(characteristics.productRevisionId, context.revisionId),
            eq(evidenceProject(spcCapabilityStudies), context.projectId),
          ),
        )
        .orderBy(desc(spcCapabilityStudies.createdAt))
        .limit(1);
      if (!row)
        return missing(element.sourceKind, "Aucune étude de capabilité liée à la révision.");
      return {
        // Capability results remain unvalidated: they are evidence, not an acceptance.
        status: "draft",
        sourceKind: element.sourceKind,
        sourceEntityId: row.study.id,
        sourceVersion: row.study.createdAt.toISOString(),
        sourceLabel: `${row.characteristic.code} · capabilité`,
        note: "Résultat SPC non validé (aucun seuil d'acceptation incorporé).",
      };
    }

    case "attachment":
    case "manual": {
      if (element.sourceKind === "manual" && !previousSourceId)
        return missing(
          element.sourceKind,
          "Sélectionnez un justificatif exact du projet et de la révision.",
        );
      const [attachment] = await db
        .select()
        .from(attachments)
        .where(
          and(
            eq(attachments.tenantId, actor.tenantId),
            eq(attachments.projectId, context.projectId),
            eq(attachments.productRevisionId, context.revisionId),
            element.sourceKind === "manual" && previousSourceId
              ? eq(attachments.id, previousSourceId)
              : selector
                ? eq(attachments.logicalName, selector)
                : undefined,
          ),
        )
        .orderBy(desc(attachments.version), desc(attachments.createdAt))
        .limit(1);
      if (!attachment)
        return missing(
          element.sourceKind,
          selector
            ? `Aucune pièce jointe "${selector}" sur cette révision.`
            : "Aucune pièce jointe sur cette révision.",
        );
      return {
        status: "available",
        sourceKind: element.sourceKind,
        sourceEntityId: attachment.id,
        sourceVersion: `v${attachment.version}`,
        sourceLabel: `${attachment.logicalName} · v${attachment.version}`,
        note: "Pièce jointe référencée ; aucun workflow d'approbation documentaire n'est appliqué.",
      };
    }

    case "psw": {
      const [psw] = await db
        .select()
        .from(ppapPsw)
        .where(and(eq(ppapPsw.tenantId, actor.tenantId), eq(ppapPsw.submissionId, submissionId)))
        .limit(1);
      return {
        status: psw ? "available" : "draft",
        sourceKind: element.sourceKind,
        sourceEntityId: psw?.id ?? null,
        sourceVersion: psw ? "signé" : null,
        sourceLabel: "PSW applicatif",
        note: "PSW applicatif sans valeur juridique ; il pointe sur la révision sélectionnée.",
      };
    }

    default:
      return missing("manual", "Source PPAP non prise en charge.");
  }
}

async function assembleInTx(
  db: DbExecutor,
  actor: Actor,
  submission: Pick<SubmissionRow, "id" | "tenantId" | "projectId" | "productRevisionId" | "status">,
  revision: Pick<RevisionContext, "revisionId" | "revisionLabel" | "productCode" | "siteId">,
  elements: ElementRow[],
  requiredIds: Set<string>,
): Promise<PpapSubmissionStatus> {
  const existing = await db
    .select()
    .from(ppapSubmissionItems)
    .where(
      and(
        eq(ppapSubmissionItems.tenantId, actor.tenantId),
        eq(ppapSubmissionItems.submissionId, submission.id),
      ),
    );
  const itemsByRequirement = new Map(existing.map((item) => [item.requirementId, item]));
  const context: RevisionContext = {
    projectId: submission.projectId,
    siteId: revision.siteId,
    revisionId: revision.revisionId,
    revisionLabel: revision.revisionLabel,
    productCode: revision.productCode,
    submissionStatus: submission.status,
  };

  for (const element of elements) {
    const item = itemsByRequirement.get(element.id);
    const resolution = await resolveSource(
      db,
      actor,
      submission.id,
      context,
      element,
      item?.sourceEntityId,
    );
    const values = {
      required: requiredIds.has(element.id),
      status: resolution.status,
      sourceKind: resolution.sourceKind,
      sourceEntityId: resolution.sourceEntityId,
      sourceVersion: resolution.sourceVersion,
      sourceLabel: resolution.sourceLabel,
      note: resolution.note,
      updatedAt: new Date(),
    };
    if (item) {
      await db
        .update(ppapSubmissionItems)
        .set(values)
        .where(
          and(
            eq(ppapSubmissionItems.id, item.id),
            eq(ppapSubmissionItems.tenantId, actor.tenantId),
            eq(ppapSubmissionItems.submissionId, submission.id),
          ),
        );
      itemsByRequirement.set(element.id, { ...item, ...values });
    } else {
      const itemId = randomUUID();
      await db.insert(ppapSubmissionItems).values({
        id: itemId,
        tenantId: actor.tenantId,
        submissionId: submission.id,
        requirementId: element.id,
        ...values,
      });
      itemsByRequirement.set(element.id, {
        id: itemId,
        tenantId: actor.tenantId,
        submissionId: submission.id,
        requirementId: element.id,
        ...values,
      });
    }
  }

  const status = readyStatus(elements, itemsByRequirement, requiredIds);
  await db
    .update(ppapSubmissions)
    .set({ status, updatedAt: new Date() })
    .where(
      and(eq(ppapSubmissions.id, submission.id), eq(ppapSubmissions.tenantId, actor.tenantId)),
    );
  return status;
}

export async function createPpapSubmission(
  db: DbExecutor,
  actor: Actor,
  input: {
    projectId: string;
    productRevisionId: string;
    profileId: string;
    level: number;
    code: string;
  },
): Promise<{ id: string }> {
  const project = await assertProjectModulePermission(db, actor, input.projectId, "ppap:manage");
  const { profile, elements } = await loadProfileElements(db, actor, input.profileId);
  const levelRule = await loadLevelRule(db, actor, input.profileId, input.level);
  const requiredIds = await loadRequiredRequirementIds(db, actor, levelRule.id);
  const code = text(input.code, "submission_code");
  const id = randomUUID();
  try {
    await db.transaction(async (tx) => {
      const revision = await loadApprovedRevision(
        tx,
        actor,
        project,
        input.productRevisionId,
        true,
      );
      await checkRule(tx, actor, profile.requirementId, revision.revisionId);
      await tx.insert(ppapSubmissions).values({
        id,
        tenantId: actor.tenantId,
        projectId: input.projectId,
        productRevisionId: revision.revisionId,
        profileId: input.profileId,
        levelRuleId: levelRule.id,
        code,
        level: levelRule.level,
        status: "draft",
        demo: true,
        createdByUserId: actor.userId,
      });
      const status = await assembleInTx(
        tx,
        actor,
        {
          id,
          tenantId: actor.tenantId,
          projectId: input.projectId,
          productRevisionId: revision.revisionId,
          status: "draft",
        },
        revision,
        elements,
        requiredIds,
      );
      await recordAudit(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        action: "ppap.submission.created",
        entityType: "ppap_submission",
        entityId: id,
        metadata: {
          projectId: input.projectId,
          productRevisionId: revision.revisionId,
          profileId: input.profileId,
          level: levelRule.level,
          status,
          elements: elements.length,
          demo: true,
        },
      });
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw new ServiceError("ppap_submission_exists", 409);
    throw error;
  }
  return { id };
}

export async function assemblePpapSubmission(db: DbExecutor, actor: Actor, submissionId: string) {
  await db.transaction(async (tx) => {
    const access = await submissionAccess(tx, actor, submissionId, "ppap:manage", true);
    if (access.submission.status === "psw_signed")
      throw new ServiceError("ppap_submission_signed_immutable", 409);
    const revision = await loadApprovedRevision(
      tx,
      actor,
      access.project,
      access.submission.productRevisionId,
    );
    await checkRule(tx, actor, access.profile.requirementId, revision.revisionId);
    const { elements } = await loadProfileElements(tx, actor, access.submission.profileId);
    const requiredIds = await loadRequiredRequirementIds(tx, actor, access.submission.levelRuleId);
    const status = await assembleInTx(
      tx,
      actor,
      access.submission,
      revision,
      elements,
      requiredIds,
    );
    await recordAudit(tx, {
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      action: "ppap.submission.assembled",
      entityType: "ppap_submission",
      entityId: submissionId,
      metadata: {
        status,
        required: requiredIds.size,
        elements: elements.length,
        demo: true,
      },
    });
  });
  return getPpapSubmission(db, actor, submissionId);
}

function manualAttachmentScope(actor: Actor, submission: SubmissionRow) {
  return and(
    eq(attachments.tenantId, actor.tenantId),
    eq(attachments.projectId, submission.projectId),
    eq(attachments.productRevisionId, submission.productRevisionId),
  );
}

export async function listPpapManualAttachments(
  db: DbExecutor,
  actor: Actor,
  submissionId: string,
) {
  const { submission } = await submissionAccess(db, actor, submissionId, "ppap:manage");
  if (submission.status === "psw_signed") return [];
  return db
    .select({ id: attachments.id, name: attachments.originalName, version: attachments.version })
    .from(attachments)
    .where(manualAttachmentScope(actor, submission))
    .orderBy(asc(attachments.originalName), desc(attachments.version));
}

export async function setPpapManualAttachment(
  db: DbExecutor,
  actor: Actor,
  input: {
    submissionId: string;
    itemId: string;
    attachmentId: string | null;
    reason: string;
  },
) {
  const reason = input.reason.trim();
  if (!reason || reason.length > 2000) throw new ServiceError("ppap_manual_reason_required", 400);
  await db.transaction(async (tx) => {
    const { submission, project } = await submissionAccess(
      tx,
      actor,
      input.submissionId,
      "ppap:manage",
      true,
    );
    if (submission.status === "psw_signed")
      throw new ServiceError("ppap_submission_signed_immutable", 409);
    const itemScope = and(
      eq(ppapSubmissionItems.tenantId, actor.tenantId),
      eq(ppapSubmissionItems.submissionId, submission.id),
      eq(ppapSubmissionItems.id, input.itemId),
      eq(ppapSubmissionItems.sourceKind, "manual"),
    );
    const [item] = await tx.select().from(ppapSubmissionItems).where(itemScope);
    if (!item) throw new ServiceError("ppap_invalid_manual_element", 404);
    const attachmentId = input.attachmentId;
    if (attachmentId) {
      const [file] = await tx
        .select({ id: attachments.id })
        .from(attachments)
        .where(and(manualAttachmentScope(actor, submission), eq(attachments.id, attachmentId)));
      if (!file) throw new ServiceError("ppap_invalid_manual_attachment", 404);
    }
    if (item.sourceEntityId === attachmentId) return;
    await tx.update(ppapSubmissionItems).set({ sourceEntityId: attachmentId }).where(itemScope);
    const revision = await loadApprovedRevision(tx, actor, project, submission.productRevisionId);
    const { elements } = await loadProfileElements(tx, actor, submission.profileId);
    const requiredIds = await loadRequiredRequirementIds(tx, actor, submission.levelRuleId);
    await assembleInTx(tx, actor, submission, revision, elements, requiredIds);
    await recordAudit(tx, {
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      action: "ppap.manual_attachment.changed",
      entityType: "ppap_submission_item",
      entityId: item.id,
      metadata: {
        submissionId: submission.id,
        previousAttachmentId: item.sourceEntityId,
        attachmentId,
        reason,
      },
    });
  });
}

export async function getPpapSubmission(db: DbExecutor, actor: Actor, submissionId: string) {
  const access = await submissionAccess(db, actor, submissionId, "ppap:read");
  const [revision] = await db
    .select({
      id: productRevisions.id,
      revision: productRevisions.revision,
      status: productRevisions.status,
      productCode: products.code,
      productName: products.name,
    })
    .from(productRevisions)
    .innerJoin(products, eq(productRevisions.productId, products.id))
    .where(
      and(
        eq(productRevisions.id, access.submission.productRevisionId),
        eq(productRevisions.tenantId, actor.tenantId),
        eq(products.tenantId, actor.tenantId),
      ),
    )
    .limit(1);

  const rows = await db
    .select({ item: ppapSubmissionItems, requirement: ppapElementRequirements })
    .from(ppapSubmissionItems)
    .innerJoin(
      ppapElementRequirements,
      and(
        eq(ppapSubmissionItems.requirementId, ppapElementRequirements.id),
        eq(ppapElementRequirements.tenantId, actor.tenantId),
      ),
    )
    .where(
      and(
        eq(ppapSubmissionItems.tenantId, actor.tenantId),
        eq(ppapSubmissionItems.submissionId, submissionId),
        eq(ppapElementRequirements.tenantId, actor.tenantId),
      ),
    )
    .orderBy(asc(ppapElementRequirements.sequence));

  const [psw] = await db
    .select()
    .from(ppapPsw)
    .where(and(eq(ppapPsw.tenantId, actor.tenantId), eq(ppapPsw.submissionId, submissionId)))
    .limit(1);

  const items = rows.map(({ item, requirement }) => ({
    ...item,
    requirementCode: requirement.code,
    requirementLabel: requirement.label,
    sequence: requirement.sequence,
    sourceSelector: requirement.sourceSelector,
  }));
  const summary = {
    total: items.length,
    required: items.filter((item) => item.required).length,
    available: items.filter((item) => item.status === "available").length,
    draft: items.filter((item) => item.status === "draft").length,
    missing: items.filter((item) => item.status === "missing").length,
    rejected: items.filter((item) => item.status === "rejected").length,
    ready: access.submission.status === "ready" || access.submission.status === "psw_signed",
  };

  return {
    submission: access.submission,
    siteId: access.project.siteId,
    industrialAdmissibility: "not_assessed" as const,
    profile: access.profile,
    levelRule: access.levelRule,
    revision: revision ?? null,
    items,
    summary,
    psw: psw ?? null,
    demo: true,
    normative: false,
    notice: "PPAP DÉMO — matrice, niveau et PSW applicatifs non normatifs, sans valeur juridique.",
  };
}

export async function listPpapSubmissions(db: DbExecutor, actor: Actor, projectId: string) {
  await assertProjectModulePermission(db, actor, projectId, "ppap:read");
  return db
    .select({
      ...getTableColumns(ppapSubmissions),
      productCode: products.code,
      revision: productRevisions.revision,
    })
    .from(ppapSubmissions)
    .leftJoin(
      productRevisions,
      and(
        eq(productRevisions.tenantId, ppapSubmissions.tenantId),
        eq(productRevisions.id, ppapSubmissions.productRevisionId),
      ),
    )
    .leftJoin(
      products,
      and(
        eq(products.tenantId, productRevisions.tenantId),
        eq(products.id, productRevisions.productId),
      ),
    )
    .where(
      and(eq(ppapSubmissions.tenantId, actor.tenantId), eq(ppapSubmissions.projectId, projectId)),
    )
    .orderBy(desc(ppapSubmissions.createdAt));
}

export async function signPpapPsw(
  db: DbExecutor,
  actor: Actor,
  input: {
    submissionId: string;
    statement: string;
    signatureIntent: string;
    confirmed?: boolean;
  },
) {
  assertPermission(actor, "ppap:sign");
  if (!input.confirmed) throw new ServiceError("ppap_signature_confirmation_required", 400);
  const statement = text(input.statement, "psw_statement");
  const signatureIntent = text(input.signatureIntent, "psw_signature_intent");

  return db.transaction(async (tx) => {
    const access = await submissionAccess(tx, actor, input.submissionId, "ppap:sign", true);
    if (access.submission.status === "psw_signed")
      throw new ServiceError("ppap_psw_already_signed", 409);
    const revision = await loadApprovedRevision(
      tx,
      actor,
      access.project,
      access.submission.productRevisionId,
    );
    await checkRule(tx, actor, access.profile.requirementId, revision.revisionId);
    const { elements } = await loadProfileElements(tx, actor, access.submission.profileId);
    const requiredIds = await loadRequiredRequirementIds(tx, actor, access.submission.levelRuleId);
    const status = await assembleInTx(
      tx,
      actor,
      access.submission,
      revision,
      elements,
      requiredIds,
    );
    if (status !== "ready") throw new ServiceError("ppap_required_items_incomplete", 409);

    const pswId = randomUUID();
    const signedAt = new Date();
    const pswRequirement = elements.find((element) => element.sourceKind === "psw");
    if (pswRequirement) {
      await tx
        .update(ppapSubmissionItems)
        .set({
          status: "available",
          sourceEntityId: pswId,
          sourceVersion: "signé",
          sourceLabel: "PSW applicatif",
          note: "PSW applicatif sans valeur juridique.",
          updatedAt: signedAt,
        })
        .where(
          and(
            eq(ppapSubmissionItems.tenantId, actor.tenantId),
            eq(ppapSubmissionItems.submissionId, input.submissionId),
            eq(ppapSubmissionItems.requirementId, pswRequirement.id),
          ),
        );
    }
    await tx
      .update(ppapSubmissions)
      .set({ status: "psw_signed", updatedAt: signedAt })
      .where(
        and(
          eq(ppapSubmissions.id, input.submissionId),
          eq(ppapSubmissions.tenantId, actor.tenantId),
        ),
      );
    await tx.insert(ppapPsw).values({
      id: pswId,
      tenantId: actor.tenantId,
      submissionId: input.submissionId,
      productRevisionId: access.submission.productRevisionId,
      level: access.submission.level,
      statement,
      signatureIntent,
      signedByUserId: actor.userId,
      signedByRole: actor.role,
      signedAt,
      demo: true,
    });
    await recordAudit(tx, {
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      action: "ppap.psw.signed",
      entityType: "ppap_psw",
      entityId: pswId,
      metadata: {
        requirementId: access.profile.requirementId,
        classificationIds: access.profile.classificationIds,
        profileId: access.profile.id,
        submissionId: input.submissionId,
        productRevisionId: access.submission.productRevisionId,
        level: access.submission.level,
        signatureIntent,
        demo: true,
      },
    });

    return getPpapSubmission(tx, actor, input.submissionId);
  });
}
