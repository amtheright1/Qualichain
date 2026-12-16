export type FormState = {
  error?: string;
  success?: string;
  warning?: string;
  fieldErrors?: Record<string, string>;
  result?: string;
};

export const EMPTY_FORM_STATE: FormState = {};

export function safeRedirectPath(
  value: FormDataEntryValue | null,
  fallback = "/dashboard",
): string {
  if (typeof value !== "string") {
    return fallback;
  }
  const invalidCharacters = Array.from(value).some((character) => {
    const code = character.charCodeAt(0);
    return code <= 32 || code === 127 || character === "\\";
  });
  if (!value.startsWith("/") || value.startsWith("//") || invalidCharacters) {
    return fallback;
  }
  return value;
}
