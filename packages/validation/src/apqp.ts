import { z } from "zod";
import { referenceCodeSchema } from "./reference";

const entityName = z.string().trim().min(2, "reference_name_too_short").max(160, "name_too_long");
const comment = z.string().trim().min(1, "apqp_comment_required").max(2000, "description_too_long");
const dateValue = z.preprocess(
  (value) => (value === "" || value === undefined ? null : value),
  z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "apqp_invalid_date")
    .nullable(),
);

const templateDeliverable = z.object({
  code: referenceCodeSchema,
  title: entityName,
  description: z.string().trim().max(2000).optional(),
});
export const saveApqpTemplateSchema = z.object({
  code: referenceCodeSchema,
  name: entityName,
  description: z.string().trim().max(2000).optional(),
  version: z.coerce.number().int().min(1).max(9999),
  phases: z
    .array(
      z.object({
        name: entityName,
        deliverables: z
          .array(templateDeliverable)
          .min(1)
          .max(25)
          .refine((list) => new Set(list.map((item) => item.code)).size === list.length),
      }),
    )
    .length(5),
});

export const createApqpProjectSchema = z.object({
  code: referenceCodeSchema,
  name: entityName,
  siteId: z.string().uuid("invalid_site"),
  templateId: z.string().uuid("invalid_apqp_template"),
  teamMembershipIds: z.array(z.string().uuid("invalid_project_member")).max(40).default([]),
});

export const saveApqpProjectDraftSchema = createApqpProjectSchema
  .omit({ teamMembershipIds: true })
  .partial({ code: true, siteId: true, templateId: true })
  .extend({
    id: z.uuid().optional(),
    expectedRevision: z.coerce.number().int().positive().optional(),
    notes: z.string().trim().max(2000).default(""),
  })
  .refine((value) => Boolean(value.id) === Boolean(value.expectedRevision), {
    message: "apqp_draft_conflict",
  });

export const activateApqpProjectDraftSchema = z.object({
  id: z.uuid(),
  expectedRevision: z.coerce.number().int().positive(),
});

export const initializeApqpProjectSchema = z.object({
  projectId: z.string().uuid("invalid_project"),
  templateId: z.string().uuid("invalid_apqp_template"),
  teamMembershipIds: z.array(z.string().uuid("invalid_project_member")).max(40).default([]),
});

export const projectPhaseStatusSchema = z.object({
  projectId: z.string().uuid("invalid_project"),
  phaseId: z.string().uuid("invalid_project_phase"),
  status: z.enum(["in_progress", "complete"], { error: "invalid_project_phase_status" }),
  comment,
});

export const projectPhaseScheduleSchema = z.object({
  projectId: z.string().uuid("invalid_project"),
  phaseId: z.string().uuid("invalid_project_phase"),
  plannedStartDate: dateValue,
  dueDate: dateValue,
  comment,
});

export const projectDeliverableDependencySchema = z.object({
  projectId: z.uuid("invalid_project"),
  predecessorId: z.uuid("invalid_project_deliverable"),
  successorId: z.uuid("invalid_project_deliverable"),
  operation: z.enum(["add", "remove"]),
});

export const projectDeliverableUpdateSchema = z.object({
  projectId: z.string().uuid("invalid_project"),
  phaseId: z.string().uuid("invalid_project_phase"),
  deliverableId: z.string().uuid("invalid_project_deliverable"),
  status: z.enum(["pending", "in_progress", "complete", "blocked"], {
    error: "invalid_project_deliverable_status",
  }),
  assigneeMembershipId: z.preprocess(
    (value) => (value === "" || value === undefined ? null : value),
    z.string().uuid("invalid_project_member").nullable(),
  ),
  dueDate: dateValue,
  comment,
});

export const assignProjectMemberSchema = z.object({
  projectId: z.string().uuid("invalid_project"),
  membershipId: z.string().uuid("invalid_project_member"),
});

export const projectGateReviewSchema = z.object({
  projectId: z.string().uuid("invalid_project"),
  phaseId: z.string().uuid("invalid_project_phase"),
  decision: z.enum(["go", "go_with_conditions", "stop"], { error: "invalid_gate_decision" }),
  comment,
  confirmed: z.literal(true, "apqp_gate_confirmation_required"),
});

