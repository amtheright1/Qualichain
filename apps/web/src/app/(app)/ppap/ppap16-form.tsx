"use client";

import { useActionState, useId } from "react";
import { ppapIncrement16Action } from "@/actions/ppap-increment16";
import { SubmitButton } from "@/components/submit-button";
import { Alert } from "@/components/ui";
import { EMPTY_FORM_STATE } from "@/lib/form-state";
import { type Locale, translateDynamic } from "@/lib/i18n/dictionaries";

export function Ppap16Form({
  kind,
  hidden,
  fields,
  locale,
  label,
}: {
  kind: string;
  hidden: Record<string, string>;
  fields: {
    name: string;
    label: string;
    type?: "text" | "textarea" | "datetime-local" | "select";
    required?: boolean;
    options?: { value: string; label: string }[];
  }[];
  locale: Locale;
  label: string;
}) {
  const [state, action] = useActionState(ppapIncrement16Action, EMPTY_FORM_STATE);
  const prefix = useId();
  const key = `errors.${state.error}`;
  const translated = translateDynamic(locale, key);
  return (
    <form action={action} className="form">
      <input type="hidden" name="kind" value={kind} />
      {Object.entries(hidden).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <div className="form-grid">
        {fields.map((field) => (
          <label key={field.name} className="field" htmlFor={`${prefix}-${field.name}`}>
            <span>{field.label}</span>
            {field.type === "textarea" ? (
              <textarea
                id={`${prefix}-${field.name}`}
                name={field.name}
                required={field.required}
                rows={3}
              />
            ) : field.type === "select" ? (
              <select
                id={`${prefix}-${field.name}`}
                name={field.name}
                required={field.required}
                defaultValue=""
              >
                <option value="">{translateDynamic(locale, "ppap.choose")}</option>
                {field.options?.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            ) : (
              <input
                id={`${prefix}-${field.name}`}
                name={field.name}
                type={field.type ?? "text"}
                required={field.required}
              />
            )}
          </label>
        ))}
      </div>
      {state.error ? (
        <Alert tone="error">
          {translated === key ? translateDynamic(locale, "errors.unknown") : translated}
        </Alert>
      ) : null}
      {state.success ? (
        <Alert tone="success">{translateDynamic(locale, state.success)}</Alert>
      ) : null}
      <SubmitButton label={label} />
    </form>
  );
}
