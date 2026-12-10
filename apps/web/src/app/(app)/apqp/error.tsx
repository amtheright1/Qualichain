"use client";

import { useEffect, useState } from "react";
import { AccessDenied } from "@/components/ui";
import { DEFAULT_LOCALE, isLocale, type Locale, translate } from "@/lib/i18n/dictionaries";

function readLocale(): Locale {
  const match = document.cookie.match(/(?:^|;\s*)qc_locale=([^;]+)/);
  return isLocale(match?.[1]) ? match[1] : DEFAULT_LOCALE;
}

export default function ApqpError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const [locale, setLocale] = useState<Locale>(DEFAULT_LOCALE);
  useEffect(() => setLocale(readLocale()), []);
  return (
    <div className="stack">
      <AccessDenied
        title={translate(locale, "errors.boundaryTitle")}
        body={translate(locale, "errors.boundaryBody")}
        backLabel={translate(locale, "common.backToDashboard")}
      />
      <div className="page-actions">
        <button type="button" className="btn btn-secondary" onClick={reset}>
          {translate(locale, "common.retry")}
        </button>
      </div>
    </div>
  );
}
