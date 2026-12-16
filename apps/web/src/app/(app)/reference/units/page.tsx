import { IndustrialForm } from "@/components/industrial-form";
import { AccessDenied, Card, PageHeader } from "@/components/ui";
import { createTranslator, getLocale } from "@/lib/i18n";
import { industrialLabels } from "@/lib/industrial-reference-labels";
import { hasOrganizationReferencePermission } from "@/server/industrial-reference";
import { listIndustrialUnits } from "@/server/industrial-specification";
import { requireRequestContext } from "@/server/session";
import { ReferenceBreadcrumb } from "../industrial-ui";

export default async function UnitsPage() {
  const { db, actor } = await requireRequestContext();
  const locale = await getLocale();
  const tr = industrialLabels(locale);
  const t = createTranslator(locale);
  if (!hasOrganizationReferencePermission(actor, "reference:read")) {
    return (
      <AccessDenied
        title={t("common.forbiddenTitle")}
        body={t("common.forbiddenBody")}
        backLabel={t("common.backToDashboard")}
      />
    );
  }
  const rows = await listIndustrialUnits(db, actor);
  const options = rows.map((row) => ({
    value: row.id,
    label: `${row.dimension} · ${row.symbol} (${row.code})`,
  }));
  return (
    <>
      <ReferenceBreadcrumb locale={locale} items={[{ label: tr("units") }]} />
      <PageHeader title={tr("units")} />
      <div className="split">
        <Card title={tr("units")}>
          {rows.length ? (
            <ul className="reference-list">
              {rows.map((row) => (
                <li key={row.id}>
                  {row.dimension} · {row.code} · {row.symbol} × {Number(row.scaleToBase)}
                </li>
              ))}
            </ul>
          ) : (
            <p>{t("common.none")}</p>
          )}
        </Card>
        <div className="stack">
          {rows.length > 0 && (
            <Card title={tr("unitConvert")}>
              <IndustrialForm
                locale={locale}
                operation="unitConvert"
                submitLabel={tr("unitConvert")}
                fields={[
                  {
                    name: "fromId",
                    label: tr("unitFrom"),
                    type: "select",
                    options,
                    required: true,
                  },
                  { name: "toId", label: tr("unitTo"), type: "select", options, required: true },
                  { name: "value", label: tr("unitValue"), required: true },
                ]}
              />
            </Card>
          )}
          {hasOrganizationReferencePermission(actor, "reference:define") && (
            <Card title={tr("unitNew")}>
              <IndustrialForm
                locale={locale}
                operation="unitCreate"
                fields={[
                  { name: "code", label: tr("code"), required: true },
                  { name: "symbol", label: tr("unitSymbol"), required: true },
                  { name: "dimension", label: tr("unitDimension"), required: true },
                  { name: "scaleToBase", label: tr("unitScale"), required: true },
                ]}
              />
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
