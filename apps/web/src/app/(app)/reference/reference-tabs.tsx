import Link from "next/link";
import { type Locale, translate } from "@/lib/i18n";

export function ReferenceTabs({
  active,
  locale,
  showSettings,
}: {
  active: "overview" | "processes" | "settings";
  locale: Locale;
  showSettings: boolean;
}) {
  return (
    <nav className="reference-tabs" aria-label={translate(locale, "reference.title")}>
      <Link
        href="/reference"
        className={`reference-tab ${active === "overview" ? "reference-tab-active" : ""}`}
        aria-current={active === "overview" ? "page" : undefined}
      >
        {translate(locale, "reference.tab.overview")}
      </Link>
      <Link
        href="/reference/processes"
        className={`reference-tab ${active === "processes" ? "reference-tab-active" : ""}`}
        aria-current={active === "processes" ? "page" : undefined}
      >
        {translate(locale, "reference.tab.processes")}
      </Link>
      {showSettings ? (
        <Link
          href="/reference/settings"
          className={`reference-tab ${active === "settings" ? "reference-tab-active" : ""}`}
          aria-current={active === "settings" ? "page" : undefined}
        >
          {translate(locale, "reference.tab.settings")}
        </Link>
      ) : null}
    </nav>
  );
}
