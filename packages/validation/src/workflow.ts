import { z } from "zod";

const workflowComment = z
  .string()
  .trim()
  .min(1, "workflow_comment_required")
  .max(2000, "description_too_long");

export const productRevisionWorkflowActionSchema = z.object({
  productRevisionId: z.string().uuid("invalid_product_revision"),
  comment: workflowComment,
});

export const approveProductRevisionSchema = productRevisionWorkflowActionSchema.extend({
  confirmed: z.literal(true, "workflow_approval_confirmation_required"),
});

export const updateProductRevisionDraftSchema = productRevisionWorkflowActionSchema.extend({
  label: z.string().trim().max(160, "name_too_long").nullable(),
});

export type UpdateProductRevisionDraftInput = z.infer<typeof updateProductRevisionDraftSchema>;
export type ProductRevisionWorkflowActionInput = z.infer<
  typeof productRevisionWorkflowActionSchema
>;
export type ApproveProductRevisionInput = z.infer<typeof approveProductRevisionSchema>;
