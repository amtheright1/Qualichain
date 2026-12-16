type Query = Record<string, string | string[] | undefined>;

export function paginateIndustrialRows<
  T extends { search: string; sort: string; filter?: string; status?: string },
>(rows: T[], query: Query, locale: string, availableFilters: readonly string[]) {
  const term = typeof query.q === "string" ? query.q.trim().slice(0, 160) : "";
  const direction = query.sort === "desc" ? "desc" : "asc";
  const filter =
    typeof query.filter === "string" && availableFilters.includes(query.filter) ? query.filter : "";
  const status = query.status === "active" || query.status === "archived" ? query.status : "";
  const size = query.size === "25" ? 25 : query.size === "50" ? 50 : 10;
  const normalize = (input: string) =>
    input
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .toLocaleLowerCase(locale);
  const needle = normalize(term);
  const matched = rows.filter(
    (row) =>
      (!filter || row.filter === filter) &&
      (!status || row.status === status) &&
      (!needle || normalize(row.search).includes(needle)),
  );
  matched.sort(
    (a, b) =>
      (direction === "asc" ? 1 : -1) * a.sort.localeCompare(b.sort, locale, { numeric: true }),
  );
  const pages = Math.max(1, Math.ceil(matched.length / size));
  const page = Math.max(
    1,
    Math.min(pages, Number.parseInt(typeof query.page === "string" ? query.page : "", 10) || 1),
  );
  return {
    term,
    filter,
    status,
    direction,
    size,
    page,
    pages,
    total: matched.length,
    visibleRows: matched.slice((page - 1) * size, page * size),
  };
}
