import type { OrganizationProfile } from "@qualichain/db/schema";
import { STANDARDS } from "@qualichain/validation";
import { organizationSettingsAction } from "@/actions/organization-governance";
import { CompanyMark } from "@/components/company-mark";
import {
  CountryField,
  Field,
  OrganizationFields,
  SelectField,
} from "@/components/governance-fields";
import { GovernanceForm } from "@/components/governance-form";
import { ImageUpload } from "@/components/image-upload";
import type { Locale } from "@/lib/i18n";

export function OrganizationForms({
  section,
  locale,
  name,
  logo,
  profile,
  onboarding,
}: {
  section: "identity" | "regional" | "quality" | "notifications";
  locale: Locale;
  name: string;
  logo: string | null;
  profile: OrganizationProfile;
  onboarding?: boolean;
}) {
  const fr = locale === "fr";
  return (
    <GovernanceForm
      locale={locale}
      action={organizationSettingsAction}
      label={
        onboarding
          ? fr
            ? "Enregistrer et continuer"
            : "Save and continue"
          : fr
            ? "Enregistrer"
            : "Save"
      }
    >
      <input type="hidden" name="section" value={section} />
      {onboarding ? <input type="hidden" name="onboarding" value="1" /> : null}
      {section === "identity" ? (
        <>
          <OrganizationFields locale={locale} name={name} profile={profile} />
          <div className="governance-identity">
            <CompanyMark name={name} logo={logo} />
            <ImageUpload
              name="logo"
              label={fr ? "Importer ou remplacer le logo" : "Upload or replace company logo"}
              previewLabel={fr ? "Aperçu du nouveau logo" : "New logo preview"}
            />
          </div>
          {logo ? (
            <label className="governance-check">
              <input type="checkbox" name="removeLogo" value="1" />
              {fr ? "Retirer le logo de l’entreprise" : "Remove company logo"}
            </label>
          ) : null}
        </>
      ) : section === "regional" ? (
        <div className="form-grid">
          <CountryField locale={locale} value={profile.country} />
          <SelectField
            label={fr ? "Langue principale" : "Primary language"}
            name="language"
            choices={[
              ["fr", "Français"],
              ["en", "English"],
            ]}
            defaultValue={profile.language ?? locale}
          />
          <Field
            name="timeZone"
            label={fr ? "Fuseau horaire IANA" : "IANA time zone"}
            defaultValue={profile.timeZone ?? "UTC"}
            placeholder="Africa/Casablanca"
            required
            maxLength={100}
          />
          <SelectField
            name="dateFormat"
            label={fr ? "Format de date" : "Date format"}
            choices={[
              ["dmy", "27/04/2026"],
              ["mdy", "04/27/2026"],
              ["ymd", "2026-04-27"],
            ]}
            defaultValue={profile.dateFormat ?? "dmy"}
          />
          <SelectField
            name="hourFormat"
            label={fr ? "Format horaire" : "Time format"}
            choices={[
              ["24", "24 h"],
              ["12", "12 h"],
            ]}
            defaultValue={profile.hourFormat ?? "24"}
          />
          <SelectField
            name="numberFormat"
            label={fr ? "Format numéraire" : "Number format"}
            choices={["fr-FR", "en-GB", "en-US", "fr-CA"]}
            defaultValue={profile.numberFormat ?? (fr ? "fr-FR" : "en-GB")}
          />
          <SelectField
            name="decimalSeparator"
            label={fr ? "Séparateur décimal" : "Decimal separator"}
            choices={[",", "."]}
            defaultValue={profile.decimalSeparator ?? (fr ? "," : ".")}
          />
          <SelectField
            name="weekStart"
            label={fr ? "Premier jour de la semaine" : "First day of week"}
            choices={[
              ["monday", fr ? "Lundi" : "Monday"],
              ["sunday", fr ? "Dimanche" : "Sunday"],
            ]}
            defaultValue={profile.weekStart ?? "monday"}
          />
          <SelectField
            name="units"
            label={fr ? "Système d’unités" : "Unit system"}
            choices={[
              ["metric", fr ? "Métrique" : "Metric"],
              ["imperial", fr ? "Impérial" : "Imperial"],
            ]}
            defaultValue={profile.units ?? "metric"}
          />
        </div>
      ) : (
        <>
          {section === "quality" && (
            <fieldset className="governance-fieldset">
              <legend>{fr ? "Référentiels utilisés" : "Frameworks used"}</legend>
              <div className="governance-checks">
                {STANDARDS.map((item) => (
                  <label key={item} className="governance-check">
                    <input
                      type="checkbox"
                      name="standards"
                      value={item}
                      defaultChecked={profile.standards?.includes(item)}
                    />
                    {item === "customer"
                      ? fr
                        ? "Exigences clients"
                        : "Customer requirements"
                      : item === "other"
                        ? fr
                          ? "Autres"
                          : "Other"
                        : item}
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          {(section === "notifications" || onboarding) && (
            <label className="governance-check">
              <input
                name="notifications"
                type="checkbox"
                value="1"
                defaultChecked={profile.notifications ?? true}
              />
              {fr
                ? "Préférence pour les notifications de l’organisation"
                : "Organization notification preference"}
            </label>
          )}
        </>
      )}
    </GovernanceForm>
  );
}
