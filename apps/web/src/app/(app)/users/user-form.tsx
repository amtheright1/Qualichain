"use client";

import { ROLE_LABEL_KEYS, ROLES } from "@qualichain/domain";
import { useActionState } from "react";
import { createUserAction } from "@/actions/users";
import { SubmitButton } from "@/components/submit-button";
import { EMPTY_FORM_STATE } from "@/lib/form-state";
import { type Locale, type MessageKey, translate, translateDynamic } from "@/lib/i18n/dictionaries";

export type SiteOption = { id: string; code: string; name: string };

export function UserForm({ locale, sites }: { locale: Locale; sites: SiteOption[] }) {
  const [state, formAction] = useActionState(createUserAction, EMPTY_FORM_STATE);

  return (
    <form action={formAction} className="form">
      <div className="form-grid">
        <label className="field">
          <span>{translate(locale, "users.form.name")}</span>
          <input name="displayName" type="text" required maxLength={120} autoComplete="off" />
        </label>

        <label className="field">
          <span>{translate(locale, "users.form.role")}</span>
          <select name="role" required defaultValue="quality_engineer">
            {ROLES.map((role) => (
              <option key={role} value={role}>
                {translate(locale, ROLE_LABEL_KEYS[role] as MessageKey)}
              </option>
            ))}
          </select>
        </label>

        <label className="field">
          <span>{translate(locale, "auth.email")}</span>
          <input
            name="email"
            type="email"
            required
            autoComplete="off"
            placeholder={translate(locale, "auth.emailPlaceholder")}
          />
        </label>

        <label className="field">
          <span>{translate(locale, "users.form.site")}</span>
          <select name="siteId" defaultValue="">
            <option value="">{translate(locale, "users.form.siteGlobal")}</option>
            {sites.map((site) => (
              <option key={site.id} value={site.id}>
                {site.code} — {site.name}
              </option>
            ))}
          </select>
        </label>

        <label className="field full">
          <span>{translate(locale, "users.form.password")}</span>
          <input
            name="password"
            type="password"
            required
            minLength={8}
            autoComplete="new-password"
          />
          <span className="field-hint">{translate(locale, "users.passwordHint")}</span>
        </label>
      </div>

      {state.error ? (
        <div className="alert alert-error" role="alert">
          {translateDynamic(locale, `errors.${state.error}`)}
        </div>
      ) : null}

      <SubmitButton
        label={translate(locale, "users.form.submit")}
        pendingLabel={translate(locale, "common.loading")}
      />
    </form>
  );
}
