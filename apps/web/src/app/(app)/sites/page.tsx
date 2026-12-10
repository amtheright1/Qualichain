import { hasPermission } from "@qualichain/domain";
import { AccessDenied, Alert, Badge, Card, EmptyState, PageHeader } from "@/components/ui";
import { formatDate } from "@/lib/format";
import { createTranslator, getLocale } from "@/lib/i18n";
import { listSites } from "@/server/services";
import { requireRequestContext } from "@/server/session";
import { SiteForm } from "./site-form";

export default async function SitesPage({
  searchParams,
}: {
  searchParams: Promise<{ created?: string }>;
}) {
  const context = await requireRequestContext();
  const locale = await getLocale();
  const t = createTranslator(locale);
  const params = await searchParams;

  if (!hasPermission(context.actor.role, "site:read")) {
    return (
      <AccessDenied
        title={t("common.forbiddenTitle")}
        body={t("common.forbiddenBody")}
        backLabel={t("common.backToDashboard")}
      />
    );
  }

  const siteList = await listSites(context.db, context.actor);
  const canCreate = hasPermission(context.actor.role, "site:create");

  return (
    <>
      <PageHeader
        eyebrow={t("nav.group.workspace")}
        title={t("sites.title")}
        subtitle={t("sites.subtitle")}
        actions={
          canCreate ? (
            <a className="btn btn-primary" href="#new-site">
              {t("sites.new")}
            </a>
          ) : undefined
        }
      />

      {params.created ? <Alert tone="success">{t("sites.created")}</Alert> : null}

      <div className={canCreate ? "split" : ""}>
        <Card
          title={t("sites.list")}
          actions={<Badge tone="tone-slate">{t("sites.count", { count: siteList.length })}</Badge>}
        >
          {siteList.length === 0 ? (
            <EmptyState title={t("sites.empty")} />
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>{t("common.code")}</th>
                    <th>{t("common.name")}</th>
                    <th>{t("sites.owner")}</th>
                    <th>{t("common.createdAt")}</th>
                  </tr>
                </thead>
                <tbody>
                  {siteList.map((site) => (
                    <tr key={site.id}>
                      <td>
                        <span className="code-pill">{site.code}</span>
                      </td>
                      <td>
                        <strong>{site.name}</strong>
                      </td>
                      <td className="muted">{context.membership.tenantName}</td>
                      <td className="muted">{formatDate(locale, site.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        {canCreate ? (
          <Card
            id="new-site"
            title={t("sites.form.title")}
            description={t("sites.form.subtitle")}
            className="sticky-card"
          >
            <SiteForm locale={locale} />
          </Card>
        ) : null}
      </div>
    </>
  );
}
