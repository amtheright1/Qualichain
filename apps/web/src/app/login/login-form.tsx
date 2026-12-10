"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { loginAction } from "@/actions/auth";
import { SubmitButton } from "@/components/submit-button";
import { EMPTY_FORM_STATE } from "@/lib/form-state";
import { type Locale, translate, translateDynamic } from "@/lib/i18n/dictionaries";

export type DemoAccount = {
  email: string;
  displayName: string;
  roleLabel: string;
  tenantName: string;
};

export function LoginForm({
  locale,
  demoAccounts,
  demoPassword,
  registered,
}: {
  locale: Locale;
  demoAccounts: DemoAccount[];
  demoPassword: string;
  registered?: boolean;
}) {
  const [state, formAction] = useActionState(loginAction, EMPTY_FORM_STATE);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  return (
    <div className="auth-form-wrap">
      {registered ? (
        <div className="alert alert-success" role="status">
          {translate(locale, "auth.register.created")}
        </div>
      ) : null}

      <form action={formAction} className="auth-form" noValidate>
        <label className="field">
          <span>{translate(locale, "auth.email")}</span>
          <input
            name="email"
            type="email"
            autoComplete="username"
            required
            placeholder={translate(locale, "auth.emailPlaceholder")}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </label>

        <label className="field">
          <span>{translate(locale, "auth.password")}</span>
          <span className="password-wrap">
            <input
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
            <button
              type="button"
              className="password-toggle"
              onClick={() => setShowPassword((value) => !value)}
              aria-label={translate(
                locale,
                showPassword ? "auth.hidePassword" : "auth.showPassword",
              )}
            >
              {showPassword ? "◌" : "◉"}
            </button>
          </span>
        </label>

        {state.error ? (
          <div className="alert alert-error" role="alert">
            {translateDynamic(locale, `errors.${state.error}`)}
          </div>
        ) : null}

        <SubmitButton
          label={translate(locale, "auth.login.submit")}
          pendingLabel={translate(locale, "common.loading")}
          className="btn btn-primary btn-block"
        />

        <p className="auth-switch">
          {translate(locale, "auth.login.noAccount")}{" "}
          <Link href="/register">{translate(locale, "auth.login.register")}</Link>
        </p>
      </form>

      {demoAccounts.length > 0 ? (
        <div className="demo-accounts">
          <div className="demo-accounts-head">
            <h2>{translate(locale, "auth.login.demoTitle")}</h2>
            <span>{translate(locale, "auth.login.demoHint", { password: demoPassword })}</span>
          </div>
          <div className="demo-account-list">
            {demoAccounts.map((account) => (
              <button
                key={account.email}
                type="button"
                className="demo-account"
                onClick={() => {
                  setEmail(account.email);
                  setPassword(demoPassword);
                }}
              >
                <span className="demo-account-main">
                  <strong>{account.displayName}</strong>
                  <span>{account.email}</span>
                </span>
                <span className="demo-account-meta">
                  <em>{account.roleLabel}</em>
                  <small>{account.tenantName}</small>
                </span>
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
