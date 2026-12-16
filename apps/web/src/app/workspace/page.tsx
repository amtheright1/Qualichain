import { memberships, tenants } from "@qualichain/db/schema";
import { and, eq, or } from "drizzle-orm";
import Link from "next/link";
import { redirect } from "next/navigation";
import { logoutAction, switchTenantAction } from "@/actions/auth";
import { AuthShell } from "@/components/auth-shell";
import { SubmitButton } from "@/components/submit-button";
import { getLocale } from "@/lib/i18n";
import { getIdentityContext, getRequestContext } from "@/server/session";

export default async function WorkspacePage() {
  const identity = await getIdentityContext();
  if (!identity) redirect("/login");
  if (identity.user.platformAdmin) redirect("/platform");
  const context = await getRequestContext(true);
  if (context && (context.membership.onboardingStep ?? 8) >= 8) redirect("/dashboard");
  if (context?.actor.role === "admin_client") redirect("/onboarding");

  const locale = await getLocale();
  const fr = locale === "fr";
  const requests = await identity.db
    .selectDistinct({ id: tenants.id, name: tenants.name, status: tenants.status })
    .from(tenants)
    .leftJoin(
      memberships,
      and(eq(memberships.tenantId, tenants.id), eq(memberships.userId, identity.user.id)),
    )
    .where(or(eq(tenants.requestedBy, identity.user.id), eq(memberships.userId, identity.user.id)));
  const available = [
    ...new Map(
      identity.memberships
        .filter((member) => (member.onboardingStep ?? 8) >= 8)
        .map((member) => [member.tenantId, member]),
    ).values(),
  ];
  const statuses = fr
    ? {
        pending: "En attente d’activation",
        active: "Accès indisponible dans cette session",
        suspended: "Organisation suspendue",
        rejected: "Demande refusée",
        archived: "Organisation archivée",
      }
    : {
        pending: "Awaiting activation",
        active: "Access unavailable in this session",
        suspended: "Organization suspended",
        rejected: "Request declined",
        archived: "Organization archived",
      };

  return (
    <AuthShell locale={locale} title={fr ? "Mon espace de travail" : "My workspace"}>
      <div className="form">
        {available.length ? (
          available.map((member) => (
            <form action={switchTenantAction} key={member.tenantId}>
              <input type="hidden" name="tenantId" value={member.tenantId} />
              <SubmitButton label={member.tenantName} />
            </form>
          ))
        ) : requests.length ? (
          <ul className="governance-list">
            {requests.map((request) => (
              <li key={request.id}>
                <strong>{request.name}</strong> · {statuses[request.status]}
              </li>
            ))}
          </ul>
        ) : (
          <p>
            {fr
              ? "Aucune organisation ne vous est actuellement attribuée."
              : "You are not currently assigned to an organization."}
          </p>
        )}
        <Link href="/register">
          {fr ? "Créer un espace entreprise" : "Create a company workspace"}
        </Link>
        <form action={logoutAction}>
          <SubmitButton label={fr ? "Se déconnecter" : "Sign out"} className="btn btn-secondary" />
        </form>
      </div>
    </AuthShell>
  );
}