const riskCode = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,31}$/, "invalid_risk_code");
const riskTitle = z.string().trim().min(3, "reference_name_too_short").max(200, "name_too_long");
const riskText = z.preprocess(
  (value) => (value === "" || value === undefined ? null : value),
  z.string().trim().max(2000, "description_too_long").nullable(),
);
const optionalUserId = z.preprocess(
  (value) => (value === "" || value === undefined ? null : value),
  z.string().uuid("invalid_user").nullable(),
);
const riskScore = z.coerce
  .number()
  .int("invalid_risk_score")
  .min(1, "invalid_risk_score")
  .max(10, "invalid_risk_score");

export const riskRatingBandSchema = z.object({
  sequence: z.coerce.number().int().min(1).max(20),
  minScore: z.coerce.number().int().min(0).max(100),
  maxScore: z.coerce.number().int().min(0).max(100),
  label: z.string().trim().min(1, "risk_bands_invalid").max(80, "name_too_long"),
});

export const createRiskRatingProfileSchema = z.object({
  code: referenceCodeSchema,
  name: entityName,
  version: z.coerce.number().int().min(1).max(99).default(1),
  scaleMin: z.coerce.number().int().min(1).max(10),
  scaleMax: z.coerce.number().int().min(1).max(10),
  bands: z.array(riskRatingBandSchema).max(20).default([]),
});

export const createProjectRiskSchema = z.object({
  projectId: z.string().uuid("invalid_project"),
  profileId: z.string().uuid("invalid_risk_profile"),
  code: riskCode,
  title: riskTitle,
  description: riskText,
  category: riskText,
  probability: riskScore,
  severity: riskScore,
  ownerUserId: optionalUserId,
  dueDate: dateValue,
  mitigationPlan: riskText,
});

export const updateProjectRiskSchema = z.object({
  projectId: z.string().uuid("invalid_project"),
  riskId: z.string().uuid("invalid_risk"),
  title: riskTitle,
  description: riskText,
  category: riskText,
  probability: riskScore,
  severity: riskScore,
  status: z.enum(["open", "mitigating", "accepted", "closed"], {
    error: "invalid_risk_status",
  }),
  ownerUserId: optionalUserId,
  dueDate: dateValue,
  mitigationPlan: riskText,
  comment,
});

export const attachmentKindSchema = z.enum(["drawing", "bom", "other"], {
  error: "invalid_attachment_kind",
});

export const uploadAttachmentSchema = z.object({
  projectId: z.string().uuid("invalid_project"),
  productRevisionId: z.string().uuid("invalid_product_revision"),
  kind: attachmentKindSchema,
});

export const importBomSchema = z.object({
  projectId: z.string().uuid("invalid_project"),
  attachmentId: z.string().uuid("invalid_attachment"),
});

const fmeaCode = z
  .string()
  .trim()
  .min(1)
  .max(32)
  .regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,31}$/, "invalid_fmea_code");
const fmeaText = z.preprocess(
  (value) => (value === "" || value === undefined ? null : value),
  z.string().trim().max(2000).nullable(),
);
const fmeaScale = z.coerce.number().int().min(1).max(10);

export const fmeaRatingScaleSchema = z.object({
  parameter: z.enum(["severity", "occurrence", "detection"], { error: "fmea_invalid_parameter" }),
  level: z.coerce.number().int().min(1).max(10),
  label: z.string().trim().min(1).max(80),
  criteria: z.string().trim().max(2000).nullable().optional(),
});

export const fmeaApRuleSchema = z.object({
  severityMin: z.coerce.number().int().min(1).max(10),
  severityMax: z.coerce.number().int().min(1).max(10),
  occurrenceMin: z.coerce.number().int().min(1).max(10),
  occurrenceMax: z.coerce.number().int().min(1).max(10),
  detectionMin: z.coerce.number().int().min(1).max(10),
  detectionMax: z.coerce.number().int().min(1).max(10),
  actionPriority: z.enum(["high", "medium", "low"], { error: "fmea_invalid_action_priority" }),
});

