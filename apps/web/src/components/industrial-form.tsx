"use client";

import { type ReactNode, useActionState, useEffect, useId, useRef, useState } from "react";
import { type IndustrialOperation, industrialAction } from "@/actions/industrial-reference";
import { EMPTY_FORM_STATE } from "@/lib/form-state";
import { type Locale, translate, translateDynamic } from "@/lib/i18n/dictionaries";
import { industrialLabels } from "@/lib/industrial-reference-labels";

export type IndustrialField = {
  name: string;
  label: string;
  type?: "text" | "select" | "textarea" | "number" | "date" | "file";
  accept?: string;
  initial?: string;
  options?: { value: string; label: string }[];
  required?: boolean;
  min?: string;
  max?: string;
};

export function IndustrialForm({
  operation,
  locale,
  fields,
  hidden,
  submitLabel,
  destructive,
  formId,
  resultLabel,
}: {
  operation: IndustrialOperation;
  locale: Locale;
  fields: IndustrialField[];
  hidden?: Record<string, string>;
  submitLabel?: string;
  destructive?: boolean;
  formId?: string;
  resultLabel?: string;
}) {
  const tr = industrialLabels(locale);
  const prefix = useId();
  const [values, setValues] = useState(() =>
    Object.fromEntries(fields.map((field) => [field.name, field.initial ?? ""])),
  );
  const [state, action, pending] = useActionState(
    industrialAction.bind(null, operation),
    EMPTY_FORM_STATE,
  );
  const explanations = {
    forbidden: tr("noPermission"),
    industrial_applicability_overlap: tr("overlap"),
    industrial_applicability_conflict: tr("stale"),
    industrial_article_conflict: tr("stale"),
    industrial_catalogue_conflict: tr("stale"),
    industrial_directory_used:
      locale === "fr"
        ? "Cet élément est encore utilisé. Vérifiez ses rattachements avant archivage."
        : "This entry is still in use. Check its links before archiving.",
    industrial_catalogue_reference: tr("invalidScope"),
    industrial_catalogue_duplicate: tr("duplicate"),
    industrial_bom_conflict: tr("stale"),
    industrial_bom_cycle: tr("bomCycle"),
    industrial_bom_child_invalid: tr("bomChildInvalid"),
    industrial_bom_empty: tr("bomEmpty"),
    industrial_bom_position: tr("bomPositionDuplicate"),
    industrial_document_pdf: tr("documentPdfError"),
    industrial_document_decision: tr("documentDecisionError"),
    industrial_document_immutable: tr("documentImmutable"),
    industrial_location_parent: tr("industrialContextError"),
    industrial_routing_context: tr("industrialContextError"),
    industrial_routing_immutable: tr("stale"),
    industrial_routing_empty: tr("routingEmpty"),
    industrial_unit_incompatible: tr("unitIncompatible"),
    industrial_specification_fields: tr("specificationFields"),
    industrial_specification_document_invalid: tr("documentDecisionError"),
    industrial_task_conflict: tr("stale"),
    task_dependency:
      locale === "fr"
        ? "Prérequis inaccessible, obsolète ou circulaire."
        : "Unavailable, obsolete or circular prerequisite.",
    task_wait:
      locale === "fr"
        ? "Clôturez la tâche préalable avant de poursuivre."
        : "Close the prerequisite task first.",
    industrial_impact_conflict: tr("stale"),
    apqp_draft_conflict: tr("stale"),
    apqp_draft_incomplete:
      locale === "fr"
        ? "Enregistrez le code, le site et le modèle avant de créer le projet."
        : "Save the code, site and template before creating the project.",
    industrial_task_member: tr("invalidScope"),
    industrial_applicability_dates_invalid: tr("invalidDate"),
    industrial_applicability_date_invalid: tr("invalidDate"),
    industrial_revision_not_approved: tr("approvedOnly"),
    industrial_revision_predecessor_invalid: tr("invalidPredecessor"),
    industrial_specification_predecessor_invalid: tr("invalidPredecessor"),
    industrial_change_reason_required: tr("invalidPredecessor"),
    industrial_article_archived: tr("archivedError"),
    product_duplicate: tr("duplicate"),
    product_revision_duplicate: tr("duplicate"),
    characteristic_duplicate: tr("duplicate"),
    invalid_site: tr("invalidScope"),
    invalid_project: tr("invalidScope"),
    invalid_product_revision: tr("invalidScope"),
    invalid_revision_context: tr("invalidScope"),
    invalid_revision_applicability: tr("invalidScope"),
    unknown: tr("unknown"),
  } as Record<string, string>;
  const errors = state.fieldErrors ?? {};
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.error) form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
    if (
      state.success &&
      !state.result &&
      [
        "party",
        "family",
        "directoryEdit",
        "product",
        "industrialLocation",
        "industrialResource",
      ].includes(operation)
    ) {
      form.current?.closest("dialog")?.close("saved");
    }
  }, [state, operation]);

  return (
    <form ref={form} action={action} className="form" id={formId}>
      {Object.entries(hidden ?? {}).map(([key, value]) => (
        <input key={key} type="hidden" name={key} value={value} />
      ))}
      <fieldset className="industrial-fieldset" disabled={pending}>
        {fields.map((field) => {
          const id = `${prefix}-${field.name}`;
          const error = errors[field.name];
          const props = {
            id,
            name: field.name,
            value: values[field.name] ?? "",
            required: field.required,
            onChange: (
              event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>,
            ) => setValues((current) => ({ ...current, [field.name]: event.target.value })),
            "aria-invalid": error ? true : undefined,
            "aria-describedby": error ? `${id}-error` : undefined,
          };
          const translated = error
            ? (explanations[error] ?? translateDynamic(locale, `errors.${error}`))
            : undefined;
          return (
            <label className="field" htmlFor={id} key={field.name}>
              <span>{field.label}</span>
              {field.type === "select" ? (
                <select {...props}>
                  <option value="">{translate(locale, "common.none")}</option>
                  {field.options?.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              ) : field.type === "textarea" ? (
                <textarea {...props} rows={3} maxLength={2000} />
              ) : field.type === "file" ? (
                <input
                  id={id}
                  name={field.name}
                  type="file"
                  accept={field.accept}
                  required={field.required}
                />
              ) : (
                <input
                  {...props}
                  type={field.type ?? "text"}
                  min={field.min}
                  max={field.max}
                  step={field.type === "number" ? "any" : undefined}
                />
              )}
              {translated && (
                <small id={`${id}-error`} className="industrial-field-error">
                  {translated.startsWith("errors.") ? tr("field") : translated}
                </small>
              )}
            </label>
          );
        })}
      </fieldset>
      {state.error && (
        <p className="alert alert-error" role="alert">
          {explanations[state.error] ??
            (state.fieldErrors ? tr("field") : translateDynamic(locale, `errors.${state.error}`))}
        </p>
      )}
      {state.success && (
        <p className="alert alert-success" role="status">
          {tr("saved")}
        </p>
      )}
      {state.result && (
        <p className="alert alert-success" role="status">
          {resultLabel ? `${resultLabel} ${state.result}` : state.result}
        </p>
      )}
      <button
        type="submit"
        className={`btn ${destructive ? "btn-danger" : "btn-primary"}`}
        disabled={pending}
      >
        {pending ? translate(locale, "common.loading") : (submitLabel ?? tr("save"))}
      </button>
    </form>
  );
}

export function IndustrialPanel({
  title,
  locale,
  children,
}: {
  title: string;
  locale: Locale;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    if (!saved) return;
    const timer = setTimeout(() => setSaved(false), 3500);
    return () => clearTimeout(timer);
  }, [saved]);
  const titleId = useId();
  return (
    <>
      <button
        type="button"
        className="btn btn-secondary"
        onClick={(event) => {
          const dialog = event.currentTarget.nextElementSibling;
          setOpen(true);
          if (dialog instanceof HTMLDialogElement) dialog.showModal();
        }}
      >
        {title}
      </button>
      <dialog
        className="industrial-panel"
        aria-labelledby={titleId}
        onClose={(event) => {
          setOpen(false);
          setSaved(event.currentTarget.returnValue === "saved");
          event.currentTarget.returnValue = "";
        }}
      >
        <div className="industrial-panel-head">
          <h2 id={titleId}>{title}</h2>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={(event) => event.currentTarget.closest("dialog")?.close()}
          >
            {industrialLabels(locale)("cancel")}
          </button>
        </div>
        {open && children}
      </dialog>
      {saved && (
        <span className="save-notice" role="status">
          {industrialLabels(locale)("saved")}
        </span>
      )}
    </>
  );
}
