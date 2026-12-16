import type { industrialSavedViews } from "@qualichain/db/schema";

type SavedViewTable = typeof industrialSavedViews.$inferSelect.tableKind;
export type IndustrialView = Pick<
  typeof industrialSavedViews.$inferSelect,
  "id" | "name" | "filters"
>;

export function industrialViewUrl(kind: SavedViewTable, view: IndustrialView) {
  const path = {
    articles: "/reference/articles",
    specifications: "/reference/characteristics",
    routings: "/reference/routings",
  }[kind];
  const { q, sort, size, filter, status, columns, column } = view.filters;
  const query = new URLSearchParams({ q, sort, size, filter, status });
  if (columns) {
    query.set("columns", "1");
    for (const key of column) query.append("column", key);
  }
  return `${path}?${query}`;
}
