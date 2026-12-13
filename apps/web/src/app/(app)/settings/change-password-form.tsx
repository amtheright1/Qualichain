"use client";

import { useActionState } from "react";
import { changePasswordAction } from "@/actions/settings";
import { SubmitButton } from "@/components/submit-button";
import { EMPTY_FORM_STATE } from "@/lib/form-state";
import { type Locale, translate, translateDynamic } from "@/lib/i18n/dictionaries";

export function ChangePasswordForm({ locale }: { locale: Locale }) {
  const [state, formAction] = useActionState(changePasswordAction, EMPTY_FORM_STATE);

  return (
    <form action={formAction} className="form">
      <label className="field">
        <span>{translate(locale, "settings.currentPassword")}</span>
        <input name="currentPassword" type="password" required autoComplete="current-password" />
      </label>

      <div className="form-grid">
        <label className="field">
          <span>{translate(locale, "settings.newPassword")}</span>
          <input
            name="newPassword"
            type="password"
            required
            minLength={8}
            autoComplete="new-password"
          />
          <span className="field-hint">{translate(locale, "auth.passwordHint")}</span>
        </label>

        <label className="field">
          <span>{translate(locale, "settings.confirmPassword")}</span>
          <input
            name="confirmPassword"
            type="password"
            required
            minLength={8}
            autoComplete="new-password"
          />
        </label>
      </div>

      {state.error ? (
        <div className="alert alert-error" role="alert">
          {translateDynamic(locale, `errors.${state.error}`)}
        </div>
      ) : null}

      {state.success ? (
        <div className="alert alert-success" role="status">
          {translate(locale, "settings.passwordChanged")}
        </div>
      ) : null}

      {state.warning ? (
        <div className="alert alert-info" role="status">
          {locale === "fr"
            ? "La confirmation par e-mail n’a pas pu être transmise."
            : "The email confirmation could not be delivered."}
        </div>
      ) : null}

      <SubmitButton
        label={translate(locale, "settings.updatePassword")}
        pendingLabel={translate(locale, "common.loading")}
      />
    </form>
  );
}
