import { z } from "zod";

export const industrialTableKind = z.enum(["articles", "specifications", "routings"]);
export const industrialTableFilters = z.object({
  q: z.string().trim().max(160).default(""),
  sort: z.enum(["asc", "desc"]).default("asc"),
  size: z.enum(["10", "25", "50"]).default("10"),
  filter: z
    .string()
    .regex(/^[a-z_]*$/)
    .max(32)
    .default(""),
  status: z.enum(["", "active", "archived"]).default(""),
  columns: z.boolean().default(false),
  column: z
    .array(
      z
        .string()
        .regex(/^[a-z_]+$/)
        .max(32),
    )
    .max(12)
    .default([]),
});

export const industrialSavedViewSchema = z.object({
  tableKind: industrialTableKind,
  name: z.string().trim().min(2).max(60),
  filters: industrialTableFilters,
});

export const industrialSavedViewRemovalSchema = z.object({
  tableKind: industrialTableKind,
  id: z.uuid(),
});

export const industrialBulkArticleSchema = z.object({
  itemType: z.enum(["finished", "assembly", "component", "raw_material", "intermediate"]),
  reason: z.string().trim().min(1).max(500),
  articles: z
    .array(z.object({ id: z.uuid(), revision: z.iso.datetime() }))
    .min(1)
    .max(50)
    .refine((rows) => new Set(rows.map((row) => row.id)).size === rows.length),
});
