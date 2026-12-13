import Link from "next/link";
import type { ReactNode } from "react";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { Logo } from "@/components/ui";
import { type Locale, translate } from "@/lib/i18n";
import styles from "./public-shell.module.css";

export function PublicHeader({
  locale,
  next,
  preserveFragment,
}: {
  locale: Locale;
  next?: string;
  preserveFragment?: boolean;
}) {
  return (
    <header className={styles.header}>
      <Link href="/" aria-label="QualiChain">
        <Logo tagline={locale === "fr" ? "Qualité industrielle" : "Industrial quality"} />
      </Link>
      <LocaleSwitcher
        locale={locale}
        next={next}
        preserveFragment={preserveFragment}
        labels={{ fr: "Français", en: "English" }}
      />
    </header>
  );
}

export function AuthShell({
  locale,
  title,
  subtitle,
  children,
  next,
  wide = false,
  preserveFragment,
}: {
  locale: Locale;
  title: string;
  subtitle?: string;
  children: ReactNode;
  next?: string;
  wide?: boolean;
  preserveFragment?: boolean;
}) {
  return (
    <div className={styles.shell}>
      <PublicHeader locale={locale} next={next} preserveFragment={preserveFragment} />
      <main className={styles.authMain}>
        <div className={wide ? styles.widePanel : styles.panel}>
          <Link className={styles.back} href="/">
            <span aria-hidden="true">←</span>{" "}
            {locale === "fr" ? "Retour à l’accueil" : "Back to home"}
          </Link>
          <h1>{title}</h1>
          {subtitle ? <p className={styles.subtitle}>{subtitle}</p> : null}
          {children}
        </div>
      </main>
      <footer className={styles.footer}>
        QualiChain <span>·</span> {translate(locale, "app.tagline")}
      </footer>
    </div>
  );
}
