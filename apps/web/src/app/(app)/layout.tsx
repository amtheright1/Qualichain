import { type Permission, ROLE_LABEL_KEYS } from "@qualichain/domain";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { logoutAction, switchSiteAction } from "@/actions/auth";
import { AppNav, type NavGroup, NavToggle } from "@/components/app-nav";
import { CompanyMark } from "@/components/company-mark";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { SubmitButton } from "@/components/submit-button";
import { TenantSwitcher } from "@/components/tenant-switcher";
import { Avatar, DemoRibbon, Logo } from "@/components/ui";
import { initials } from "@/lib/format";
import { createTranslator, getLocale, type MessageKey } from "@/lib/i18n";
import { industrialLabels } from "@/lib/industrial-reference-labels";
import { readOrganization } from "@/server/organization-governance";
import { projectRoleGrants } from "@/server/project-role-access";
import { actorHasPermission } from "@/server/services";
import { getRequestContext } from "@/server/session";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const context = await getRequestContext();
  if (!context) {
    redirect("/workspace");
  }

  const locale = await getLocale();
  const t = createTranslator(locale);
  const tr = industrialLabels(locale);
  const roleLabel = t(ROLE_LABEL_KEYS[context.membership.role] as MessageKey);
  const scopeLabel = context.membership.siteName ?? t("common.globalScope");

  const groups: NavGroup[] = [];
  const [organization, projectGrants] = await Promise.all([
    readOrganization(context.db, context.actor),
    projectRoleGrants(context.db, context.actor),
  ]);
  const has = (permission: Permission) =>
    actorHasPermission(context.actor, permission) ||
    projectGrants.some((item) => item.permissions.includes(permission));

  const workspaceItems: NavGroup["items"] = [
    { href: "/dashboard", label: t("nav.dashboard"), icon: "dashboard" },
  ];
  if (context.actor.industrialAccess !== false && (has("apqp:read") || has("fmea:read"))) {
    workspaceItems.push({
      href: "/my-work",
      label: locale === "fr" ? "Mon travail" : "My work",
      icon: "tasks",
    });
  }
  groups.push({ label: t("nav.group.workspace"), items: workspaceItems });
  if (
    context.actor.industrialAccess !== false &&
    (has("reference:read") || has("reference:context_read"))
  ) {
    groups.push({
      label: tr("industrial"),
      items: [
        {
          href: "/reference",
          label: tr("reference"),
          icon: "reference",
        },
      ],
    });
  }
  const coreItems: NavGroup["items"] = [];
  if (has("apqp:read")) {
    coreItems.push({ href: "/apqp", label: t("nav.apqp"), icon: "apqp" });
  }
  if (has("fmea:read")) {
    coreItems.push({ href: "/fmea", label: t("nav.fmea"), icon: "risk" });
  }
  if (has("control_plan:read")) {
    coreItems.push({
      href: "/control-plans",
      label: t("nav.controlPlans"),
      icon: "control",
    });
  }
  if (has("msa:read")) {
    coreItems.push({ href: "/msa", label: t("nav.msa"), icon: "instrument" });
  }
  if (has("quality:read")) {
    coreItems.push({ href: "/spc", label: t("nav.spc"), icon: "trend" });
  }
  if (has("ppap:read")) {
    coreItems.push({ href: "/ppap", label: t("nav.ppap"), icon: "dossier" });
  }
  if (coreItems.length) groups.push({ label: tr("core"), items: coreItems });

  const organizationHas = (permission: Permission) => actorHasPermission(context.actor, permission);
  const governanceItems: NavGroup["items"] = organizationHas("tenant:read")
    ? [
        {
          href: "/organization",
          label: locale === "fr" ? "Organisation" : "Organization",
          icon: "organization",
        },
      ]
    : [];
  if (organizationHas("site:read"))
    governanceItems.push({ href: "/sites", label: t("nav.sites"), icon: "sites" });
  if (organizationHas("user:read") && !context.actor.siteId)
    governanceItems.push({ href: "/users", label: t("nav.users"), icon: "users" });
  if (organizationHas("tenant:manage") && !context.actor.siteId)
    governanceItems.push({
      href: "/roles",
      label: locale === "fr" ? "Rôles et permissions" : "Roles and permissions",
      icon: "settings",
    });
  if (organizationHas("audit:read")) {
    governanceItems.push({ href: "/audit", label: t("nav.audit"), icon: "audit" });
  }
  governanceItems.push({ href: "/settings", label: t("nav.settings"), icon: "settings" });
  groups.push({ label: tr("administration"), items: governanceItems });

  const tenantOptions = [
    ...new Map(context.memberships.map((item) => [item.tenantId, item])).values(),
  ].map((membership) => ({
    tenantId: membership.tenantId,
    tenantName: membership.tenantName,
    siteName: membership.siteName,
  }));

  const siteOptions = context.memberships.filter(
    (membership) => membership.tenantId === context.actor.tenantId,
  );
  const demo = ["ramaqs-demo", "nova-aero-demo"].includes(context.membership.tenantSlug);
  return (
    <div className="shell">
      <a className="skip-work" href="#workspace">
        {locale === "fr" ? "Aller au contenu" : "Skip to content"}
      </a>
      <aside className="sidebar">
        <div className="sidebar-brand">
          <Logo tagline={t("app.tagline")} alt={t("app.name")} />
          <NavToggle fr={locale === "fr"} />
        </div>

        <AppNav groups={groups} fr={locale === "fr"} />

        <div className="sidebar-footer">
          {demo && (
            <div className="sidebar-env">
              <span className="env-dot" aria-hidden="true" />
              {t("common.localMode")}
            </div>
          )}
          <LocaleSwitcher
            locale={locale}
            labels={{
              fr: t("locale.fr"),
              en: t("locale.en"),
            }}
          />
          {demo && <p className="sidebar-version">{t("nav.footer")}</p>}
        </div>
      </aside>

      <div className="main">
        {demo ? <DemoRibbon label={t("common.demoBanner")} /> : null}

        <header className="topbar">
          <div className="topbar-left">
            <CompanyMark name={organization.name} logo={organization.logo} />
            <TenantSwitcher
              currentTenantId={context.membership.tenantId}
              tenantName={context.membership.tenantName}
              memberships={tenantOptions}
              label={t("tenant.switcher")}
              switchLabel={t("tenant.switch")}
              globalScopeLabel={t("common.globalScope")}
            />
            {siteOptions.length > 1 ? (
              <form action={switchSiteAction} className="governance-assignment">
                <label>
                  <span className="sr-only">{t("common.site")}</span>
                  <select name="siteId" defaultValue={context.actor.siteId ?? ""}>
                    {siteOptions.map((option) => (
                      <option key={option.id} value={option.siteId ?? ""}>
                        {option.siteName ?? t("common.globalScope")}
                      </option>
                    ))}
                  </select>
                </label>
                <SubmitButton
                  label={locale === "fr" ? "Changer de site" : "Switch site"}
                  className="btn btn-secondary btn-sm"
                />
              </form>
            ) : (
              <span className="scope-chip">{scopeLabel}</span>
            )}
            <span className="scope-chip scope-role">{roleLabel}</span>
          </div>

          <div className="topbar-right">
            <LocaleSwitcher
              locale={locale}
              labels={{
                fr: t("locale.fr"),
                en: t("locale.en"),
              }}
              compact
            />
            <Link href="/settings" className="user-chip">
              <Avatar
                name={context.user.displayName}
                initials={initials(context.user.displayName)}
              />
              <span className="user-copy">
                <strong>{context.user.displayName}</strong>
                <span>{context.user.email}</span>
              </span>
            </Link>
            <form action={logoutAction}>
              <SubmitButton
                label={t("common.signOut")}
                pendingLabel={t("common.loading")}
                className="btn btn-ghost btn-sm"
              />
            </form>
          </div>
        </header>

        <main id="workspace" tabIndex={-1} className="content">
          {children}
        </main>
      </div>
    </div>
  );
}
