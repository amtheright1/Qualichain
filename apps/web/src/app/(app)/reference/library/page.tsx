import Link from "next/link";
import { notFound } from "next/navigation";
import { IndustrialForm, IndustrialPanel } from "@/components/industrial-form";
import { PageHeader } from "@/components/ui";
import { getLocale } from "@/lib/i18n";
import { industrialLabels } from "@/lib/industrial-reference-labels";
import type { ReferenceQuery } from "@/lib/reference-workspace";
import { listIndustrialDocuments } from "@/server/industrial-documents";
import { hasOrganizationReferencePermission } from "@/server/industrial-reference";
import { actorHasPermission } from "@/server/services";
import { requireRequestContext } from "@/server/session";
import { IndustrialTable, ReferenceBreadcrumb } from "../industrial-ui";

const categories = ["drawing", "instruction", "certificate", "requirement", "other"] as const;
export default async function LibraryPage({
  searchParams,
}: {
  searchParams: Promise<ReferenceQuery>;
}) {
  const { db, actor } = await requireRequestContext();
  if (!hasOrganizationReferencePermission(actor, "reference:read")) notFound();
  const locale = await getLocale(),
    tr = industrialLabels(locale);
  const documents = await listIndustrialDocuments(db, actor);
  const options = categories.map((value) => ({ value, label: tr(value) }));
  return (
    <>
      <ReferenceBreadcrumb locale={locale} items={[{ label: tr("library") }]} />
      <PageHeader
        title={tr("library")}
        actions={
          <div className="industrial-toolbar">
            {actorHasPermission(actor, "apqp:read") && (
              <Link href="/reference/documents" className="btn btn-secondary">
                APQP
              </Link>
            )}
            {hasOrganizationReferencePermission(actor, "reference:define") && (
              <IndustrialPanel title={tr("uploadDocument")} locale={locale}>
                <IndustrialForm
                  operation="documentUpload"
                  locale={locale}
                  fields={[
                    { name: "code", label: tr("code"), required: true },
                    { name: "title", label: tr("designation"), required: true },
                    {
                      name: "category",
                      label: tr("category"),
                      type: "select",
                      options,
                      required: true,
                    },
                    {
                      name: "file",
                      label: tr("documentFile"),
                      type: "file",
                      required: true,
                      accept: ".pdf,.dxf,.dwg,.step,.stp,.xlsx,.docx,.png,.jpg,.jpeg,.txt,.csv",
                    },
                    { name: "reason", label: tr("reason"), type: "textarea", required: true },
                  ]}
                />
              </IndustrialPanel>
            )}
          </div>
        }
      />
      <IndustrialTable
        locale={locale}
        path="/reference/library"
        query={await searchParams}
        filters={options}
        columns={[
          { key: "code", label: tr("code") },
          { key: "title", label: tr("designation") },
          { key: "category", label: tr("category") },
        ]}
        rows={documents.map((row) => ({
          id: row.id,
          sort: row.code,
          search: `${row.code} ${row.title}`,
          filter: row.category,
          cells: {
            code: (
              <Link className="link" href={`/reference/library/${row.id}`}>
                {row.code}
              </Link>
            ),
            title: row.title,
            category: tr(row.category),
          },
        }))}
      />
    </>
  );
}
