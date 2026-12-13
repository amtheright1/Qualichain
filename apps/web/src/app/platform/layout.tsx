import Image from "next/image";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import type { ReactNode } from "react";
import { logoutAction } from "@/actions/auth";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { SubmitButton } from "@/components/submit-button";
import { getLocale } from "@/lib/i18n";
import { getIdentityContext } from "@/server/session";
import styles from "./platform.module.css";

export default async function PlatformLayout({ children }: { children: ReactNode }) {
  const identity = await getIdentityContext();
  if (!identity) redirect("/login");
  if (!identity.user.platformAdmin) notFound();
  const locale = await getLocale();
  const fr = locale === "fr";
  const menu = [
    ["", fr ? "Vue d’ensemble" : "Overview"],
    ["/requests", fr ? "Demandes d’inscription" : "Registration requests"],
    ["/organizations", fr ? "Organisations" : "Organizations"],
    ["/administrators", fr ? "Administrateurs plateforme" : "Platform administrators"],
    ["/audit", fr ? "Journal d’audit" : "Audit log"],
    ["/settings", fr ? "Paramètres plateforme" : "Platform settings"],
  ];
  return (
    <div className={styles.shell}>
      <aside className={styles.sidebar}>
        <Link href="/platform" className={styles.brand}>
          <Image src="/brand/qualichain-logo.png" alt="" width={38} height={38} />
          <span>QualiChain</span>
        </Link>
        <nav aria-label={fr ? "Administration plateforme" : "Platform administration"}>
          {menu.map(([path, label]) => (
            <Link key={path} href={`/platform${path}`}>
              {label}
            </Link>
          ))}
        </nav>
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
        <main className={styles.main}>{children}</main>
      </div>
    </div>
  );
}
