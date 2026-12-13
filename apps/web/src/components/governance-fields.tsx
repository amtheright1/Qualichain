import type { OrganizationProfile, PersonProfile } from "@qualichain/db/schema";
import { SECTORS } from "@qualichain/validation";
import type { ComponentPropsWithoutRef } from "react";
import { CountryField } from "@/components/country-field";
import type { Locale } from "@/lib/i18n/dictionaries";

export function Field({
  label,
  error,
  ...input
}: ComponentPropsWithoutRef<"input"> & { label: string; error?: string }) {
  const errorId = error ? `error-${input.name}` : undefined;
  return (
    <label className="field">
      <span>{label}</span>
      <input
        {...input}
        aria-invalid={error ? true : input["aria-invalid"]}
        aria-describedby={
          [input["aria-describedby"], errorId].filter(Boolean).join(" ") || undefined
        }
      />
      {error && (
        <span className="field-error" id={errorId}>
          {error}
        </span>
      )}
    </label>
  );
}

export function SelectField({
  label,
  choices,
  error,
  ...select
}: ComponentPropsWithoutRef<"select"> & {
  label: string;
  error?: string;
  choices: readonly (string | readonly [string, string])[];
}) {
  const errorId = error ? `error-${select.name}` : undefined;
  return (
    <label className="field">
      <span>{label}</span>
      <select
        {...select}
        aria-invalid={error ? true : select["aria-invalid"]}
        aria-describedby={
          [select["aria-describedby"], errorId].filter(Boolean).join(" ") || undefined
        }
      >
        {choices.map((choice) => {
          const [value, title] = typeof choice === "string" ? [choice, choice] : choice;
          return (
            <option key={value} value={value}>
              {title}
            </option>
          );
        })}
      </select>
      {error && (
        <span className="field-error" id={errorId}>
          {error}
        </span>
      )}
    </label>
  );
}

export function PersonFields({
  locale,
  profile,
  errors,
}: {
  locale: Locale;
  profile?: PersonProfile;
  errors?: Record<string, string>;
}) {
  const fr = locale === "fr";
  return (
    <div className="form-grid">
      <Field
        name="firstName"
        error={errors?.firstName}
        label={fr ? "Prénom" : "First name"}
        defaultValue={profile?.firstName}
        autoComplete="given-name"
        required
        maxLength={60}
      />
      <Field
        name="lastName"
        error={errors?.lastName}
        label={fr ? "Nom" : "Last name"}
        defaultValue={profile?.lastName}
        autoComplete="family-name"
        required
        maxLength={60}
      />
      <Field
        name="jobTitle"
        error={errors?.jobTitle}
        label={fr ? "Intitulé du poste" : "Job title"}
        defaultValue={profile?.jobTitle}
        autoComplete="organization-title"
        maxLength={120}
      />
    </div>
  );
}

export function OrganizationFields({
  locale,
  name,
  profile,
  errors,
}: {
  locale: Locale;
  name?: string;
  profile?: OrganizationProfile;
  errors?: Record<string, string>;
}) {
  const fr = locale === "fr";
  const labels = fr
    ? [
        "Automobile",
        "Aéronautique",
        "Agroalimentaire",
        "Électronique",
        "Mécanique",
        "Pharmaceutique",
        "Autre",
      ]
    : [
        "Automotive",
        "Aerospace",
        "Food",
        "Electronics",
        "Mechanical engineering",
        "Pharmaceutical",
        "Other",
      ];
  return (
    <div className="form-grid">
      <Field
        name="tenantName"
        error={errors?.tenantName}
        label={fr ? "Raison sociale" : "Legal company name"}
        defaultValue={name}
        autoComplete="organization"
        required
        maxLength={120}
      />
      <Field
        name="tradeName"
        error={errors?.tradeName}
        label={fr ? "Nom commercial" : "Trading name"}
        defaultValue={profile?.tradeName}
        maxLength={120}
      />
      <SelectField
        name="sector"
        error={errors?.sector}
        label={fr ? "Secteur d’activité" : "Industry"}
        defaultValue={profile?.sector ?? ""}
        required
        choices={[["", "—"], ...SECTORS.map((sector, i) => [sector, labels[i] ?? sector] as const)]}
      />
      <CountryField locale={locale} value={profile?.country} error={errors?.country} />
      <Field
        name="city"
        error={errors?.city}
        label={fr ? "Ville" : "City"}
        defaultValue={profile?.city}
        autoComplete="address-level2"
        required
        maxLength={120}
      />
      <Field
        name="address"
        error={errors?.address}
        label={fr ? "Adresse" : "Address"}
        defaultValue={profile?.address}
        autoComplete="street-address"
        maxLength={250}
      />
      <Field
        name="website"
        error={errors?.website}
        type="url"
        label={fr ? "Site web" : "Website"}
        defaultValue={profile?.website}
        autoComplete="url"
        maxLength={250}
      />
      <Field
        name="contactEmail"
        error={errors?.contactEmail}
        type="email"
        label={fr ? "E-mail professionnel de contact" : "Business contact email"}
        defaultValue={profile?.contactEmail}
        required
        maxLength={254}
      />
      <Field
        name="phone"
        error={errors?.phone}
        type="tel"
        label={fr ? "Téléphone professionnel" : "Business phone"}
        defaultValue={profile?.phone}
        autoComplete="tel"
        maxLength={40}
      />
    </div>
  );
}

export { CountryField };

export function PasswordFields({
  locale,
  errors,
  hintId,
}: {
  locale: Locale;
  errors?: Record<string, string>;
  hintId?: string;
}) {
  const fr = locale === "fr";
  return (
    <div className="form-grid">
      <Field
        aria-describedby={hintId}
        name="password"
        error={errors?.password}
        type="password"
        label={fr ? "Mot de passe" : "Password"}
        autoComplete="new-password"
        required
        minLength={8}
        maxLength={72}
      />
      <Field
        name="confirmPassword"
        error={errors?.confirmPassword}
        type="password"
        label={fr ? "Confirmer le mot de passe" : "Confirm password"}
        autoComplete="new-password"
        required
        minLength={8}
        maxLength={72}
      />
    </div>
  );
}
