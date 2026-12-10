import type { ReactNode } from "react";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { Logo } from "@/components/ui";
import { type Locale, translate } from "@/lib/i18n";

const FEATURES = [
  "auth.login.feature.tenant",
  "auth.login.feature.roles",
  "auth.login.feature.audit",
] as const;

export function AuthShell({
  locale,
  title,
  subtitle,
  children,
}: {
  locale: Locale;
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  return (
    <div className="auth-shell">
      <aside className="auth-brand">
        <div className="auth-brand-top">
          <Logo tagline={translate(locale, "app.tagline")} alt={translate(locale, "app.name")} />
          <span className="demo-pill">{translate(locale, "common.demoBanner")}</span>
        </div>

        <div className="auth-hero">
          <p className="eyebrow eyebrow-light">APQP · AMDEC · PDS · MSA · SPC · PPAP</p>
          <h1>{translate(locale, "auth.login.brandTitle")}</h1>
          <p>{translate(locale, "auth.login.brandBody")}</p>
          <ul className="auth-features">
            {FEATURES.map((key) => (
              <li key={key}>
                <span className="check" aria-hidden="true">
                  <svg viewBox="0 0 20 20" fill="none" role="presentation" aria-hidden="true">
                    <path
                      d="m5 10.2 3.2 3.2L15 6.5"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </span>
                {translate(locale, key)}
              </li>
            ))}
          </ul>
        </div>

        <div className="auth-brand-foot">
          <span>56</span>
          <p>{translate(locale, "dashboard.coverage.subtitle")}</p>
        </div>
      </aside>

      <main className="auth-main">
        <div className="auth-card">
          <div className="auth-card-head">
            <div>
              <p className="eyebrow">QualiChain</p>
              <h2>{title}</h2>
              <p>{subtitle}</p>
            </div>
            <LocaleSwitcher
              locale={locale}
              labels={{
                fr: translate(locale, "locale.fr"),
                en: translate(locale, "locale.en"),
              }}
            />
          </div>

          {children}
        </div>
        <p className="auth-legal">{translate(locale, "app.footer")}</p>
      </main>
    </div>
  );
}
