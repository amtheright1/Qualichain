import { Card } from "@/components/ui";
import { createTranslator, getLocale } from "@/lib/i18n";

export default async function ApqpLoading() {
  const t = createTranslator(await getLocale());
  return (
    <>
      <div className="page-header">
        <div>
          <p className="eyebrow">APQP</p>
          <h1>{t("apqp.title")}</h1>
          <p className="page-subtitle">{t("common.loading")}</p>
        </div>
      </div>
      <div className="stat-grid" aria-hidden="true">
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
