"use client";

import { useActionState, useId, useState } from "react";
import { msaAction } from "@/actions/msa";
import { SubmitButton } from "@/components/submit-button";
import { Alert } from "@/components/ui";
import { EMPTY_FORM_STATE } from "@/lib/form-state";
import { type Locale, translateDynamic } from "@/lib/i18n/dictionaries";

export type MsaField = {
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

export function MsaForm({
  kind,
  hidden,
  fields,
  locale,
  label,
}: {
  kind: string;
  hidden?: Record<string, string>;
  fields: MsaField[];
  locale: Locale;
  label: string;
}) {
  const [state, action] = useActionState(msaAction, EMPTY_FORM_STATE);
  const formId = useId();
  const [method, setMethod] = useState("");
  const [grid, setGrid] = useState(true);
  const rr = method === "anova" || method === "average_range";
  const fr = locale === "fr";
  return (
    <form action={action} className="form">
      <input type="hidden" name="kind" value={kind} />
      {Object.entries(hidden ?? {}).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <div className="form-grid">
        {fields.map((entry) => {
          const id = `${formId}-${entry.name}`;
          if (entry.name === "observations" && rr)
            return (
              <fieldset key={id} style={{ gridColumn: "1/-1", minWidth: 0 }}>
                <legend>{fr ? "Plan croisé R&R" : "Crossed R&R plan"}</legend>
                <button type="button" className="btn btn-secondary" onClick={() => setGrid(!grid)}>
                  {grid ? "JSON" : fr ? "Grille" : "Grid"}
                </button>
                {grid ? (
                  <StudyGrid fr={fr} />
                ) : (
                  <label className="field">
                    {entry.label}
                    <textarea name="observations" required placeholder={entry.placeholder} />
                  </label>
                )}
              </fieldset>
            );
          if (entry.name === "rangeConstants" && method !== "average_range") return null;
          return (
            <label className="field" key={entry.name} htmlFor={id}>
              <span>{entry.label}</span>
              {entry.type === "select" ? (
                <select
                  onChange={
                    entry.name === "kindValue" ? (e) => setMethod(e.target.value) : undefined
                  }
                  value={entry.name === "kindValue" ? method : undefined}
                  id={id}
                  name={entry.name}
                  required={entry.required}
                  defaultValue={
                    entry.name === "kindValue"
                      ? undefined
                      : typeof entry.value === "string"
                        ? entry.value
                        : ""
                  }
                >
                  <option value="">{translateDynamic(locale, "msa.choose")}</option>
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

function StudyGrid({ fr }: { fr: boolean }) {
  const [parts, setParts] = useState(2),
    [people, setPeople] = useState(2),
    [repeats, setRepeats] = useState(2);
  const range = (n: number) => Array.from({ length: n }, (_, i) => i + 1);
  const total = parts * people * repeats;
  return (
    <div className="stack">
      <input type="hidden" name="grid" value="1" />
      <input type="hidden" name="trials" value={repeats} />
      <div className="form-grid">
        {[
          { label: fr ? "Pièces" : "Parts", count: parts, set: setParts, max: 30 },
          { label: fr ? "Opérateurs" : "Appraisers", count: people, set: setPeople, max: 30 },
          { label: fr ? "Répétitions" : "Trials", count: repeats, set: setRepeats, max: 10 },
        ].map((d) => (
          <label className="field" key={d.label}>
            {d.label}
            <select value={d.count} onChange={(e) => d.set(Number(e.target.value))}>
              {range(d.max)
                .slice(1)
                .map((n) => (
                  <option key={n}>{n}</option>
                ))}
            </select>
          </label>
        ))}
      </div>
      <p aria-live="polite">
        {total} {fr ? "mesures (1 000 maximum)" : "measurements (maximum 1,000)"}
      </p>
      {total <= 1000 ? (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>{fr ? "Pièce" : "Part"}</th>
                {range(people).map((j) => (
                  <th key={j}>
                    <input
                      name="person"
                      required
                      aria-label={`${fr ? "Opérateur" : "Appraiser"} ${j}`}
                      defaultValue={`O${j}`}
                    />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {range(parts).map((i) => (
                <tr key={i}>
                  <th>
                    <input
                      name="part"
                      required
                      aria-label={`${fr ? "Pièce" : "Part"} ${i}`}
                      defaultValue={`P${i}`}
                    />
                  </th>
                  {range(people).map((j) => (
                    <td key={j}>
                      {range(repeats).map((k) => (
                        <input
                          key={k}
                          name="measurement"
                          type="number"
                          step="any"
                          required
                          aria-label={`P${i} · O${j} · ${fr ? "Essai" : "Trial"} ${k}`}
                        />
                      ))}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p role="alert">{fr ? "Réduisez le plan." : "Reduce the plan size."}</p>
      )}
    </div>
  );
}
