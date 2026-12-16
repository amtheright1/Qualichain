import Link from "next/link";
import { notFound } from "next/navigation";
import { IndustrialForm, IndustrialPanel } from "@/components/industrial-form";
import { Badge, PageHeader } from "@/components/ui";
import { getLocale } from "@/lib/i18n";
import { industrialLabels } from "@/lib/industrial-reference-labels";
import type { ReferenceQuery } from "@/lib/reference-workspace";
import { hasOrganizationReferencePermission } from "@/server/industrial-reference";
import { industrialDirectory, listIndustrialRoutings } from "@/server/industrial-routing";
import { listIndustrialSavedViews } from "@/server/industrial-table-actions";
import { listProductRevisions, listProducts } from "@/server/reference-services";
import { requireRequestContext } from "@/server/session";
import { IndustrialTable, ReferenceBreadcrumb } from "../industrial-ui";

export default async function RoutingsPage({
  searchParams,
}: {
  searchParams: Promise<ReferenceQuery>;
}) {
  const { db, actor } = await requireRequestContext();
  if (!hasOrganizationReferencePermission(actor, "reference:read")) notFound();
  const locale = await getLocale(),
    tr = industrialLabels(locale),
    define = hasOrganizationReferencePermission(actor, "reference:define");
  const [routes, articles, revisions, directory, views] = await Promise.all([
    listIndustrialRoutings(db, actor),
    define ? listProducts(db, actor) : [],
    define ? listProductRevisions(db, actor) : [],
    define ? industrialDirectory(db, actor) : null,
    listIndustrialSavedViews(db, actor, "routings"),
  ]);
  return (
    <>
      <ReferenceBreadcrumb locale={locale} items={[{ label: tr("routings") }]} />
      <PageHeader
        title={tr("routings")}
        actions={
          define &&
          directory && (
            <IndustrialPanel title={tr("routingNew")} locale={locale}>
              <IndustrialForm
                locale={locale}
                operation="routingCreate"
                fields={[
                  {
                    name: "productId",
                    label: tr("articles"),
                    type: "select",
                    required: true,
                    options: articles
                      .filter((row) => row.status === "active")
                      .map((row) => ({ value: row.id, label: `${row.code} · ${row.name}` })),
                  },
                  {
                    name: "productRevisionId",
                    label: tr("revisions"),
                    type: "select",
                    options: revisions.map((row) => ({
                      value: row.id,
                      label: `${row.productCode} · ${row.revision}`,
                    })),
                  },
                  {
                    name: "siteId",
                    label: tr("site"),
                    type: "select",
                    required: true,
                    options: directory.sites
                      .filter((row) => row.status === "active")
                      .map((row) => ({ value: row.id, label: row.name })),
                  },
                  { name: "code", label: tr("code"), required: true },
                  { name: "name", label: tr("designation"), required: true },
                  { name: "reason", label: tr("reason"), required: true },
                ]}
              />
            </IndustrialPanel>
          )
        }
      />
      <IndustrialTable
        path="/reference/routings"
        locale={locale}
        query={await searchParams}
        columnSelector
        savedViews={{ kind: "routings", items: views }}
        columns={[
          { key: "code", label: tr("code") },
          { key: "name", label: tr("designation") },
          { key: "site", label: tr("site") },
          { key: "revision", label: tr("revisions") },
          { key: "status", label: tr("status") },
        ]}
        rows={routes.map((row) => ({
          id: row.version.id,
          sort: row.code,
          search: `${row.code} ${row.name} ${row.site} ${row.productCode}`,
          cells: {
            code: (
              <Link className="link" href={`/reference/routings/${row.version.id}`}>
                {row.code} · V{row.version.version}
              </Link>
            ),
            name: row.name,
            site: row.site,
            revision: `${row.productCode} · ${row.revision ?? "—"}`,
            status: <Badge>{tr(row.version.sealedAt ? "bomSealed" : "bomDraft")}</Badge>,
          },
        }))}
      />
    </>
  );
}
