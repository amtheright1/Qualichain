import { organizationIdentitySchema, organizationRequestSchema } from "@qualichain/validation";
import { type Locale, translateDynamic } from "./i18n/dictionaries";

export const companyFields = Object.keys(organizationIdentitySchema.shape);

export function validateRegistration(form: FormData, companyOnly = false) {
  const values = Object.fromEntries(form);
  const schema = companyOnly ? organizationIdentitySchema : organizationRequestSchema;
  const result = schema.safeParse(values);
  const errors: Record<string, string> = {};
  if (!result.success) {
    for (const issue of result.error.issues) {
      const field = issue.path[0];
      if (typeof field !== "string" || errors[field]) continue;
      const value = values[field];
      if (typeof value !== "string" || !value.trim()) {
        errors[field] = "required";
      } else if (issue.message === "invalid_input" && issue.code === "too_big") {
        errors[field] = `max:${issue.maximum}`;
      } else if (field === "sector" || field === "country") {
        errors[field] = "invalid_choice";
      } else {
        errors[field] = issue.message;
      }
    }
  }
  return errors;
}

export function registrationFieldMessage(locale: Locale, code: string) {
  const fr = locale === "fr";
  if (code === "required") return fr ? "Ce champ est obligatoire." : "This field is required.";
  if (code === "invalid_choice")
    return fr ? "Sélectionnez une option dans la liste." : "Select an option from the list.";
  if (code.startsWith("max:")) {
    const max = code.slice(4);
    return fr ? `Saisissez au maximum ${max} caractères.` : `Enter at most ${max} characters.`;
  }
  if (code === "password_too_long")
    return fr ? "Le mot de passe doit tenir dans 72 octets." : "The password must fit in 72 bytes.";
  return translateDynamic(locale, `errors.${code}`);
}
