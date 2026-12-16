import { users } from "@qualichain/db/schema";
import { eq } from "drizzle-orm";
import { changeEmailAction } from "@/actions/account-governance";
import { personalProfileAction } from "@/actions/organization-governance";
import { revokeOtherSessionsAction } from "@/actions/settings";
import { CompanyMark } from "@/components/company-mark";
import { Field, PersonFields, SelectField } from "@/components/governance-fields";
import { GovernanceForm } from "@/components/governance-form";
import { Card, PageHeader, RoleBadge } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { createTranslator, getLocale } from "@/lib/i18n";
import { readOrganization } from "@/server/organization-governance";
import { projectRoleGrants } from "@/server/project-role-access";
import { requireRequestContext } from "@/server/session";
import { ChangePasswordForm } from "./change-password-form";

export default async function SettingsPage() {
  const context = await requireRequestContext();
  const locale = await getLocale();
  const fr = locale === "fr";
  const t = createTranslator(locale);
  const [[account], organization, projectRoles] = await Promise.all([
    context.db
      .select({ profile: users.profile, isDemo: users.isDemo })
      .from(users)
      .where(eq(users.id, context.user.id))
      .limit(1),
    readOrganization(context.db, context.actor),
    projectRoleGrants(context.db, context.actor),
  ]);
  const [firstName = "", ...rest] = context.user.displayName.split(" ");
  const profile = { firstName, lastName: rest.join(" "), ...account?.profile };
  return (
    <>
      <PageHeader
        eyebrow={t("nav.group.governance")}
        title={fr ? "Mon profil" : "My profile"}
        subtitle={context.user.email}
      />
      <div className="settings-grid">
        <Card title={fr ? "Informations personnelles" : "Personal information"}>
          <div className="governance-identity">
            <CompanyMark name={context.user.displayName} logo={profile.photo} />
            <strong>{context.user.displayName}</strong>
          </div>
          <GovernanceForm
            locale={locale}
            action={personalProfileAction}
            label={fr ? "Enregistrer le profil" : "Save profile"}
          >
            <PersonFields locale={locale} profile={profile} />
            <div className="form-grid">
              <SelectField
                name="locale"
                label={fr ? "Langue préférée" : "Preferred language"}
                defaultValue={context.user.locale}
                choices={[
                  ["fr", "Français"],
                  ["en", "English"],
                ]}
              />
              <Field
                name="timeZone"
                label={fr ? "Fuseau horaire personnel" : "Personal time zone"}
                defaultValue={profile.timeZone}
                placeholder={organization.profile.timeZone ?? "UTC"}
                maxLength={100}
              />
              <Field
                name="photo"
                type="file"
                label={fr ? "Photo de profil" : "Profile photo"}
                accept="image/png,image/jpeg,image/webp"
              />
            </div>
            {profile.photo ? (
              <label className="governance-check">
                <input type="checkbox" name="removePhoto" value="1" />
                {fr ? "Retirer la photo" : "Remove photo"}
              </label>
            ) : null}
            <label className="governance-check">
              <input
                type="checkbox"
                name="notifications"
                value="1"
                defaultChecked={profile.notifications ?? true}
              />
              {fr
                ? "Préférence pour les notifications de projet"
                : "Project notification preference"}
            </label>
          </GovernanceForm>
        </Card>
        <Card title={fr ? "Mes organisations" : "My organizations"}>
          <ul className="governance-list">
            {context.memberships.map((membership) => (
              <li key={membership.id}>
                {membership.tenantName} ·{" "}
                {membership.industrialAccess === false
                  ? fr
                    ? "Aucun accès industriel"
                    : "No industrial access"
                  : (membership.siteName ?? t("common.globalScope"))}{" "}
                · <RoleBadge role={membership.role} t={t} />
              </li>
            ))}
          </ul>
          <h3>
            {fr
              ? "Rôles de projet dans l’organisation active"
              : "Project roles in the active organization"}
          </h3>
          {projectRoles.length ? (
            <ul className="governance-list">
              {[
                ...new Map(
                  projectRoles.map((grant) => [`${grant.projectId}:${grant.roleId}`, grant]),
                ).values(),
              ].map((grant) => (
                <li key={`${grant.projectId}:${grant.roleId}`}>
                  {grant.projectName} · {grant.roleName}
                </li>
              ))}
            </ul>
          ) : (
            <p>{fr ? "Aucun rôle personnalisé attribué." : "No custom role assigned."}</p>
          )}
        </Card>
        <Card title={t("settings.security")}>
          <p>
            {t("settings.sessionHelp", {
              date: formatDateTime(
                locale,
                context.expiresAt,
                profile.timeZone || organization.profile.timeZone,
              ),
            })}
          </p>
          <h3>{t("settings.changePassword")}</h3>
          <ChangePasswordForm locale={locale} />
          <GovernanceForm
            locale={locale}
            action={revokeOtherSessionsAction}
            label={fr ? "Fermer les autres sessions" : "Sign out of other sessions"}
            confirm={
              fr ? "Fermer toutes vos autres sessions ?" : "Sign out of all your other sessions?"
            }
          >
            <p>
              {fr ? "La session utilisée ici reste ouverte." : "Your current session stays open."}
            </p>
          </GovernanceForm>
        </Card>
        {!account?.isDemo ? (
          <Card title={fr ? "Modifier l’adresse e-mail" : "Change email address"}>
            <GovernanceForm
              locale={locale}
              action={changeEmailAction}
              label={fr ? "Vérifier la nouvelle adresse" : "Verify new email"}
            >
              <Field
                name="email"
                type="email"
                label={fr ? "Nouvelle adresse" : "New email address"}
                required
                maxLength={254}
              />
              <Field
                name="password"
                type="password"
                label={fr ? "Mot de passe actuel" : "Current password"}
                autoComplete="current-password"
                required
                maxLength={128}
              />
            </GovernanceForm>
          </Card>
        ) : null}
      </div>
    </>
  );
}
