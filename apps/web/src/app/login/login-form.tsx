"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { loginAction } from "@/actions/auth";
import styles from "@/components/public-shell.module.css";
import { SubmitButton } from "@/components/submit-button";
import { EMPTY_FORM_STATE } from "@/lib/form-state";
import { createTranslator, type Locale, translateDynamic } from "@/lib/i18n/dictionaries";

export function LoginForm({ locale }: { locale: Locale }) {
  const [state, action] = useActionState(loginAction, EMPTY_FORM_STATE);
  const [visible, setVisible] = useState(false);
  const t = createTranslator(locale);
  return (
    <form action={action} className={styles.loginForm}>
      <label className="field">
        <span>{t("auth.email")}</span>
        <input name="email" type="email" autoComplete="username" required maxLength={254} />
      </label>
      <div className="field">
        <div className={styles.inline}>
          <label htmlFor="login-password">{t("auth.password")}</label>
          <Link href="/forgot-password" className={styles.formLink}>
            {locale === "fr" ? "Mot de passe oublié ?" : "Forgot password?"}
          </Link>
        </div>
        <div className="password-wrap">
          <input
            id="login-password"
            name="password"
            type={visible ? "text" : "password"}
            autoComplete="current-password"
            required
            maxLength={128}
          />
          <button
            type="button"
            className="password-toggle"
            aria-pressed={visible}
            aria-label={t(visible ? "auth.hidePassword" : "auth.showPassword")}
            onClick={() => setVisible((value) => !value)}
          >
            <svg
              viewBox="0 0 24 24"
              width="20"
              height="20"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              aria-hidden="true"
            >
              <title>{t(visible ? "auth.hidePassword" : "auth.showPassword")}</title>
              <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Z" />
              <circle cx="12" cy="12" r="2.5" />
              {visible ? <path d="m4 4 16 16" /> : null}
            </svg>
          </button>
        </div>
      </div>
      {state.error ? (
        <div className="alert alert-error" role="alert">
          {translateDynamic(locale, `errors.${state.error}`)}
        </div>
      ) : null}
      <SubmitButton
        label={t("auth.login.submit")}
        pendingLabel={t("common.loading")}
        className="btn btn-primary btn-block"
      />
      <p className={styles.formEnd}>
        <Link className={styles.formLink} href="/register">
          {locale === "fr" ? "Créer un espace" : "Create a workspace"}
        </Link>
      </p>
    </form>
  );
}
