import { z } from "zod";

export const versionProcessSpecificationSchema = z.object({
  sourceSpecificationId: z.uuid(),
  expectedVersion: z.coerce.number().int().min(0),
  changeReason: z.string().trim().min(1).max(2000),
});

import { referenceCodeSchema } from "./reference";

const decimal = z
  .string()
  .trim()
  .regex(/^-?\d{1,9}(?:[.,]\d{1,9})?$/)
  .transform((value) => value.replace(",", "."));
export const industrialUnitSchema = z.object({
  code: referenceCodeSchema,
  symbol: z.string().trim().min(1).max(24),
  dimension: referenceCodeSchema,
  scaleToBase: decimal.refine((value) => Number(value) > 0),
});
export const industrialUnitConversionSchema = z.object({
  fromId: z.uuid(),
  toId: z.uuid(),
  value: decimal,
});
export const industrialInfluenceSchema = z.object({
  processIdentityId: z.uuid(),
  productIdentityId: z.uuid(),
  reason: z.string().trim().min(1).max(2000),
});
