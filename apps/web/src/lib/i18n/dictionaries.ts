import { en } from "./en";
import { fr } from "./fr";

export const LOCALES = ["fr", "en"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "fr";

export type MessageKey = keyof typeof fr;
export type Translator = (key: MessageKey, params?: Record<string, string | number>) => string;

const dictionaries: Record<Locale, Record<MessageKey, string>> = { fr, en };

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

function interpolate(message: string, params?: Record<string, string | number>): string {
  if (!params) {
    return message;
  }
  return message.replace(/\{(\w+)\}/g, (match, key: string) => {
    const value = params[key];
    return value === undefined ? match : String(value);
  });
}

export function translate(
  locale: Locale,
  key: MessageKey,
  params?: Record<string, string | number>,
): string {
  return interpolate(dictionaries[locale][key], params);
}

export function translateDynamic(
  locale: Locale,
  key: string,
  params?: Record<string, string | number>,
): string {
  const dictionary: Record<string, string> = dictionaries[locale];
  const message = dictionary[key];
  return message ? interpolate(message, params) : key;
}

export function createTranslator(locale: Locale): Translator {
  return (key, params) => translate(locale, key, params);
}
