import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import type { ReactNode } from "react";
import { logoutAction } from "@/actions/auth";
import { AppNav, type NavGroup, NavToggle } from "@/components/app-nav";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { SubmitButton } from "@/components/submit-button";
import { Logo } from "@/components/ui";
import { getLocale } from "@/lib/i18n";
import { getIdentityContext } from "@/server/session";
import styles from "./platform.module.css";

export default async function PlatformLayout({ children }: { children: ReactNode }) {
  const identity = await getIdentityContext();
  if (!identity) redirect("/login");
  if (!identity.user.platformAdmin) notFound();
  const locale = await getLocale();
  const fr = locale === "fr";
  const menu: NavGroup["items"] = [
    { href: "/platform", label: fr ? "Vue d’ensemble" : "Overview", icon: "dashboard" },
    {
      href: "/platform/requests",
      label: fr ? "Demandes d’inscription" : "Registration requests",
      icon: "tasks",
    },
    {
      href: "/platform/organizations",
      label: fr ? "Organisations" : "Organizations",
      icon: "organization",
    },
    {
      href: "/platform/administrators",
      label: fr ? "Administrateurs plateforme" : "Platform administrators",
      icon: "users",
    },
    { href: "/platform/audit", label: fr ? "Journal d’audit" : "Audit log", icon: "audit" },
    {
      href: "/platform/settings",
      label: fr ? "Paramètres plateforme" : "Platform settings",
      icon: "settings",
    },
  ];
  return (
    <div className="shell">
      <a className="skip-work" href="#workspace">
        {fr ? "Aller au contenu" : "Skip to content"}
      </a>
      <aside className="sidebar">
        <div className="sidebar-brand">
          <Link href="/platform" className={styles.brand}>
            <Logo alt="QualiChain" compact />
          </Link>
          <NavToggle fr={fr} />
        </div>
        <AppNav
          fr={fr}
          groups={[
            { label: fr ? "Administration plateforme" : "Platform administration", items: menu },
          ]}
        />
      </aside>
      <div className={styles.body}>
        <header className={styles.topbar}>
          <div>
            <strong>{identity.user.displayName}</strong>
            <small>{identity.user.email}</small>
          </div>
          <LocaleSwitcher locale={locale} labels={{ fr: "Français", en: "English" }} compact />
          <form action={logoutAction}>
            <SubmitButton label={fr ? "Déconnexion" : "Sign out"} className="btn btn-secondary" />
          </form>
        </header>
        <main id="workspace" tabIndex={-1} className={styles.main}>
          {children}
        </main>
      </div>
    </div>
  );
}
