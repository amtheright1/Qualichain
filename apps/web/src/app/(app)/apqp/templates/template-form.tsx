"use client";

import { useActionState } from "react";
import { saveApqpTemplateAction } from "@/actions/apqp-templates";

export function ApqpTemplateForm({
  locale,
  code,
  name,
  description,
  version,
  phases,
}: {
  locale: "fr" | "en";
  code: string;
  name: string;
  description: string;
  version: number;
  phases: { ordinal: number; name: string; deliverables: string }[];
}) {
  const fr = locale === "fr";
  const [state, action, pending] = useActionState(saveApqpTemplateAction, {});
  return (
    <form action={action} className="form">
      <div className="form-grid">
        <label className="field">
          <span>Code</span>
          <input name="code" defaultValue={code} required maxLength={32} />
        </label>
        <label className="field">
          <span>{fr ? "Nom" : "Name"}</span>
          <input name="name" defaultValue={name} required maxLength={160} />
        </label>
        <label className="field">
          <span>Version</span>
          <input name="version" type="number" min={1} max={9999} defaultValue={version} required />
        </label>
      </div>
      <label className="field">
        <span>Description</span>
        <textarea name="description" defaultValue={description} maxLength={2000} />
      </label>
      {phases.map((phase) => (
        <fieldset className="form" key={phase.ordinal}>
          <legend>Phase {phase.ordinal + 1}</legend>
          <label className="field">
            <span>{fr ? "Nom de la phase" : "Phase name"}</span>
            <input
              name={`phase${phase.ordinal}`}
              defaultValue={phase.name}
              required
              maxLength={160}
            />
          </label>
          <label className="field">
            <span>{fr ? "Livrables et points de revue" : "Deliverables and review items"}</span>
            <textarea
              name={`deliverables${phase.ordinal}`}
              defaultValue={phase.deliverables}
              rows={3}
              required
              maxLength={55000}
            />
            <small>
              {fr
                ? "Un livrable par ligne. Format CODE | Titre | Description facultative."
                : "One deliverable per line. Format CODE | Title | Optional description."}
            </small>
          </label>
        </fieldset>
      ))}
      {state.error && (
        <p role="alert" className="alert alert-error">
          {state.error === "apqp_template_version_conflict"
            ? fr
              ? "Actualisez la page et indiquez la version suivante avec un code de votre organisation."
              : "Refresh the page and enter the next version with your organisation’s code."
            : fr
              ? "Vérifiez que les cinq phases ont un nom et au moins un livrable avec un code unique dans sa phase."
              : "Check that all five phases have a name and at least one deliverable with a unique code in that phase."}
        </p>
      )}
      <button type="submit" className="btn btn-primary" disabled={pending}>
        {fr ? "Enregistrer la version" : "Save version"}
      </button>
    </form>
  );
}
