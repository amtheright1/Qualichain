import { z } from "zod";
import { referenceCodeSchema } from "./reference";

const reason = z.string().trim().min(1).max(2000);
export const industrialDocumentUploadSchema = z.union([
  z.object({ documentId: z.uuid(), expectedVersion: z.coerce.number().int().positive(), reason }),
  z.object({
    code: referenceCodeSchema,
    title: z.string().trim().min(2).max(160),
    category: z.enum(["drawing", "instruction", "certificate", "requirement", "other"]),
    reason,
  }),
]);
export const industrialDocumentLinkSchema = z.object({
  versionId: z.uuid(),
  targetId: z.uuid(),
  type: z.enum(["product", "revision", "project", "step", "specification"]),
});
export const industrialDocumentDecisionSchema = z.object({
  versionId: z.uuid(),
  decision: z.enum(["submit", "approve", "withdraw"]),
  reason,
});
export const industrialMarkerSchema = z.object({
  versionId: z.uuid(),
  specificationId: z.uuid(),
  markerId: z.uuid().optional(),
  number: z.coerce.number().int().min(1).max(999),
  page: z.coerce.number().int().positive().max(500),
  x: z.coerce.number().min(0).max(100),
  y: z.coerce.number().min(0).max(100),
});
export const industrialMarkerRemoveSchema = z.object({ versionId: z.uuid(), markerId: z.uuid() });
