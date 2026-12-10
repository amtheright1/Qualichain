export type FormState = {
  error?: string;
  success?: string;
};

export const EMPTY_FORM_STATE: FormState = {};

export function safeRedirectPath(
  value: FormDataEntryValue | null,
  fallback = "/dashboard",
): string {
  if (typeof value !== "string") {
    return fallback;
  }
  if (!value.startsWith("/") || value.startsWith("//")) {
    return fallback;
  }
  return value;
}