export const createFmeaRatingProfileSchema = z.object({
  showRpn: z.boolean().optional(),
  code: fmeaCode,
  name: z.string().trim().min(2).max(160),
  version: z.coerce.number().int().min(1).max(99).default(1),
  scaleMin: z.coerce.number().int().min(1).max(10).default(1),
  scaleMax: z.coerce.number().int().min(1).max(10).default(10),
  scales: z.array(fmeaRatingScaleSchema).max(60).default([]),
  apRules: z.array(fmeaApRuleSchema).max(1000).default([]),
});

export const createFmeaSchema = z.object({
  processFamily: z.string().trim().min(1).max(160).optional(),
  projectId: z.string().uuid("invalid_project"),
  productRevisionId: z.string().uuid("invalid_product_revision").nullable().optional(),
  routingVersionId: z.uuid("fmea_routing_version_invalid").nullable().optional(),
  type: z.enum(["dfmea", "pfmea"], { error: "fmea_invalid_type" }).default("pfmea"),
  code: fmeaCode,
  name: z.string().trim().min(3).max(200),
  description: fmeaText,
  ratingProfileId: z.string().uuid("invalid_fmea_rating_profile").nullable().optional(),
});

export const updateFmeaSchema = z.object({
  projectId: z.string().uuid("invalid_project"),
  fmeaId: z.string().uuid("invalid_fmea"),
  name: z.string().trim().min(3).max(200).optional(),
  description: fmeaText,
  type: z.enum(["dfmea", "pfmea"], { error: "fmea_invalid_type" }).optional(),
  status: z
    .enum(["draft", "in_progress", "approved", "archived"], { error: "fmea_invalid_status" })
    .optional(),
  ratingProfileId: z.string().uuid("invalid_fmea_rating_profile").nullable().optional(),
});

export const createFmeaStructureNodeSchema = z.object({
  fmeaId: z.string().uuid("invalid_fmea"),
  parentId: z.string().uuid("invalid_fmea_structure_node").nullable().optional(),
  name: z.string().trim().min(1).max(200),
  description: fmeaText,
  isFunction: z.boolean().default(false).optional(),
  elementType: z.enum(["system", "subsystem", "component", "interface", "parameter"]).optional(),
});

export const createFmeaFunctionSchema = z.object({
  fmeaId: z.string().uuid("invalid_fmea"),
  structureNodeId: z.string().uuid("invalid_fmea_structure_node").nullable().optional(),
  functionText: z.string().trim().min(3).max(2000),
  requirement: fmeaText,
});

export const createFmeaFailureChainSchema = z.object({
  fmeaId: z.string().uuid("invalid_fmea"),
  functionId: z.string().uuid("invalid_fmea_function"),
  effect: z.string().trim().min(3).max(2000),
  severity: fmeaScale,
  classification: z.enum(["safety", "regulatory", "performance", "other"]).optional(),
});

export const createFmeaFailureModeSchema = z.object({
  fmeaId: z.string().uuid("invalid_fmea"),
  failureChainId: z.string().uuid("invalid_fmea_failure_chain"),
  modeText: z.string().trim().min(3).max(2000),
  preventionControl: fmeaText,
  occurrence: fmeaScale,
  detectionControl: fmeaText,
  detection: fmeaScale,
});

export const createFmeaCauseSchema = z.object({
  fmeaId: z.string().uuid("invalid_fmea"),
  failureModeId: z.string().uuid("invalid_fmea_failure_mode"),
  causeText: z.string().trim().min(3).max(2000),
  causeCategory: z
    .enum(["man", "machine", "material", "method", "environment", "measurement"])
    .optional(),
  processStepId: z.string().uuid("invalid_process_step").nullable().optional(),
  workElementId: z.string().uuid("invalid_work_element").nullable().optional(),
  preventionControl: fmeaText,
  occurrence: fmeaScale,
  detectionControl: fmeaText,
  detection: fmeaScale,
});

export const createFmeaActionSchema = z.object({
  fmeaId: z.string().uuid("invalid_fmea"),
  causeId: z.string().uuid("invalid_fmea_cause"),
  actionType: z.enum(["prevention", "detection", "both"], { error: "fmea_invalid_action_type" }),
  description: z.string().trim().min(3).max(2000),
  ownerUserId: z.string().uuid("invalid_user"),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "apqp_invalid_date"),
  priority: z.enum(["high", "medium", "low"], { error: "fmea_invalid_priority" }).default("medium"),
});

