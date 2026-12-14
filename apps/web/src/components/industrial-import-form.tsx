"use client";

import { useActionState, useState } from "react";
import { confirmImport, previewImport } from "@/actions/industrial-import";
import type { Locale } from "@/lib/i18n/dictionaries";

const strings = {
  fr: {
    category: "Catégorie",
    article: "Articles",
    customer: "Clients",
    supplier: "Fournisseurs",
    file: "Fichier Excel ou CSV",
    sheet: "Feuille (la première par défaut)",
    mapping: "Colonnes manuelles (0 pour ignorer)",
    update: "Autoriser la mise à jour d’articles actifs",
    preview: "Afficher l’aperçu",
    rows: "Lignes",
    confirm: "Importer les lignes sélectionnées",
    code: "Code",
    name: "Désignation",
    status: "Validation",
    ready: "Valide",
    duplicate: "Doublon dans le fichier",
    existing: "Code déjà utilisé",
    mappingError: "Colonnes Code et Désignation requises",
    cell: "Cellule non prise en charge (ex. formule)",
    error: "Impossible de traiter le fichier ou la sélection.",
    conflict: "L’aperçu est périmé ou une modification concurrente a empêché l’import.",
    done: "Lignes importées",
    available: "Feuilles détectées et colonne proposée",
    select: "Inclure",
    updateRow: "Mettre à jour",
  },
  en: {
    category: "Category",
    article: "Items",
    customer: "Customers",
    supplier: "Suppliers",
    file: "Excel or CSV file",
    sheet: "Worksheet (first by default)",
    mapping: "Manual columns (0 to skip)",
    update: "Allow updates to active items",
    preview: "Open preview",
    rows: "Rows",
    confirm: "Import selected rows",
    code: "Code",
    name: "Name",
    status: "Validation",
    ready: "Valid",
    duplicate: "Duplicate in file",
    existing: "Code already in use",
    mappingError: "Code and name columns required",
    cell: "Unsupported cell (e.g. formula)",
    error: "The file or selected rows could not be processed.",
    conflict: "The preview is stale or a concurrent change prevented the import.",
    done: "Rows imported",
    available: "Detected sheets and proposed mapping",
    select: "Include",
    updateRow: "Update",
  },
};

export function IndustrialImportForm({ locale }: { locale: Locale }) {
  const tr = strings[locale];
  const [category, setCategory] = useState("article");
  const [state, preview, pending] = useActionState(previewImport, {});
  const mappingFields =
    category === "article"
      ? "code, name, description, itemType"
      : "code, name, sector, country, externalReference";
  return (
    <div className="stack">
      <form className="form" action={preview}>
        <label className="field">
          <span>{tr.category}</span>
          <select
            name="category"
            value={category}
            onChange={(event) => setCategory(event.target.value)}
          >
            <option value="article">{tr.article}</option>
            <option value="customer">{tr.customer}</option>
            <option value="supplier">{tr.supplier}</option>
          </select>
        </label>
        <label className="field">
          <span>{tr.file}</span>
          <input type="file" name="file" accept=".xlsx,.csv" required />
        </label>
        <label className="field">
          <span>{tr.sheet}</span>
          <input name="sheet" maxLength={31} />
        </label>
        <label className="field">
          <span>{tr.mapping}</span>
          <input name="mapping" placeholder={category === "article" ? "1,2,3,4" : "1,2,3,4,5"} />
          <small>{mappingFields}</small>
        </label>
        <label>
          <input name="update" type="checkbox" disabled={category !== "article"} /> {tr.update}
        </label>
        <button className="btn btn-primary" disabled={pending} type="submit">
          {tr.preview}
        </button>
      </form>
      {state.error && (
        <p className="alert alert-error" role="alert">
          {state.error === "industrial_import_conflict" ? tr.conflict : tr.error}
        </p>
      )}
      {state.result && (
        <>
          <p>
            {tr.available} · {state.result.sheets.join(", ")} · {state.result.mapping}
          </p>
          <p>
            {state.result.preview.headers
              .map((header, index) => `${index + 1}. ${header}`)
              .join(" · ")}
          </p>
          <ImportConfirmation
            key={JSON.stringify([
              state.result.id,
              state.result.preview.selectedSheet,
              state.result.mapping,
            ])}
            result={state.result}
            locale={locale}
          />
        </>
      )}
    </div>
  );
}

function ImportConfirmation({
  result,
  locale,
}: {
  result: NonNullable<Awaited<ReturnType<typeof previewImport>>["result"]>;
  locale: Locale;
}) {
  const tr = strings[locale];
  const [state, action, pending] = useActionState(confirmImport, {});
  const count = state.imported ?? result.importedCount;
  const errors: Record<string, string> = {
    duplicate: tr.duplicate,
    existing: tr.existing,
    mapping: tr.mappingError,
    cell: tr.cell,
    code: tr.code,
    name: tr.name,
  };
  return (
    <form className="form" action={action}>
      {result.id && <input type="hidden" name="id" value={result.id} />}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>{tr.rows}</th>
              <th>{tr.code}</th>
              <th>{tr.name}</th>
              <th>{tr.status}</th>
              <th>{tr.select}</th>
            </tr>
          </thead>
          <tbody>
            {result.preview.rows.map((row) => (
              <tr key={row.number}>
                <td>{row.number}</td>
                <td>{row.code}</td>
                <td>{row.name}</td>
                <td>
                  {row.errors.length
                    ? row.errors.map((error) => errors[error] ?? error).join(" · ")
                    : row.target
                      ? tr.updateRow
                      : tr.ready}
                </td>
                <td>
                  {!row.errors.length && count == null && (
                    <input
                      name="rows"
                      type="checkbox"
                      value={row.number}
                      defaultChecked
                      aria-label={`${tr.select} ${row.number}`}
                    />
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {state.error && (
        <p className="alert alert-error" role="alert">
          {tr.conflict}
        </p>
      )}
      {count != null && (
        <p className="alert alert-success" role="status">
          {tr.done} · {count}
        </p>
      )}
      {result.id && count == null && result.preview.rows.some((row) => !row.errors.length) && (
        <button className="btn btn-primary" disabled={pending} type="submit">
          {tr.confirm}
        </button>
      )}
    </form>
  );
}
