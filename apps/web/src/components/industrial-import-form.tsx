"use client";

import {
  type ExchangeCategory,
  exchangeCategory,
  industrialExchangeColumns,
} from "@qualichain/validation";
import { useActionState, useState } from "react";
import { confirmImport, previewImport } from "@/actions/industrial-import";
import type { Locale } from "@/lib/i18n/dictionaries";

const strings = {
  fr: {
    category: "Catégorie",
    article: "Articles",
    customer: "Clients",
    supplier: "Fournisseurs",
    family: "Familles",
    unit: "Unités",
    resource: "Moyens industriels",
    bom: "Nomenclatures multiniveaux",
    bomHelp:
      "Indiquez une version parente en brouillon. Pour déplier un sous-ensemble, indiquez sa révision et la version figée de sa nomenclature.",
    bomDraft: "Nomenclature parente en brouillon introuvable",
    bomPosition: "Position déjà utilisée dans le brouillon",
    bomCycle: "Le composant créerait un cycle",
    specification: "Spécifications produit et processus",
    specificationHelp:
      "Indiquez une révision article en brouillon. Pour une nouvelle version d’une caractéristique, indiquez sa révision précédente approuvée et le motif.",
    specificationDraft: "Révision article en brouillon introuvable",
    classCode: "Code de classe introuvable",
    previousRevision: "Dernière révision approuvée de la caractéristique requise",
    changeReason: "Motif obligatoire pour une nouvelle version",
    documentVersionId: "Version exacte d’un document approuvé requise",
    routing: "Gammes, opérations et transitions",
    routingHelp:
      "Indiquez une version de gamme en brouillon. Utilisez operation, edge ou use dans rowType. Sélectionnez aussi les nouvelles opérations nécessaires aux transitions.",
    useTarget: "Opération ou cible inaccessible. Vérifiez useType et targetId.",
    processVersion: "Version processus suivante ou motif invalide.",
    routingDraft: "Version de gamme en brouillon introuvable pour cet article et ce site",
    routingCycle: "La transition crée un cycle. Indiquez explicitement une reprise avec rework.",
    rowType: "Choisissez operation, edge ou use",
    workstationCode: "Code de poste introuvable sur ce site",
    fromCode: "Opération de départ introuvable",
    toCode: "Opération d’arrivée introuvable",
    edgeKind: "Choisissez sequence, decision, parallel ou rework",
    componentCode: "Article composant actif introuvable",
    componentRevision: "Révision du composant introuvable",
    childBomVersion: "Version figée du sous-ensemble introuvable",
    unitCode: "Code d’unité introuvable",
    quantity: "Saisissez une quantité positive",
    position: "Saisissez une position entière comprise entre 1 et 10 000",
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
    mappingError: "Colonnes obligatoires manquantes",
    parentCode: "Famille parente introuvable. Importez-la avant cet enfant.",
    siteCode: "Recherchez le code exact d’un site actif dans Sites et moyens industriels.",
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
    family: "Families",
    unit: "Units",
    resource: "Industrial resources",
    bom: "Multilevel bills of materials",
    bomHelp:
      "Enter a parent draft version. To expand a subassembly, enter its revision and sealed bill of materials version.",
    bomDraft: "Parent draft bill of materials not found",
    bomPosition: "Position already used in the draft",
    bomCycle: "This component would create a cycle",
    specification: "Product and process specifications",
    specificationHelp:
      "Enter a draft item revision. For a new characteristic version, enter its previous approved revision and the reason for change.",
    specificationDraft: "Draft item revision not found",
    classCode: "Class code not found",
    previousRevision: "The characteristic’s latest approved revision is required",
    changeReason: "A reason for change is required",
    documentVersionId: "An exact approved document version is required",
    routing: "Routings, operations and transitions",
    routingHelp:
      "Enter a draft routing version. Use operation, edge or use in rowType. Select any new operations required by the transitions.",
    useTarget: "Check operation, useType and targetId.",
    processVersion: "Invalid next process version or reason.",
    routingDraft: "Draft routing version not found for this item and site",
    routingCycle: "This transition creates a cycle. Use rework for an explicit rework loop.",
    rowType: "Choose operation, edge or use",
    workstationCode: "Workstation code not found at this site",
    fromCode: "Source operation not found",
    toCode: "Destination operation not found",
    edgeKind: "Choose sequence, decision, parallel or rework",
    componentCode: "Active component item not found",
    componentRevision: "Component revision not found",
    childBomVersion: "Sealed subassembly version not found",
    unitCode: "Unit code not found",
    quantity: "Enter a positive quantity",
    position: "Enter a whole position from 1 to 10,000",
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
    mappingError: "Required columns missing",
    parentCode: "Parent family not found. Import it before this child.",
    siteCode: "Use the exact code of an active site from Sites and industrial resources.",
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
  const [category, setCategory] = useState<ExchangeCategory>("article");
  const [state, preview, pending] = useActionState(previewImport, {});
  const mappingFields = industrialExchangeColumns[category];
  return (
    <div className="stack">
      <form className="form" action={preview}>
        <label className="field">
          <span>{tr.category}</span>
          <select
            name="category"
            value={category}
            onChange={(event) => setCategory(exchangeCategory.parse(event.target.value))}
          >
            {exchangeCategory.options.map((value) => (
              <option key={value} value={value}>
                {tr[value]}
              </option>
            ))}
          </select>
        </label>
        {category === "bom" && <p className="muted">{tr.bomHelp}</p>}
        {category === "specification" && <p className="muted">{tr.specificationHelp}</p>}
        {category === "routing" && <p className="muted">{tr.routingHelp}</p>}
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
          <input
            name="mapping"
            placeholder={mappingFields.map((_, index) => index + 1).join(",")}
          />
          <small>{mappingFields.join(", ")}</small>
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
    parentCode: tr.parentCode,
    siteCode: tr.siteCode,
    bomDraft: tr.bomDraft,
    bomPosition: tr.bomPosition,
    bomCycle: tr.bomCycle,
    specificationDraft: tr.specificationDraft,
    classCode: tr.classCode,
    previousRevision: tr.previousRevision,
    changeReason: tr.changeReason,
    documentVersionId: tr.documentVersionId,
    useTarget: tr.useTarget,
    processVersion: tr.processVersion,
    routingDraft: tr.routingDraft,
    routingCycle: tr.routingCycle,
    rowType: tr.rowType,
    workstationCode: tr.workstationCode,
    fromCode: tr.fromCode,
    toCode: tr.toCode,
    edgeKind: tr.edgeKind,
    componentCode: tr.componentCode,
    componentRevision: tr.componentRevision,
    childBomVersion: tr.childBomVersion,
    unitCode: tr.unitCode,
    quantity: tr.quantity,
    position: tr.position,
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
