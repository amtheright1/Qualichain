"use client";

import { useActionState, useId } from "react";
import { ppapAction } from "@/actions/ppap";
import { SubmitButton } from "@/components/submit-button";
import { Alert, FieldHint } from "@/components/ui";
import { EMPTY_FORM_STATE } from "@/lib/form-state";
import { type Locale, translateDynamic } from "@/lib/i18n/dictionaries";

export type PpapField = {
  name: string;
  label: string;
  type?: "text" | "number" | "textarea" | "select" | "checkbox";
  options?: { id: string; label: string }[];
  required?: boolean;
  value?: string;
  checked?: boolean;
  help?: string;
  min?: number;
  step?: string;
  placeholder?: string;
};

export function PpapForm({
  kind,
  hidden,
  fields,
  locale,
  label,
}: {
  kind: string;
  hidden?: Record<string, string>;
  fields: PpapField[];
  locale: Locale;
  label: string;
}) {
  const [state, action] = useActionState(ppapAction, EMPTY_FORM_STATE);
  const formId = useId();
  const errorKey = `errors.${state.error}`;
  const errorMessage = state.error ? translateDynamic(locale, errorKey) : "";
  return (
    <form action={action} className="form">
      <input type="hidden" name="kind" value={kind} />
      {Object.entries(hidden ?? {}).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <div className="form-grid">
        {fields.map((entry) => {
          const fieldId = `${formId}-${entry.name}`;
          if (entry.type === "checkbox") {
            return (
              <label className="field field-checkbox" key={entry.name} htmlFor={fieldId}>
                <input
                  id={fieldId}
                  name={entry.name}
                  type="checkbox"
                  required={entry.required}
                  defaultChecked={entry.checked}
                />
                <span>{entry.label}</span>
                {entry.help ? <FieldHint>{entry.help}</FieldHint> : null}
              </label>
            );
          }
          return (
            <label className="field" key={entry.name} htmlFor={fieldId}>
              <span>{entry.label}</span>
              {entry.type === "select" ? (
                <select
                  id={fieldId}
                  name={entry.name}
                  required={entry.required}
                  defaultValue={entry.value ?? ""}
                >
                  <option value="">{translateDynamic(locale, "ppap.choose")}</option>
                  {entry.options?.map((option) => (
                    <option value={option.id} key={option.id}>
                      {option.label}
                    </option>
                  ))}
                </select>
              ) : entry.type === "textarea" ? (
                <textarea
                  id={fieldId}
                  name={entry.name}
                  required={entry.required}
                  defaultValue={entry.value}
                  placeholder={entry.placeholder}
                  rows={3}
                />
              ) : (
                <input
                  id={fieldId}
                  name={entry.name}
                  type={entry.type ?? "text"}
                  min={entry.min}
                  step={entry.step}
                  required={entry.required}
                  defaultValue={entry.value}
                  placeholder={entry.placeholder}
                />
              )}
              {entry.help ? <FieldHint>{entry.help}</FieldHint> : null}
            </label>
          );
        })}
      </div>
      {state.error ? (
        <Alert tone="error">
          {errorMessage === errorKey ? translateDynamic(locale, "errors.unknown") : errorMessage}
        </Alert>
      ) : null}
      {state.success ? (
        <Alert tone="success">{translateDynamic(locale, state.success)}</Alert>
      ) : null}
      <SubmitButton label={label} />
    </form>
  );
}
