"use client";

import { useActionState, useId } from "react";
import { controlPlanAction } from "@/actions/control-plans";
import { SubmitButton } from "@/components/submit-button";
import { Alert } from "@/components/ui";
import { EMPTY_FORM_STATE } from "@/lib/form-state";
import { type Locale, translateDynamic } from "@/lib/i18n/dictionaries";

export type PlanField = {
  name: string;
  label: string;
  type?: "text" | "number" | "textarea" | "select";
  options?: { id: string; label: string }[];
  required?: boolean;
  value?: string;
  min?: number;
};

export function PlanForm({
  kind,
  hidden,
  fields,
  locale,
  label,
}: {
  kind: string;
  hidden?: Record<string, string>;
  fields: PlanField[];
  locale: Locale;
  label: string;
}) {
  const [state, action] = useActionState(controlPlanAction, EMPTY_FORM_STATE);
  const formId = useId();
  return (
    <form action={action} className="form">
      <input type="hidden" name="kind" value={kind} />
      {Object.entries(hidden ?? {}).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <div className="form-grid">
        {fields.map((entry) => (
          <label className="field" key={entry.name} htmlFor={`${formId}-${entry.name}`}>
            <span>{entry.label}</span>
            {entry.type === "select" ? (
              <select
                id={`${formId}-${entry.name}`}
                name={entry.name}
                required={entry.required}
                defaultValue={entry.value ?? ""}
              >
                <option value="">{translateDynamic(locale, "controlPlan.choose")}</option>
                {entry.options?.map((option) => (
                  <option value={option.id} key={option.id}>
                    {option.label}
                  </option>
                ))}
              </select>
            ) : entry.type === "textarea" ? (
              <textarea
                id={`${formId}-${entry.name}`}
                name={entry.name}
                required={entry.required}
                defaultValue={entry.value}
                rows={3}
              />
            ) : (
              <input
                id={`${formId}-${entry.name}`}
                name={entry.name}
                type={entry.type ?? "text"}
                min={entry.min}
                required={entry.required}
                defaultValue={entry.value}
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
