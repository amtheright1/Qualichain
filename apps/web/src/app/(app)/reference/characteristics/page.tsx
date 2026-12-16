import Link from "next/link";
import { AccessDenied, Badge, PageHeader } from "@/components/ui";
import { formatNumber } from "@/lib/format";
import { createTranslator, getLocale } from "@/lib/i18n";
import { industrialLabels } from "@/lib/industrial-reference-labels";
import {
  type ReferenceQuery,
  referenceWorkspace,
  scopeKey,
  workspaceSpecifications,
} from "@/lib/reference-workspace";
import { hasOrganizationReferencePermission } from "@/server/industrial-reference";
import { listIndustrialSavedViews } from "@/server/industrial-table-actions";
import { actorHasPermission } from "@/server/services";
import { IndustrialTable, ReferenceBreadcrumb, ReferenceScope } from "../industrial-ui";

export default async function SpecificationsPage({
  searchParams,
}: {
  searchParams: Promise<ReferenceQuery>;
}) {
  const query = await searchParams;
  const work = await referenceWorkspace(query);
  const locale = await getLocale();
  const t = createTranslator(locale);
  const tr = industrialLabels(locale);
  if (!work.allowed)
    return (
      <AccessDenied
        title={t("common.forbiddenTitle")}
        body={t("common.forbiddenBody")}
        backLabel={t("common.backToDashboard")}
      />
    );
  const globalCatalogue =
    !work.scope && hasOrganizationReferencePermission(work.actor, "reference:read");
  const [rows, views] = await Promise.all([
    workspaceSpecifications(work),
    globalCatalogue ? listIndustrialSavedViews(work.db, work.actor, "specifications") : [],
  ]);
  const canCreate =
    work.legacy &&
    !work.scope &&
    (actorHasPermission(work.actor, "reference:write") ||
      hasOrganizationReferencePermission(work.actor, "reference:define"));
  const format = (value: number | null) => (value === null ? "—" : formatNumber(locale, value));

  return (
    <>
      <ReferenceBreadcrumb locale={locale} items={[{ label: tr("specifications") }]} />
      <PageHeader
        title={tr("specifications")}
        actions={
          <>
            {hasOrganizationReferencePermission(work.actor, "reference:read") && (
              <Link className="btn btn-secondary" href="/reference/units">
                {tr("units")}
              </Link>
            )}
            {canCreate && (
              <Link className="btn btn-primary" href="/reference/characteristics/new">
                {tr("newSpec")}
              </Link>
            )}
          </>
        }
      />
      <div className="stack">
        <ReferenceScope locale={locale} path="/reference/characteristics" work={work} />
        <IndustrialTable
          locale={locale}
          query={query}
          path="/reference/characteristics"
          scope={work.scope ? scopeKey(work.scope) : undefined}
          columnSelector
          savedViews={globalCatalogue ? { kind: "specifications", items: views } : undefined}
          columns={[
            { key: "code", label: tr("code") },
            { key: "name", label: tr("designation") },
            { key: "revision", label: t("common.revision") },
            { key: "kind", label: tr("nature") },
            { key: "specification", label: tr("limits") },
            { key: "class", label: tr("classification") },
            { key: "links", label: tr("operations") },
          ]}
          rows={rows.map((item) => ({
            id: item.id,
            sort: item.code,
            search: `${item.code} ${item.name} ${item.codeArticle} ${item.revision}`,
            cells: {
              code: (
                <Link className="link" href={item.href}>
                  {item.code}
                </Link>
              ),
              name: item.name,
              revision: `${item.codeArticle} · ${item.revision} / V${item.version}`,
              kind: tr(item.nature),
              specification: (
                <div>
                  {tr(item.kind)}
                  <br />
                  {item.acceptanceCriterion ??
                    `${format(item.nominalValue)} · [${format(item.lowerLimit)} – ${format(item.upperLimit)}] ${item.unit ?? ""}`}
                </div>
              ),
              class: item.classCode && <Badge>{item.classCode}</Badge>,
              links: item.linkCount,
            },
          }))}
        />
      </div>
    </>
  );
}
