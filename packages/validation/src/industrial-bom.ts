import { z } from "zod";

export const industrialBomCreateSchema = z.object({
  revisionId: z.uuid(),
  previousId: z.uuid().optional(),
  reason: z.string().trim().min(1).max(2000),
});
export const industrialBomChangeSchema = z.object({
  bomId: z.uuid(),
  expectedVersion: z.coerce.number().int().min(0),
});
export const industrialBomLineSchema = industrialBomChangeSchema.extend({
  lineId: z.uuid().optional(),
  componentId: z.uuid(),
  componentRevisionId: z.uuid().optional(),
  childBomVersionId: z.uuid().optional(),
  position: z.coerce.number().int().min(1).max(10000),
  quantity: z
    .string()
    .trim()
    .regex(/^\d{1,12}(?:[.,]\d{1,6})?$/)
    .transform((value) => value.replace(",", "."))
    .refine((value) => Number(value) > 0),
  unit: z.string().trim().min(1).max(24),
});
export const industrialBomRemoveSchema = industrialBomChangeSchema.extend({ lineId: z.uuid() });
