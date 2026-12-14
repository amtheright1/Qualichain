import { z } from "zod";

export const exchangeCategory = z.enum([
  "article",
  "customer",
  "supplier",
  "family",
  "unit",
  "resource",
  "bom",
]);
export type ExchangeCategory = z.infer<typeof exchangeCategory>;

export const industrialExchangeColumns = {
  article: ["code", "name", "description", "itemType"],
  customer: ["code", "name", "sector", "country", "externalReference"],
  supplier: ["code", "name", "sector", "country", "externalReference"],
  family: ["code", "name", "parentCode"],
  unit: ["code", "symbol", "dimension", "scaleToBase"],
  resource: ["code", "name", "siteCode", "kind", "details"],
  bom: [
    "parentCode",
    "parentRevision",
    "bomVersion",
    "position",
    "componentCode",
    "quantity",
    "unitCode",
    "componentRevision",
    "childBomVersion",
  ],
} as const satisfies Record<ExchangeCategory, readonly string[]>;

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
