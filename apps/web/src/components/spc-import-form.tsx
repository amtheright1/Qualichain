"use client";

import { useActionState } from "react";
import { importSpcFile } from "@/actions/spc-import";
import { translateDynamic } from "@/lib/i18n/dictionaries";

export function SpcImportForm({
  locale,
  characteristicId,
  instruments,
}: {
  locale: "fr" | "en";
  characteristicId: string;
  instruments: { id: string; code: string; name: string }[];
}) {
  const fr = locale === "fr";
  const [state, action, pending] = useActionState(importSpcFile, {});
  const explicit = {
    spc_import_columns: fr
      ? "Colonnes absentes, répétées ou inattendues."
      : "Missing, repeated or unexpected columns.",
    spc_import_value: fr ? "Valeur, date ou type invalide." : "Invalid value, date or type.",
    spc_import_duplicate: fr
      ? "Identifiant présent plusieurs fois dans le fichier."
      : "Identifier repeated in this file.",
    spc_import_file: fr
      ? "Fichier CSV UTF-8 invalide ou trop volumineux."
      : "Invalid or oversized UTF-8 CSV file.",
    industrial_import_file: fr
      ? "Fichier CSV UTF-8 invalide ou trop volumineux."
      : "Invalid or oversized UTF-8 CSV file.",
  };
  const error = state.error
    ? (explicit[state.error as keyof typeof explicit] ??
      translateDynamic(locale, `errors.${state.error}`))
    : null;
  return (
    <details className="stack">
      <summary>
        {fr ? "Importer des mesures ou comptages" : "Import measurements or counts"}
      </summary>
      <p className="muted">
        {fr
          ? "CSV UTF-8, 250 lignes maximum. Chaque identifiant doit rester stable et la date doit inclure son fuseau, par exemple 2026-12-14T10:00:00Z."
          : "UTF-8 CSV, up to 250 rows. Keep each identifier stable and include the time zone, for example 2026-12-14T10:00:00Z."}
      </p>
      <p className="muted">
        {fr ? "Mesures" : "Measurements"} <code>id;measuredAt;lot;value;precision;unit</code>
      </p>
      <p className="muted">
        {fr ? "Comptages" : "Counts"} <code>id;measuredAt;lot;count;sampleSize;countKind</code>
      </p>
      <p className="muted">
        {fr ? "Type de comptage" : "Count type"} <code>nonconforming</code> /{" "}
        <code>nonconformities</code>
      </p>
      <form action={action} className="form">
        <input type="hidden" name="characteristicId" value={characteristicId} />
        <label className="field">
          <span>Instrument</span>
          <select name="instrumentId" required>
            {instruments.map((instrument) => (
              <option key={instrument.id} value={instrument.id}>
                {instrument.code} · {instrument.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>{fr ? "Type de données" : "Data type"}</span>
          <select name="kind">
            <option value="variable">{fr ? "Mesures" : "Measurements"}</option>
            <option value="attribute">{fr ? "Comptages" : "Counts"}</option>
          </select>
        </label>
        <label className="field">
          <span>{fr ? "Fichier CSV" : "CSV file"}</span>
          <input name="file" type="file" accept=".csv,text/csv" required />
        </label>
        <button type="submit" className="btn btn-primary" disabled={pending}>
          {fr ? "Importer le fichier" : "Import file"}
        </button>
      </form>
      {error && (
        <p role="alert" className="alert alert-error">
          {state.row && `${fr ? "Ligne" : "Row"} ${state.row} · `}
          {error}
        </p>
      )}
      {state.result && (
        <p role="status" className="alert alert-success">
          {fr
            ? `${state.result.imported} importée(s), ${state.result.duplicates} déjà présente(s).`
            : `${state.result.imported} imported, ${state.result.duplicates} already present.`}
        </p>
      )}
    </details>
  );
}
