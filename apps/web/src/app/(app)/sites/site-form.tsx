"use client";

import { useActionState } from "react";
import { createSiteAction } from "@/actions/sites";
import { SubmitButton } from "@/components/submit-button";
import { EMPTY_FORM_STATE } from "@/lib/form-state";
import { type Locale, translate, translateDynamic } from "@/lib/i18n/dictionaries";

export function SiteForm({ locale }: { locale: Locale }) {
  const [state, formAction] = useActionState(createSiteAction, EMPTY_FORM_STATE);

  return (
    <form action={formAction} className="form">
      <div className="form-grid">
        <label className="field">
          <span>{translate(locale, "sites.form.code")}</span>
          <input
            name="code"
            type="text"
            required
            maxLength={12}
            pattern="[A-Za-z0-9-]{2,12}"
            autoComplete="off"
          />
          <span className="field-hint">{translate(locale, "sites.form.codeHint")}</span>
        </label>

        <label className="field">
          <span>{translate(locale, "sites.form.name")}</span>
          <input name="name" type="text" required maxLength={120} />
        </label>
      </div>

      {state.error ? (
        <div className="alert alert-error" role="alert">
          {translateDynamic(locale, `errors.${state.error}`)}
        </div>
      ) : null}

      <SubmitButton
        label={translate(locale, "sites.form.submit")}
        pendingLabel={translate(locale, "common.loading")}
      />
    </form>
  );
}