export const addFmeaActionEvidenceSchema = z.object({
  actionId: z.string().uuid("invalid_fmea_action"),
  attachmentId: z.string().uuid("invalid_attachment").nullable().optional(),
  description: fmeaText,
});

export const recoteFmeaCauseSchema = z.object({
  fmeaId: z.string().uuid("invalid_fmea"),
  causeId: z.string().uuid("invalid_fmea_cause"),
  severity: fmeaScale,
  occurrence: fmeaScale,
  detection: fmeaScale,
  actionId: z.string().uuid("invalid_fmea_action").nullable().optional(),
  comment: z.string().trim().min(1).max(2000),
});

export const createFmeaLibrarySchema = z.object({
  code: fmeaCode,
  name: z.string().trim().min(2).max(160),
  description: fmeaText,
  scope: z.enum(["tenant", "global"], { error: "fmea_invalid_scope" }).default("tenant"),
  processFamily: z.string().trim().max(160).nullable().optional(),
});

export const addFmeaLibraryItemSchema = z.object({
  libraryId: z.string().uuid("invalid_fmea_library"),
  itemType: z.enum(["failure_mode", "cause", "prevention_control", "detection_control"], {
    error: "fmea_invalid_item_type",
  }),
  text: z.string().trim().min(3).max(2000),
  category: z.string().trim().max(160).nullable().optional(),
  metadata: z.record(z.string(), z.unknown()).nullable().optional(),
});

export type CreateApqpProjectInput = z.infer<typeof createApqpProjectSchema>;
export type CreateFmeaRatingProfileInput = z.infer<typeof createFmeaRatingProfileSchema>;
export type CreateFmeaInput = z.infer<typeof createFmeaSchema>;
export type UpdateFmeaInput = z.infer<typeof updateFmeaSchema>;
export type CreateFmeaStructureNodeInput = z.infer<typeof createFmeaStructureNodeSchema>;
export type CreateFmeaFunctionInput = z.infer<typeof createFmeaFunctionSchema>;
export type CreateFmeaFailureChainInput = z.infer<typeof createFmeaFailureChainSchema>;
export type CreateFmeaFailureModeInput = z.infer<typeof createFmeaFailureModeSchema>;
export type CreateFmeaCauseInput = z.infer<typeof createFmeaCauseSchema>;
export type CreateFmeaActionInput = z.infer<typeof createFmeaActionSchema>;
export type AddFmeaActionEvidenceInput = z.infer<typeof addFmeaActionEvidenceSchema>;
export type RecoteFmeaCauseInput = z.infer<typeof recoteFmeaCauseSchema>;
export type CreateFmeaLibraryInput = z.infer<typeof createFmeaLibrarySchema>;
export type AddFmeaLibraryItemInput = z.infer<typeof addFmeaLibraryItemSchema>;
export type InitializeApqpProjectInput = z.infer<typeof initializeApqpProjectSchema>;
export type ProjectPhaseStatusInput = z.infer<typeof projectPhaseStatusSchema>;
export type ProjectPhaseScheduleInput = z.infer<typeof projectPhaseScheduleSchema>;
export type ProjectDeliverableUpdateInput = z.infer<typeof projectDeliverableUpdateSchema>;
export type ProjectGateReviewInput = z.infer<typeof projectGateReviewSchema>;
export type AssignProjectMemberInput = z.infer<typeof assignProjectMemberSchema>;
export type RiskRatingBandInput = z.infer<typeof riskRatingBandSchema>;
export type CreateRiskRatingProfileInput = z.infer<typeof createRiskRatingProfileSchema>;
export type CreateProjectRiskInput = z.infer<typeof createProjectRiskSchema>;
export type UpdateProjectRiskInput = z.infer<typeof updateProjectRiskSchema>;
export type AttachmentKind = z.infer<typeof attachmentKindSchema>;
export type UploadAttachmentInput = z.infer<typeof uploadAttachmentSchema>;
export type ImportBomInput = z.infer<typeof importBomSchema>;
