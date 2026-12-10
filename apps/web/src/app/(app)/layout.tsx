import { hasPermission, ROLE_LABEL_KEYS } from "@qualichain/domain";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { logoutAction } from "@/actions/auth";
import { AppNav, type NavGroup } from "@/components/app-nav";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { SubmitButton } from "@/components/submit-button";
import { TenantSwitcher } from "@/components/tenant-switcher";
import { Avatar, DemoRibbon, Logo } from "@/components/ui";
import { initials } from "@/lib/format";
import { createTranslator, getLocale, type MessageKey } from "@/lib/i18n";
import { getRequestContext } from "@/server/session";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const context = await getRequestContext();
  if (!context) {
    redirect("/login");
  }

  const locale = await getLocale();
  const t = createTranslator(locale);
  const roleLabel = t(ROLE_LABEL_KEYS[context.membership.role] as MessageKey);
  const scopeLabel = context.membership.siteName ?? t("common.globalScope");

  const groups: NavGroup[] = [];
  const role = context.membership.role;

  const workspaceItems: NavGroup["items"] = [
    { href: "/dashboard", label: t("nav.dashboard"), icon: "dashboard" },
  ];
  if (hasPermission(role, "site:read")) {
    workspaceItems.push({ href: "/sites", label: t("nav.sites"), icon: "sites" });
  }
  if (hasPermission(role, "user:read")) {
    workspaceItems.push({ href: "/users", label: t("nav.users"), icon: "users" });
  }
  if (hasPermission(role, "reference:read")) {
    workspaceItems.push({
      href: "/reference",
      label: t("nav.reference"),
      icon: "reference",
    });
  }
  if (hasPermission(role, "apqp:read")) {
    workspaceItems.push({ href: "/apqp", label: t("nav.apqp"), icon: "apqp" });
  }
  if (hasPermission(role, "fmea:read")) {
    workspaceItems.push({ href: "/fmea", label: t("nav.fmea"), icon: "apqp" });
  }
  if (hasPermission(role, "control_plan:read")) {
    workspaceItems.push({
      href: "/control-plans",
      label: t("nav.controlPlans"),
      icon: "apqp",
    });
  }
  if (hasPermission(role, "msa:read")) {
    workspaceItems.push({ href: "/msa", label: t("nav.msa"), icon: "apqp" });
  }
  if (hasPermission(role, "quality:read")) {
    workspaceItems.push({ href: "/spc", label: t("nav.spc"), icon: "apqp" });
  }
  if (hasPermission(role, "ppap:read")) {
    workspaceItems.push({ href: "/ppap", label: t("nav.ppap"), icon: "apqp" });
  }
  groups.push({ label: t("nav.group.workspace"), items: workspaceItems });

  const governanceItems: NavGroup["items"] = [];
  if (hasPermission(role, "audit:read")) {
    governanceItems.push({ href: "/audit", label: t("nav.audit"), icon: "audit" });
  }
  governanceItems.push({ href: "/settings", label: t("nav.settings"), icon: "settings" });
  groups.push({ label: t("nav.group.governance"), items: governanceItems });

  const tenantOptions = context.memberships.map((membership) => ({
    tenantId: membership.tenantId,
    tenantName: membership.tenantName,
    siteName: membership.siteName,
  }));

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="sidebar-brand">
          <Logo tagline={t("app.tagline")} alt={t("app.name")} />
        </div>

        <AppNav groups={groups} />

        <div className="sidebar-footer">
          <div className="sidebar-env">
            <span className="env-dot" aria-hidden="true" />
            {t("common.localMode")}
          </div>
          <LocaleSwitcher
            locale={locale}
            labels={{
              fr: t("locale.fr"),
              en: t("locale.en"),
            }}
          />
          <p className="sidebar-version">{t("nav.footer")}</p>
        </div>
      </aside>

      <div className="main">
        <DemoRibbon label={t("common.demoBanner")} />

        <header className="topbar">
          <div className="topbar-left">
            <TenantSwitcher
              currentTenantId={context.membership.tenantId}
              tenantName={context.membership.tenantName}
              memberships={tenantOptions}
              label={t("tenant.switcher")}
              switchLabel={t("tenant.switch")}
              globalScopeLabel={t("common.globalScope")}
            />
            <span className="scope-chip">{scopeLabel}</span>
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
            <div className="user-chip">
              <Avatar
                name={context.user.displayName}
                initials={initials(context.user.displayName)}
              />
              <span className="user-copy">
                <strong>{context.user.displayName}</strong>
                <span>{context.user.email}</span>
              </span>
            </div>
            <form action={logoutAction}>
              <SubmitButton
                label={t("common.signOut")}
                pendingLabel={t("common.loading")}
                className="btn btn-ghost btn-sm"
              />
            </form>
          </div>
        </header>

        <main className="content">{children}</main>
      </div>
    </div>
  );
}
