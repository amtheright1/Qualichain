import { invitations, sites, tenantRoles } from "@qualichain/db/schema";
import { eq } from "drizzle-orm";
import Link from "next/link";
import { redirect } from "next/navigation";
import { logoutAction } from "@/actions/auth";
import { advanceOnboardingAction } from "@/actions/organization-governance";
import { AuthShell } from "@/components/auth-shell";
import { CompanyMark } from "@/components/company-mark";
import { InvitationEditor, RoleEditor, SiteEditor } from "@/components/governance-editors";
import { GovernanceForm } from "@/components/governance-form";
import { OrganizationForms } from "@/components/organization-forms";
import { SubmitButton } from "@/components/submit-button";
import { getLocale } from "@/lib/i18n";
import { listSiteManagers, readOrganization } from "@/server/organization-governance";
import { requireRequestContext } from "@/server/session";

export default async function OnboardingPage({
  searchParams,
}: {
  searchParams: Promise<{ step?: string }>;
}) {
  const context = await requireRequestContext(true);
  if (context.actor.role !== "admin_client" || context.actor.siteId) redirect("/workspace");
  const [locale, { step: requested }, org] = await Promise.all([
    getLocale(),
    searchParams,
    readOrganization(context.db, context.actor),
  ]);
  if (org.onboardingStep >= 8) redirect("/dashboard");
  const fr = locale === "fr";
  const parsed = Number(requested);
  const step =
    Number.isInteger(parsed) && parsed >= 1 && parsed <= org.onboardingStep
      ? parsed
      : org.onboardingStep;
  const steps = fr
    ? ["Identité", "Région", "Qualité", "Sites", "Rôles", "Collaborateurs", "Récapitulatif"]
    : ["Identity", "Region", "Quality", "Sites", "Roles", "Collaborators", "Review"];
  const [siteList, roles, invites, managers] = await Promise.all([
    context.db.select().from(sites).where(eq(sites.tenantId, org.id)),
    context.db.select().from(tenantRoles).where(eq(tenantRoles.tenantId, org.id)),
    context.db.select().from(invitations).where(eq(invitations.tenantId, org.id)),
    step === 4 ? listSiteManagers(context.db, context.actor) : Promise.resolve([]),
  ]);
  const activeSites = siteList.filter((site) => site.status === "active");
  const section = step === 1 ? "identity" : step === 2 ? "regional" : "quality";
  return (
    <AuthShell
      locale={locale}
      wide
      next={`/onboarding?step=${step}`}
      title={fr ? "Configurer votre organisation" : "Set up your organization"}
    >
      <div className="stack">
        <div className="governance-identity">
          <CompanyMark name={org.name} logo={org.logo} />
          <strong>{org.name}</strong>
        </div>
        <ol className="governance-steps">
          {steps.map((title, index) => (
            <li key={title} aria-current={step === index + 1 ? "step" : undefined}>
              {index < org.onboardingStep ? (
                <Link href={`/onboarding?step=${index + 1}`}>{title}</Link>
              ) : (
                title
              )}
            </li>
          ))}
        </ol>
        <h2>
          {step} / 7 · {steps[step - 1]}
        </h2>
        {step <= 3 ? (
          <OrganizationForms
            key={section}
            section={section}
            locale={locale}
            name={org.name}
            logo={org.logo}
            profile={org.profile}
            onboarding
          />
        ) : null}
        {step === 4 ? (
          <>
            {activeSites.length ? (
              <ul className="governance-list">
                {activeSites.map((site) => (
                  <li key={site.id}>
                    <details className="governance-detail">
                      <summary>
                        {site.code} · {site.name}
                      </summary>
                      <SiteEditor
                        locale={locale}
                        defaults={org.profile}
                        site={site}
                        managers={managers.filter(
                          (manager) => manager.siteId === null || manager.siteId === site.id,
                        )}
                      />
                    </details>
                  </li>
                ))}
              </ul>
            ) : null}
            <details className="governance-detail" open={!activeSites.length}>
              <summary>{fr ? "Ajouter un site" : "Add site"}</summary>
              <SiteEditor
                locale={locale}
                defaults={org.profile}
                managers={managers.filter((manager) => manager.siteId === null)}
              />
            </details>
          </>
        ) : null}
        {step === 5 ? (
          <>
            <p>
              {fr
                ? "Les rôles système sont disponibles. Ajoutez un rôle pour des responsabilités propres à vos projets."
                : "System roles are available. Add a role for responsibilities specific to your projects."}
            </p>
            <ul className="governance-list">
              {roles.map((role) => (
                <li key={role.id}>
                  {role.name} · {role.permissions.length} {fr ? "permissions" : "permissions"}
                </li>
              ))}
            </ul>
            <details className="governance-detail">
              <summary>{fr ? "Créer un rôle" : "Create a role"}</summary>
              <RoleEditor locale={locale} />
            </details>
          </>
        ) : null}
        {step === 6 ? (
          <InvitationEditor
            locale={locale}
            sites={activeSites}
            roles={roles.filter((role) => role.status === "active")}
          />
        ) : null}
        {step === 7 ? (
          <dl className="governance-review">
            <dt>
              <Link href="/onboarding?step=1">{fr ? "Identité" : "Identity"}</Link>
            </dt>
            <dd>
              {[
                org.name,
                org.profile.tradeName,
                org.profile.city,
                org.profile.country,
                org.profile.contactEmail,
              ]
                .filter(Boolean)
                .join(" · ")}
            </dd>
            <dt>
              <Link href="/onboarding?step=2">{fr ? "Région" : "Region"}</Link>
            </dt>
            <dd>
              {[
                org.profile.language?.toUpperCase(),
                org.profile.timeZone,
                org.profile.dateFormat,
                org.profile.units,
              ]
                .filter(Boolean)
                .join(" · ")}
            </dd>
            <dt>
              <Link href="/onboarding?step=3">{fr ? "Référentiels" : "Frameworks"}</Link>
            </dt>
            <dd>{org.profile.standards?.join(" · ") || "—"}</dd>
            <dt>
              <Link href="/onboarding?step=4">Sites</Link>
            </dt>
            <dd>
              {activeSites.map((site) => site.name).join(" · ") ||
                (fr ? "Un site reste à créer." : "A site is still required.")}
            </dd>
            <dt>
              <Link href="/onboarding?step=5">{fr ? "Rôles de projet" : "Project roles"}</Link>
            </dt>
            <dd>{roles.map((role) => role.name).join(" · ") || "—"}</dd>
            <dt>
              <Link href="/onboarding?step=6">Invitations</Link>
            </dt>
            <dd>
              {invites.map((invite) => invite.email).join(" · ") ||
                (fr ? "À compléter dans la gouvernance." : "Can be completed in governance.")}
            </dd>
          </dl>
        ) : null}
        {step >= 4 ? (
          <GovernanceForm
            locale={locale}
            action={advanceOnboardingAction}
            label={
              step === 7
                ? fr
                  ? "Terminer la configuration"
                  : "Finish setup"
                : step === 6
                  ? fr
                    ? "Continuer ou reporter"
                    : "Continue or defer"
                  : fr
                    ? "Continuer"
                    : "Continue"
            }
          >
            <input type="hidden" name="step" value={step} />
          </GovernanceForm>
        ) : null}
        <form action={logoutAction}>
          <SubmitButton
            label={fr ? "Reprendre plus tard" : "Resume later"}
            className="btn btn-secondary"
          />
        </form>
      </div>
    </AuthShell>
  );
}
