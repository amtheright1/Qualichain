import { Card } from "@/components/ui";
import { createTranslator, getLocale } from "@/lib/i18n";

export default async function ReferenceLoading() {
  const locale = await getLocale();
  const t = createTranslator(locale);

  return (
    <>
      <div className="page-header">
        <div>
          <p className="eyebrow">{t("nav.group.workspace")}</p>
          <h1>{t("reference.title")}</h1>
          <p className="page-subtitle">{t("common.loading")}</p>
        </div>
      </div>
      <div className="stat-grid" aria-hidden="true">
        <div className="skeleton-block" />
        <div className="skeleton-block" />
        <div className="skeleton-block" />
        <div className="skeleton-block" />
      </div>
      <div className="split">
        <Card>
          <div className="skeleton-lines" aria-hidden="true">
            <span />
            <span />
            <span />
            <span />
          </div>
        </Card>
        <Card>
          <div className="skeleton-lines" aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
        </Card>
      </div>
    </>
  );
}
