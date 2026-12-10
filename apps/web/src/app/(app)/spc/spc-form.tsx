"use client";

import { useActionState, useId } from "react";
import { spcAction } from "@/actions/spc";
import { SubmitButton } from "@/components/submit-button";
import { Alert } from "@/components/ui";
import { EMPTY_FORM_STATE } from "@/lib/form-state";
import { type Locale, translateDynamic } from "@/lib/i18n/dictionaries";

export type SpcField = {
  name: string;
  label: string;
  type?: "text" | "number" | "date" | "datetime-local" | "textarea" | "select" | "checkbox";
  options?: { id: string; label: string }[];
  required?: boolean;
  value?: string | boolean;
  min?: number;
  step?: string;
  help?: string;
  placeholder?: string;
  defaultChecked?: boolean;
};

export function SpcForm({
  kind,
  hidden,
  fields,
  locale,
  label,
}: {
  kind: string;
  hidden?: Record<string, string>;
  fields: SpcField[];
  locale: Locale;
  label: string;
}) {
  const [state, action] = useActionState(spcAction, EMPTY_FORM_STATE);
  const formId = useId();
  return (
    <form action={action} className="form">
      <input type="hidden" name="kind" value={kind} />
      {Object.entries(hidden ?? {}).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <div className="form-grid">
        {fields.map((entry) => {
          const id = `${formId}-${entry.name}`;
          return (
            <label className="field" key={entry.name} htmlFor={id}>
              <span>{entry.label}</span>
              {entry.type === "select" ? (
                <select
                  id={id}
                  name={entry.name}
                  required={entry.required}
                  defaultValue={typeof entry.value === "string" ? entry.value : ""}
                >
                  <option value="">{translateDynamic(locale, "spc.choose")}</option>
                  {entry.options?.map((option) => (
                    <option value={option.id} key={option.id}>
                      {option.label}
                    </option>
                  ))}
                </select>
              ) : entry.type === "textarea" ? (
                <textarea
                  id={id}
                  name={entry.name}
                  required={entry.required}
                  defaultValue={typeof entry.value === "string" ? entry.value : ""}
                  placeholder={entry.placeholder}
                  rows={5}
                />
              ) : entry.type === "checkbox" ? (
                <input
                  id={id}
                  name={entry.name}
                  type="checkbox"
                  defaultChecked={entry.defaultChecked}
                />
              ) : (
                <input
                  id={id}
                  name={entry.name}
                  type={entry.type ?? "text"}
                  min={entry.min}
                  step={entry.step}
                  required={entry.required}
                  defaultValue={typeof entry.value === "string" ? entry.value : ""}
                  placeholder={entry.placeholder}
                />
              )}
              {entry.help ? <span className="field-hint">{entry.help}</span> : null}
            </label>
          );
        })}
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
