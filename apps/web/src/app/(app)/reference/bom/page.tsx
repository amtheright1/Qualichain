import Link from "next/link";
import { IndustrialForm, IndustrialPanel } from "@/components/industrial-form";
import { AccessDenied, Badge, PageHeader } from "@/components/ui";
import { createTranslator, getLocale } from "@/lib/i18n";
import { industrialLabels } from "@/lib/industrial-reference-labels";
import type { ReferenceQuery } from "@/lib/reference-workspace";
import { listIndustrialBoms } from "@/server/industrial-bom";
import { hasOrganizationReferencePermission } from "@/server/industrial-reference";
import { listProductRevisions } from "@/server/reference-services";
import { requireRequestContext } from "@/server/session";
import { IndustrialTable, ReferenceBreadcrumb } from "../industrial-ui";

export default async function BomsPage({
  searchParams,
}: {
  searchParams: Promise<ReferenceQuery>;
}) {
  const { db, actor } = await requireRequestContext();
  const locale = await getLocale(),
    t = createTranslator(locale),
    tr = industrialLabels(locale);
  if (!hasOrganizationReferencePermission(actor, "reference:read"))
    return (
      <AccessDenied
        title={t("common.forbiddenTitle")}
        body={t("common.forbiddenBody")}
        backLabel={t("common.backToDashboard")}
      />
    );
  const canDefine = hasOrganizationReferencePermission(actor, "reference:define");
  const [boms, revisions] = await Promise.all([
    listIndustrialBoms(db, actor),
    canDefine ? listProductRevisions(db, actor) : [],
  ]);
  const options = revisions
    .filter((revision) => !boms.some(({ bom }) => bom.productRevisionId === revision.id))
    .map((revision) => ({
      value: revision.id,
      label: `${revision.productCode} · ${revision.productName} · ${revision.revision}`,
    }));
  return (
    <>
      <ReferenceBreadcrumb locale={locale} items={[{ label: tr("bom") }]} />
      <PageHeader
        title={tr("bom")}
        actions={
          options.length > 0 && (
            <IndustrialPanel title={tr("newBom")} locale={locale}>
              <IndustrialForm
                operation="bomCreate"
                locale={locale}
                fields={[
                  {
                    name: "revisionId",
                    label: t("common.revision"),
                    type: "select",
                    required: true,
                    options,
                  },
                  { name: "reason", label: tr("reason"), type: "textarea", required: true },
                ]}
              />
            </IndustrialPanel>
          )
        }
      />
      <IndustrialTable
        locale={locale}
        path="/reference/bom"
        query={await searchParams}
        columns={[
          { key: "code", label: tr("code") },
          { key: "name", label: tr("designation") },
          { key: "revision", label: t("common.revision") },
          { key: "version", label: tr("version") },
          { key: "status", label: tr("status") },
        ]}
        rows={boms.map(({ bom, code, article, revision }) => ({
          id: bom.id,
          sort: `${code} ${revision} ${bom.version}`,
          search: `${code} ${article} ${revision}`,
          cells: {
            code: (
              <Link className="link" href={`/reference/bom/${bom.id}`}>
                {code}
              </Link>
            ),
            name: article,
            revision,
            version: bom.version,
            status: <Badge>{tr(bom.status === "draft" ? "bomDraft" : "bomSealed")}</Badge>,
          },
        }))}
      />
    </>
  );
}
