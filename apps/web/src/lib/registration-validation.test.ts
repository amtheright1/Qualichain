import { describe, expect, it } from "vitest";
import { validateRegistration } from "./registration-validation";

function registration(changes: Record<string, string> = {}) {
  const form = new FormData();
  for (const [field, value] of Object.entries({
    tenantName: "Atelier de recette",
    sector: "mechanical",
    country: "FR",
    city: "Paris",
    contactEmail: "contact+atelier@gmail.com",
    firstName: "Camille",
    lastName: "Essai",
    email: "camille+qualichain@gmail.com",
    password: "Test-password-2026",
    confirmPassword: "Test-password-2026",
    ...changes,
  }))
    form.set(field, value);
  return form;
}

describe("registration form validation", () => {
  it("accepts Gmail aliases in both email fields", () => {
    expect(validateRegistration(registration())).toEqual({});
  });

  it("reports both required password fields when empty", () => {
    expect(validateRegistration(registration({ password: "", confirmPassword: "" }))).toEqual({
      password: "required",
      confirmPassword: "required",
    });
  });

  it("checks only company fields on Continue and identifies every invalid company field", () => {
    const form = registration({
      tenantName: "   ",
      contactEmail: "incorrect",
      country: "ZZ",
      website: "ftp://example.test",
    });
    form.delete("password");
    expect(validateRegistration(form, true)).toEqual({
      tenantName: "required",
      contactEmail: "invalid_email",
      country: "invalid_choice",
      website: "invalid_website",
    });
  });

  it("places the confirmation error on its field and enforces the UTF-8 password limit", () => {
    expect(
      validateRegistration(
        registration({
          password: "é".repeat(37),
          confirmPassword: "different",
        }),
      ),
    ).toEqual({ password: "password_too_long", confirmPassword: "passwords_mismatch" });
  });
});
