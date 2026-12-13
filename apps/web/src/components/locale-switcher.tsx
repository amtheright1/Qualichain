"use client";

import { usePathname } from "next/navigation";
import { setLocaleAction } from "@/actions/auth";
import type { Locale } from "@/lib/i18n/dictionaries";

const OPTIONS: Locale[] = ["fr", "en"];

export function LocaleSwitcher({
  locale,
  labels,
  compact = false,
  next,
  preserveFragment,
}: {
  locale: Locale;
  labels: Record<Locale, string>;
  compact?: boolean;
  next?: string;
  preserveFragment?: boolean;
}) {
  const pathname = usePathname();

  return (
    <form
      className={`locale-switcher ${compact ? "locale-compact" : ""}`}
      action={setLocaleAction}
      onSubmit={
        preserveFragment
          ? (event) => {
              const nextInput = event.currentTarget.elements.namedItem("next");
              if (nextInput instanceof HTMLInputElement)
                nextInput.value = (next ?? pathname) + window.location.hash;
            }
          : undefined
      }
    >
      <input type="hidden" name="next" value={next ?? pathname} />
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
