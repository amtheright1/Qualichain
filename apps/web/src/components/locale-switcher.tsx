"use client";

import { usePathname } from "next/navigation";
import { setLocaleAction } from "@/actions/auth";
import type { Locale } from "@/lib/i18n/dictionaries";

const OPTIONS: Locale[] = ["fr", "en"];

export function LocaleSwitcher({
  locale,
  labels,
  compact = false,
}: {
  locale: Locale;
  labels: Record<Locale, string>;
  compact?: boolean;
}) {
  const pathname = usePathname();

  return (
    <form className={`locale-switcher ${compact ? "locale-compact" : ""}`} action={setLocaleAction}>
      <input type="hidden" name="next" value={pathname} />
      {OPTIONS.map((option) => (
        <button
          key={option}
          type="submit"
          name="locale"
          value={option}
          className={option === locale ? "locale-active" : ""}
          aria-pressed={option === locale}
          title={labels[option]}
        >
          {option.toUpperCase()}
        </button>
      ))}
    </form>
  );
}
