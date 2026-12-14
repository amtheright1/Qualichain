import { IndustrialImportForm } from "@/components/industrial-import-form";
import { AccessDenied, Card, PageHeader } from "@/components/ui";
import { formatDate } from "@/lib/format";
import { createTranslator, getLocale } from "@/lib/i18n";
import { industrialLabels } from "@/lib/industrial-reference-labels";
import { listIndustrialImports } from "@/server/industrial-import";
import { hasOrganizationReferencePermission } from "@/server/industrial-reference";
import { requireRequestContext } from "@/server/session";
import { ReferenceBreadcrumb } from "../industrial-ui";

export default async function IndustrialExchangePage() {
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
  const canImport = hasOrganizationReferencePermission(actor, "reference:define");
  const history = canImport ? await listIndustrialImports(db, actor) : [];
  const labels =
    locale === "fr"
      ? {
          import: "Importer",
          template: "Modèle",
          catalogue: "Exporter en Excel",
          pdf: "Exporter en PDF",
          sample: "Exemple de recette",
          history: "Historique personnel",
          draft: "Aperçu",
          confirmed: "Lignes importées",
        }
      : {
          import: "Import",
          template: "Template",
          catalogue: "Export to Excel",
          pdf: "Export to PDF",
          sample: "Test workbook",
          history: "Personal history",
          draft: "Preview",
          confirmed: "Rows imported",
        };
  const categories = {
    article: tr("articles"),
    customer: tr("customer"),
    supplier: tr("supplier"),
    family: tr("families"),
    unit: tr("units"),
    resource: tr("means"),
    bom: tr("bom"),
    specification: tr("specifications"),
    routing: tr("routings"),
  };
  return (
    <>
      <ReferenceBreadcrumb locale={locale} items={[{ label: tr("exchange") }]} />
      <PageHeader title={tr("exchange")} />
      <div className="stack">
        <Card>
          <ul className="reference-list">
            {Object.entries(categories).map(([key, label]) => (
              <li key={key}>
                <strong>{label}</strong>
                {(["template", "sample", "catalogue"] as const).map((mode) => (
                  <a
                    className="btn btn-secondary"
                    key={mode}
                    href={`/api/industrial-exchange?category=${key}&mode=${mode}`}
                  >
                    {labels[mode]}
                  </a>
                ))}
                <a
                  className="btn btn-secondary"
                  href={`/api/industrial-exchange?category=${key}&mode=catalogue&format=pdf`}
                >
                  {labels.pdf}
                </a>
              </li>
            ))}
          </ul>
        </Card>
        {canImport && (
          <>
            <Card title={labels.import}>
              <IndustrialImportForm locale={locale} />
            </Card>
            <Card title={labels.history}>
              <ul className="reference-list">
                {history.map((row) => (
                  <li key={row.id}>
                    {formatDate(locale, row.createdAt)} · {categories[row.category]} ·{" "}
                    {row.importedCount == null
                      ? labels.draft
                      : `${labels.confirmed} · ${row.importedCount}`}
                  </li>
                ))}
              </ul>
            </Card>
          </>
        )}
      </div>
    </>
  );
}
