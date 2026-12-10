import { cookies } from "next/headers";
import { DEFAULT_LOCALE, isLocale, type Locale } from "./dictionaries";

export * from "./dictionaries";

export const LOCALE_COOKIE = "qc_locale";

export async function getLocale(): Promise<Locale> {
  const store = await cookies();
  const value = store.get(LOCALE_COOKIE)?.value;
  return isLocale(value) ? value : DEFAULT_LOCALE;
}
