import { LocaleSwitcher } from "@/components/locale-switcher";
import { Avatar, Badge, Card, PageHeader, RoleBadge } from "@/components/ui";
import { formatDateTime, initials } from "@/lib/format";
import { createTranslator, getLocale } from "@/lib/i18n";
import { requireRequestContext } from "@/server/session";
import { ChangePasswordForm } from "./change-password-form";

export default async function SettingsPage() {
  const context = await requireRequestContext();
  const locale = await getLocale();
  const t = createTranslator(locale);
  const scopeLabel = context.membership.siteName ?? t("common.globalScope");

  return (
    <>
      <PageHeader
        eyebrow={t("nav.group.governance")}
        title={t("settings.title")}
        subtitle={t("settings.subtitle")}
      />

      <div className="settings-grid">
        <Card title={t("settings.profile")} description={t("settings.profileHelp")}>
          <div className="profile-block">
            <Avatar name={context.user.displayName} initials={initials(context.user.displayName)} />
            <div>
              <strong className="profile-name">{context.user.displayName}</strong>
              <span className="muted">{context.user.email}</span>
            </div>
          </div>
          <dl className="detail-list">
            <div>
              <dt>{t("common.role")}</dt>
              <dd>
                <RoleBadge role={context.membership.role} t={t} />
              </dd>
            </div>
            <div>
              <dt>{t("settings.currentTenant")}</dt>
              <dd>{context.membership.tenantName}</dd>
            </div>
            <div>
              <dt>{t("common.site")}</dt>
              <dd>{scopeLabel}</dd>
            </div>
            <div>
              <dt>{t("settings.memberSince")}</dt>
              <dd>{formatDateTime(locale, context.user.createdAt)}</dd>
            </div>
          </dl>
        </Card>

        <Card title={t("settings.organisation")}>
          <dl className="detail-list">
            <div>
              <dt>{t("settings.tenantName")}</dt>
              <dd>{context.membership.tenantName}</dd>
            </div>
            <div>
              <dt>{t("settings.tenantSlug")}</dt>
              <dd>
                <code className="inline-code">{context.membership.tenantSlug}</code>
              </dd>
            </div>
            <div>
              <dt>{t("common.environment")}</dt>
              <dd>{t("common.development")}</dd>
            </div>
            <div>
              <dt>{t("common.demoData")}</dt>
              <dd>
                <Badge tone="tone-amber">{t("common.demoBanner")}</Badge>
              </dd>
            </div>
          </dl>
          <p className="prose">{t("settings.demoDataBody")}</p>
        </Card>

        <Card title={t("settings.security")} description={t("settings.securityHelp")}>
          <p className="prose">
            <strong>{t("settings.session")}</strong> —{" "}
            {t("settings.sessionHelp", {
              date: formatDateTime(locale, context.expiresAt),
            })}
          </p>
          <h3 className="subheading">{t("settings.changePassword")}</h3>
          <ChangePasswordForm locale={locale} />
        </Card>

        <Card title={t("settings.locale")} description={t("settings.localeHelp")}>
          <LocaleSwitcher
            locale={locale}
            labels={{
              fr: t("locale.fr"),
              en: t("locale.en"),
            }}
          />
          <p className="muted locale-note">{t("locale.arSoon")}</p>
        </Card>
      </div>
    </>
  );
}
