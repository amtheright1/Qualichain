import { z } from "zod";

export const exchangeCategory = z.enum(["article", "customer", "supplier"]);
export type ExchangeCategory = z.infer<typeof exchangeCategory>;

export const industrialImportPreviewSchema = z.object({
  category: exchangeCategory,
  sheet: z.string().max(31).optional(),
  mapping: z.string().max(220).optional(),
  update: z.boolean().default(false),
});

export const industrialImportConfirmationSchema = z.object({
  id: z.uuid(),
  numbers: z.array(z.coerce.number().int().min(2).max(251)).min(1).max(250),
});
