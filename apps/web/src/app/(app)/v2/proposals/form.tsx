"use client";

import { useActionState, useId } from "react";
import { v2ProposalAction } from "@/actions/v2-proposals";
import { SubmitButton } from "@/components/submit-button";
import { Alert } from "@/components/ui";
import { EMPTY_FORM_STATE } from "@/lib/form-state";
import { type Locale, translateDynamic } from "@/lib/i18n/dictionaries";

export function V2Form({
  operation,
  hidden = {},
  fields,
  locale,
  label,
}: {
  operation: string;
  hidden?: Record<string, string>;
  fields: {
    name: string;
    label: string;
    required?: boolean;
    options?: { value: string; label: string }[];
  }[];
  locale: Locale;
  label: string;
}) {
  const [state, action] = useActionState(v2ProposalAction, EMPTY_FORM_STATE);
  const prefix = useId();
  const translated = translateDynamic(locale, `errors.${state.error}`);
  return (
    <form action={action} className="form">
      <input type="hidden" name="operation" value={operation} />
      {Object.entries(hidden).map(([key, value]) => (
        <input type="hidden" key={key} name={key} value={value} />
      ))}
      <div className="form-grid">
        {fields.map((field) => (
          <label className="field" key={field.name} htmlFor={`${prefix}-${field.name}`}>
            <span>{field.label}</span>
            {field.options ? (
              <select
                id={`${prefix}-${field.name}`}
                name={field.name}
                defaultValue=""
                required={field.required}
              >
                <option value="">—</option>
                {field.options.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            ) : (
              <input id={`${prefix}-${field.name}`} name={field.name} required={field.required} />
            )}
          </label>
        ))}
      </div>
      {state.error ? (
        <Alert tone="error">
          {translated === `errors.${state.error}`
            ? translateDynamic(locale, "errors.unknown")
            : translated}
        </Alert>
      ) : null}
      {state.success ? (
        <Alert tone="success">{translateDynamic(locale, state.success)}</Alert>
      ) : null}
      <SubmitButton label={label} />
    </form>
  );
}
