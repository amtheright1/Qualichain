import Link from "next/link";
import type { ReactNode } from "react";
import { EmptyState } from "@/components/ui";
import type { Locale } from "@/lib/i18n/dictionaries";
import { industrialLabels } from "@/lib/industrial-reference-labels";
import { paginateIndustrialRows } from "@/lib/industrial-table-query";
import {
  type ReferenceQuery,
  type referenceWorkspace,
  refQuery,
  scopeKey,
} from "@/lib/reference-workspace";

export function ReferenceBreadcrumb({
  locale,
  items,
}: {
  locale: Locale;
  items: { label: string; href?: string }[];
}) {
  return (
    <nav className="industrial-crumbs" aria-label={locale === "fr" ? "Fil d’Ariane" : "Breadcrumb"}>
      <ol>
        <li>
          <Link href="/reference">{industrialLabels(locale)("reference")}</Link>
        </li>
        {items.map((item) => (
          <li key={item.label}>
            {item.href ? (
              <Link href={item.href}>{item.label}</Link>
            ) : (
              <span aria-current="page">{item.label}</span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

export function ReferenceScope({
  locale,
  path,
  work,
}: {
  locale: Locale;
  path: string;
  work: Awaited<ReturnType<typeof referenceWorkspace>>;
}) {
  const tr = industrialLabels(locale);
  if (!work.scopes.length) return null;
  return (
    <form action={path} className="industrial-toolbar">
      <label className="field">
        <span>{tr("scope")}</span>
        <select name="scope" defaultValue={work.scope ? scopeKey(work.scope) : ""}>
          {work.legacy && <option value="">{tr("all")}</option>}
          {work.scopes.map((scope) => (
            <option key={scopeKey(scope)} value={scopeKey(scope)}>
              {scope.siteName} · {scope.projectName ?? tr("siteScope")}
            </option>
          ))}
        </select>
      </label>
      <button className="btn btn-secondary" type="submit">
        {locale === "fr" ? "Afficher" : "Show"}
      </button>
    </form>
  );
}

type Column = { key: string; label: string };
type Row = {
  id: string;
  cells: Record<string, ReactNode>;
  search: string;
  sort: string;
  filter?: string;
  status?: string;
};

export function IndustrialTable({
  locale,
  query,
  path,
  scope,
  columns,
  rows,
  filters = [],
  columnSelector,
  statusFilter,
}: {
  locale: Locale;
  query: ReferenceQuery;
  path: string;
  scope?: string;
  columns: Column[];
  rows: Row[];
  filters?: { value: string; label: string }[];
  columnSelector?: boolean;
  statusFilter?: boolean;
}) {
  const tr = industrialLabels(locale);
  const { term, direction, filter, status, size, page, pages, total, visibleRows } =
    paginateIndustrialRows(
      rows,
      statusFilter ? query : { ...query, status: undefined },
      locale,
      filters.map((item) => item.value),
    );
  const selected = Array.isArray(query.column) ? query.column : [refQuery(query.column)];
  const visible =
    columnSelector && query.columns === "1"
      ? columns.filter((column, index) => index === 0 || selected.includes(column.key))
      : columns;
  function pageUrl(target: number) {
    const params = new URLSearchParams({
      q: term,
      filter,
      sort: direction,
      size: String(size),
      page: String(target),
    });
    if (status) params.set("status", status);
    if (scope) params.set("scope", scope);
    if (query.columns === "1" && columnSelector) {
      params.set("columns", "1");
      for (const value of visible.slice(1)) params.append("column", value.key);
    }
    return `${path}?${params.toString()}`;
  }
  return (
    <div className="stack industrial-table">
      <form action={path} className="industrial-toolbar">
        {scope && <input type="hidden" name="scope" value={scope} />}
        <label className="field industrial-search">
          <span>{tr("search")}</span>
          <input name="q" type="search" defaultValue={term} maxLength={160} />
        </label>
        {filters.length > 0 && (
          <label className="field">
            <span>{tr("type")}</span>
            <select name="filter" defaultValue={filter}>
              <option value="">{locale === "fr" ? "Tous" : "All"}</option>
              {filters.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
        )}
        {statusFilter && (
          <label className="field">
            <span>{tr("status")}</span>
            <select name="status" defaultValue={status}>
              <option value="">{locale === "fr" ? "Tous" : "All"}</option>
              <option value="active">{tr("active")}</option>
              <option value="archived">{tr("archived")}</option>
            </select>
          </label>
        )}
        <label className="field">
          <span>{tr("sort")}</span>
          <select name="sort" defaultValue={direction}>
            <option value="asc">A → Z</option>
            <option value="desc">Z → A</option>
          </select>
        </label>
        <label className="field">
          <span>{tr("pageSize")}</span>
          <select name="size" defaultValue={size}>
            {[10, 25, 50].map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </label>
        {columnSelector && (
          <details className="industrial-columns">
            <summary>{tr("columns")}</summary>
            <input type="hidden" name="columns" value="1" />
            {columns.slice(1).map((column) => (
              <label key={column.key}>
                <input
                  type="checkbox"
                  name="column"
                  value={column.key}
                  defaultChecked={visible.includes(column)}
                />
                {column.label}
              </label>
            ))}
          </details>
        )}
        <button className="btn btn-secondary" type="submit">
          {locale === "fr" ? "Appliquer" : "Apply"}
        </button>
      </form>
      {visibleRows.length ? (
        // biome-ignore lint/a11y/noNoninteractiveTabindex: focus supports keyboard scrolling of wide tables.
        <section className="table-wrap" tabIndex={0} aria-label={tr("columns")}>
          <table className="table">
            <thead>
              <tr>
                {visible.map((column) => (
                  <th scope="col" key={column.key}>
                    {column.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visibleRows.map((row) => (
                <tr key={row.id}>
                  {visible.map((column) => (
                    <td key={column.key}>{row.cells[column.key]}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : (
        <EmptyState title={tr("noRows")} />
      )}
      <nav className="industrial-pager" aria-label={tr("pageSize")}>
        <span>
          {total} · {page} / {pages}
        </span>
        {page > 1 && (
          <Link className="btn btn-secondary" href={pageUrl(page - 1)}>
            {tr("previous")}
          </Link>
        )}
        {page < pages && (
          <Link className="btn btn-secondary" href={pageUrl(page + 1)}>
            {tr("next")}
          </Link>
        )}
      </nav>
    </div>
  );
}
