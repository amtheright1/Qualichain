"use client";

import Link from "next/link";
import { useActionState } from "react";
import { registerAction } from "@/actions/auth";
import { SubmitButton } from "@/components/submit-button";
import { EMPTY_FORM_STATE } from "@/lib/form-state";
import { type Locale, translate, translateDynamic } from "@/lib/i18n/dictionaries";

export function RegisterForm({ locale }: { locale: Locale }) {
  const [state, formAction] = useActionState(registerAction, EMPTY_FORM_STATE);

  return (
    <form action={formAction} className="auth-form" noValidate>
      <label className="field">
        <span>{translate(locale, "auth.register.tenantName")}</span>
        <input name="tenantName" type="text" autoComplete="organization" required />
      </label>

      <label className="field">
        <span>{translate(locale, "auth.register.adminName")}</span>
        <input name="displayName" type="text" autoComplete="name" required />
      </label>

      <label className="field">
        <span>{translate(locale, "auth.email")}</span>
        <input
          name="email"
          type="email"
          autoComplete="username"
          required
          placeholder={translate(locale, "auth.emailPlaceholder")}
        />
      </label>

      <div className="form-grid">
        <label className="field">
          <span>{translate(locale, "auth.password")}</span>
          <input
            name="password"
            type="password"
            autoComplete="new-password"
            minLength={8}
            required
          />
          <span className="field-hint">{translate(locale, "auth.passwordHint")}</span>
        </label>

        <label className="field">
          <span>{translate(locale, "auth.confirmPassword")}</span>
          <input
            name="confirmPassword"
            type="password"
            autoComplete="new-password"
            minLength={8}
            required
          />
        </label>
      </div>

      {state.error ? (
        <div className="alert alert-error" role="alert">
          {translateDynamic(locale, `errors.${state.error}`)}
        </div>
      ) : null}

      <SubmitButton
        label={translate(locale, "auth.register.submit")}
        pendingLabel={translate(locale, "common.loading")}
        className="btn btn-primary btn-block"
      />

      <p className="auth-switch">
        {translate(locale, "auth.register.haveAccount")}{" "}
        <Link href="/login">{translate(locale, "auth.register.login")}</Link>
      </p>

      <p className="auth-note">{translate(locale, "auth.register.note")}</p>
    </form>
  );
}
