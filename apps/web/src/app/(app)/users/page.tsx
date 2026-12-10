import { hasPermission } from "@qualichain/domain";
import {
  AccessDenied,
  Alert,
  Badge,
  Card,
  EmptyState,
  PageHeader,
  RoleBadge,
} from "@/components/ui";
import { formatDate } from "@/lib/format";
import { createTranslator, getLocale } from "@/lib/i18n";
import { listSites, listUsers } from "@/server/services";
import { requireRequestContext } from "@/server/session";
import { UserForm } from "./user-form";

export default async function UsersPage({
  searchParams,
}: {
  searchParams: Promise<{ created?: string }>;
}) {
  const context = await requireRequestContext();
  const locale = await getLocale();
  const t = createTranslator(locale);
  const params = await searchParams;

  if (!hasPermission(context.actor.role, "user:read")) {
    return (
      <AccessDenied
        title={t("common.forbiddenTitle")}
        body={t("common.forbiddenBody")}
        backLabel={t("common.backToDashboard")}
      />
    );
  }

  const memberList = await listUsers(context.db, context.actor);
  const canCreate = hasPermission(context.actor.role, "user:create");
  const siteList = hasPermission(context.actor.role, "site:read")
    ? await listSites(context.db, context.actor)
    : [];

  return (
    <>
      <PageHeader
        eyebrow={t("nav.group.workspace")}
        title={t("users.title")}
        subtitle={t("users.subtitle")}
        actions={
          canCreate ? (
            <a className="btn btn-primary" href="#new-user">
              {t("users.new")}
            </a>
          ) : undefined
        }
      />

      {params.created ? <Alert tone="success">{t("users.created")}</Alert> : null}

      <div className={canCreate ? "split" : ""}>
        <Card
          title={t("users.list")}
          actions={
            <Badge tone="tone-slate">{t("users.count", { count: memberList.length })}</Badge>
          }
        >
          {memberList.length === 0 ? (
            <EmptyState title={t("users.empty")} />
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>{t("common.name")}</th>
                    <th>{t("common.role")}</th>
                    <th>{t("common.site")}</th>
                    <th>{t("settings.memberSince")}</th>
                  </tr>
                </thead>
                <tbody>
                  {memberList.map((member) => (
                    <tr key={member.id}>
                      <td>
                        <div className="user-cell">
                          <strong>{member.displayName}</strong>
                          {member.id === context.user.id ? (
                            <Badge tone="tone-teal">{t("users.you")}</Badge>
                          ) : null}
                          <span className="muted">{member.email}</span>
                        </div>
                      </td>
                      <td>
                        <RoleBadge role={member.role} t={t} />
                      </td>
                      <td className="muted">
                        {member.siteCode
                          ? `${member.siteCode} · ${member.siteName ?? ""}`
                          : t("users.global")}
                      </td>
                      <td className="muted">{formatDate(locale, member.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        {canCreate ? (
          <Card
            id="new-user"
            title={t("users.form.title")}
            description={t("users.form.subtitle")}
            className="sticky-card"
          >
            <UserForm locale={locale} sites={siteList} />
          </Card>
        ) : null}
      </div>
    </>
  );
}
