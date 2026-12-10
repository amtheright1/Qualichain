"use client";

import { useActionState, useId } from "react";
import { fmeaAction } from "@/actions/fmea";
import { fmeaReviewAction } from "@/actions/fmea-review";
import { SubmitButton } from "@/components/submit-button";
import { Alert } from "@/components/ui";
import { EMPTY_FORM_STATE } from "@/lib/form-state";
import { type Locale, translateDynamic } from "@/lib/i18n/dictionaries";

export type FieldSpec = {
  name: string;
  label: string;
  type?: "text" | "number" | "date" | "textarea" | "select";
  options?: { id: string; label: string }[];
  required?: boolean;
  min?: number;
  max?: number;
  value?: string;
};

export function FmeaForm({
  kind,
  hidden,
  fields,
  locale,
  label,
  review = false,
}: {
  kind: string;
  hidden?: Record<string, string>;
  fields: FieldSpec[];
  locale: Locale;
  label: string;
  review?: boolean;
}) {
  const [state, action] = useActionState(review ? fmeaReviewAction : fmeaAction, EMPTY_FORM_STATE);
  const formId = useId();
  return (
    <form action={action} className="form">
      <input type="hidden" name="kind" value={kind} />
      {Object.entries(hidden ?? {}).map(([key, value]) => (
        <input key={key} type="hidden" name={key} value={value} />
      ))}
      <div className="form-grid">
        {fields.map((field) => (
          <label key={field.name} className="field" htmlFor={`${formId}-${field.name}`}>
            <span>{field.label}</span>
            {field.type === "select" ? (
              <select
                id={`${formId}-${field.name}`}
                name={field.name}
                required={field.required}
                defaultValue={field.value ?? ""}
              >
                <option value="">{translateDynamic(locale, "fmea.choose")}</option>
                {field.options?.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.label}
                  </option>
                ))}
              </select>
            ) : field.type === "textarea" ? (
              <textarea
                id={`${formId}-${field.name}`}
                name={field.name}
                required={field.required}
                defaultValue={field.value}
                rows={3}
              />
            ) : (
              <input
                id={`${formId}-${field.name}`}
                name={field.name}
                type={field.type ?? "text"}
                required={field.required}
                min={field.min}
                max={field.max}
                defaultValue={field.value}
              />
            )}
          </label>
        ))}
      </div>
      {state.error ? (
        <Alert tone="error">{translateDynamic(locale, `errors.${state.error}`)}</Alert>
      ) : null}
      {state.success ? (
        <Alert tone="success">{translateDynamic(locale, state.success)}</Alert>
      ) : null}
      <SubmitButton label={label} />
    </form>
  );
}
