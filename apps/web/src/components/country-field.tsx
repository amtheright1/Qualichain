"use client";

import { COUNTRY_CODES } from "@qualichain/validation";
import { useEffect, useState } from "react";
import type { Locale } from "@/lib/i18n/dictionaries";

export function CountryField({
  locale,
  value,
  error,
}: {
  locale: Locale;
  value?: string;
  error?: string;
}) {
  const [localized, setLocalized] = useState(false);
  useEffect(() => setLocalized(true), []);
  const names = localized ? new Intl.DisplayNames([locale], { type: "region" }) : undefined;
  const options = COUNTRY_CODES.map((code) => [code, names?.of(code) ?? code] as const).sort(
    ([, left], [, right]) => left.localeCompare(right, locale),
  );
  const fr = locale === "fr";
  return (
    <label className="field">
      <span>{fr ? "Pays" : "Country"}</span>
      <select
        name="country"
        required
        defaultValue={value ?? ""}
        autoComplete="country"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? "error-country" : undefined}
      >
        <option value="">{fr ? "Sélectionner un pays" : "Select a country"}</option>
        {options.map(([code, name]) => (
          <option key={code} value={code}>
            {name}
          </option>
        ))}
      </select>
      {error && (
        <span className="field-error" id="error-country">
          {error}
        </span>
      )}
    </label>
  );
}
