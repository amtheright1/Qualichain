import { describe, expect, it } from "vitest";
import { paginateIndustrialRows } from "./industrial-table-query";

describe("industrial catalogue filters", () => {
  it("combines accent-insensitive search, type, status, natural ordering and page boundaries", () => {
    const items = Array.from({ length: 25 }, (_, index) => ({
      search: "Étrier de faisceau",
      sort: `CAB-${index + 1}`,
      filter: index < 23 ? "assembly" : "component",
      status: index === 22 ? "archived" : "active",
    }));
    const result = paginateIndustrialRows(
      items,
      {
        q: "etrier",
        filter: "assembly",
        status: "active",
        sort: "desc",
        page: "2",
      },
      "fr",
      ["assembly", "component"],
    );
    expect(result).toMatchObject({ page: 2, pages: 3, total: 22 });
    expect(result.visibleRows.map((row) => row.sort)).toEqual([
      "CAB-12",
      "CAB-11",
      "CAB-10",
      "CAB-9",
      "CAB-8",
      "CAB-7",
      "CAB-6",
      "CAB-5",
      "CAB-4",
      "CAB-3",
    ]);
    expect(
      paginateIndustrialRows(items, { q: "missing", page: "50" }, "en", []).visibleRows,
    ).toEqual([]);
    expect(items[0]?.sort).toBe("CAB-1");
  });
});
