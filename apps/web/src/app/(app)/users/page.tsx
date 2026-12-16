import {
  invitations,
  memberships,
  projects,
  projectTeamMembers,
  projectTeamRoles,
  sites,
  tenantRoles,
  users,
} from "@qualichain/db/schema";
import { ROLE_LABEL_KEYS } from "@qualichain/domain";
import { and, asc, eq, ilike, or } from "drizzle-orm";
import Link from "next/link";
import {
  collaboratorAccessAction,
  collaboratorSitesAction,
  manageInvitationAction,
} from "@/actions/organization-governance";
import { InvitationEditor, SiteScopeEditor } from "@/components/governance-editors";
import { Field, SelectField } from "@/components/governance-fields";
import { GovernanceForm } from "@/components/governance-form";
import { AccessDenied, Card, PageHeader } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { createTranslator, getLocale, translateDynamic } from "@/lib/i18n";
import { readOrganization } from "@/server/organization-governance";
import { actorHasPermission } from "@/server/services";
import { requireRequestContext } from "@/server/session";

export default async function UsersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string }>;
}) {
  const context = await requireRequestContext();
  const [locale, query] = await Promise.all([getLocale(), searchParams]);
  const fr = locale === "fr";
  const t = createTranslator(locale);
  if (!actorHasPermission(context.actor, "user:read") || context.actor.siteId) {
    return (
      <AccessDenied
        title={t("common.forbiddenTitle")}
        body={t("common.forbiddenBody")}
        backLabel={t("common.backToDashboard")}
      />
    );
  }
  const q = typeof query.q === "string" ? query.q.trim().slice(0, 120) : "";
  const status = typeof query.status === "string" ? query.status : "";
  const canManage = actorHasPermission(context.actor, "membership:manage");
  const [members, invites, siteOptions, assignments, org, roles] = await Promise.all([
    context.db
      .select({
        membershipId: memberships.id,
        userId: users.id,
        email: users.email,
        name: users.displayName,
        job: users.profile,
        active: users.isActive,
        role: memberships.role,
        status: memberships.status,
        scope: memberships.scopeEnabled,
        industrialAccess: memberships.industrialAccess,
        roleId: memberships.organizationRoleId,
        suggestion: memberships.suggestedProjectRoleId,
        siteId: memberships.siteId,
      })
      .from(memberships)
      .innerJoin(users, eq(users.id, memberships.userId))
      .where(
        and(
          eq(memberships.tenantId, context.actor.tenantId),
          ...(q ? [or(ilike(users.displayName, `%${q}%`), ilike(users.email, `%${q}%`))] : []),
        ),
      )
      .orderBy(asc(users.displayName)),
    context.db
      .select()
      .from(invitations)
      .where(
        and(
          eq(invitations.tenantId, context.actor.tenantId),
          ...(q
            ? [
                or(
                  ilike(invitations.email, `%${q}%`),
                  ilike(invitations.firstName, `%${q}%`),
                  ilike(invitations.lastName, `%${q}%`),
                ),
              ]
            : []),
        ),
      ),
    context.db
      .select()
      .from(sites)
      .where(eq(sites.tenantId, context.actor.tenantId))
      .orderBy(asc(sites.code)),
    context.db
      .select({
        teamId: projectTeamMembers.id,
        roleManaged: projectTeamMembers.roleManaged,
        userId: memberships.userId,
        project: projects.name,
        role: tenantRoles.name,
      })
      .from(projectTeamMembers)
      .innerJoin(
        projects,
        and(
          eq(projects.id, projectTeamMembers.projectId),
          eq(projects.tenantId, projectTeamMembers.tenantId),
        ),
      )
      .innerJoin(
        memberships,
        and(
          eq(memberships.id, projectTeamMembers.membershipId),
          eq(memberships.tenantId, projectTeamMembers.tenantId),
        ),
      )
      .leftJoin(
        projectTeamRoles,
        and(
          eq(projectTeamRoles.teamMemberId, projectTeamMembers.id),
          eq(projectTeamRoles.tenantId, projectTeamMembers.tenantId),
        ),
      )
      .leftJoin(
        tenantRoles,
        and(
          eq(tenantRoles.id, projectTeamRoles.roleId),
          eq(tenantRoles.tenantId, projectTeamMembers.tenantId),
        ),
      )
      .where(eq(projectTeamMembers.tenantId, context.actor.tenantId)),
    readOrganization(context.db, context.actor),
    context.db.select().from(tenantRoles).where(eq(tenantRoles.tenantId, context.actor.tenantId)),
  ]);
  const labels = fr
    ? {
        active: "Actif",
        suspended: "Suspendu",
        archived: "Archivé",
        pending: "Invitation en attente",
        expired: "Invitation expirée",
        cancelled: "Invitation annulée",
        accepted: "Invitation acceptée",
      }
    : {
        active: "Active",
        suspended: "Suspended",
        archived: "Archived",
        pending: "Pending invitation",
        expired: "Expired invitation",
        cancelled: "Cancelled invitation",
        accepted: "Accepted invitation",
      };
  const choices = siteOptions.filter((site) => site.status === "active");
  const groups = new Map<string, typeof members>();
  for (const member of members) {
    const existing = groups.get(member.userId) ?? [];
    existing.push(member);
    groups.set(member.userId, existing);
  }
  const people = [...groups.values()].filter((items) =>
    items.some((item) => !status || item.status === status),
  );
  const now = Date.now();
  const invitationRows = invites
    .map((item) => ({
      ...item,
      state:
        item.status === "pending" && item.expiresAt.getTime() <= now
          ? ("expired" as const)
          : item.status,
    }))
    .filter((item) => !status || item.state === status);
  return (
    <div className="stack">
      <PageHeader
        title={fr ? "Utilisateurs et invitations" : "Users and invitations"}
        subtitle={org.name}
      />
      {canManage && (
        <details className="governance-detail">
          <summary>{fr ? "Inviter un collaborateur" : "Invite a collaborator"}</summary>
          <InvitationEditor
            locale={locale}
            sites={choices}
            roles={roles.filter((role) => role.status === "active")}
          />
        </details>
      )}
      <Card title={fr ? "Recherche" : "Search"}>
        <form className="governance-filters" action="/users">
          <Field
            name="q"
            label={fr ? "Nom ou adresse e-mail" : "Name or email"}
            type="search"
            defaultValue={q}
            maxLength={120}
          />
          <SelectField
            name="status"
            label={fr ? "Statut" : "Status"}
            choices={[["", fr ? "Tous" : "All"], ...Object.entries(labels)]}
            defaultValue={status}
          />
          <button type="submit" className="btn btn-secondary">
            {fr ? "Filtrer" : "Filter"}
          </button>
        </form>
      </Card>
      <h2>{fr ? "Appartenances" : "Memberships"}</h2>
      {people.map((items) => {
        const person = items[0];
        if (!person) return null;
        const sitesInScope = items.filter((item) => item.scope).map((item) => item.siteId);
        const industrialAccess = items.some((item) => item.scope && item.industrialAccess);
        const collaborator = items.every((item) => item.role === "collaborator");
        const responsibilities = assignments.filter(
          (assignment) =>
            assignment.userId === person.userId && (!assignment.roleManaged || assignment.role),
        );
        return (
          <details key={person.userId} className="governance-detail">
            <summary>
              <strong>{person.name}</strong> · {person.email} · {labels[person.status]}
            </summary>
            <Link href={`/users/${person.userId}`}>
              {fr ? "Consulter la fiche" : "View profile"}
            </Link>
            <p>
              {[
                person.job.jobTitle,
                roles.find((role) => role.id === person.roleId)?.name,
                ...new Set(
                  items.map((item) => translateDynamic(locale, ROLE_LABEL_KEYS[item.role])),
                ),
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
            <p>
              {!person.active
                ? fr
                  ? "Compte global désactivé."
                  : "Global account disabled."
                : null}
            </p>
            <p>
              {!industrialAccess
                ? fr
                  ? "Aucun accès industriel"
                  : "No industrial access"
                : sitesInScope.includes(null)
                  ? fr
                    ? "Tous les sites"
                    : "All sites"
                  : siteOptions
                      .filter((site) => sitesInScope.includes(site.id))
                      .map((site) => site.name)
                      .join(" · ")}
            </p>
            {person.suggestion && (
              <p>
                {fr ? "Rôle de projet suggéré" : "Suggested project role"} ·{" "}
                {roles.find((role) => role.id === person.suggestion)?.name}
              </p>
            )}
            {responsibilities.length === 0 && (
              <p>{fr ? "Aucun projet affecté." : "No assigned projects."}</p>
            )}
            <ul className="governance-list">
              {responsibilities.map((item) => (
                <li key={`${item.teamId}-${item.role}`}>
                  {item.project}
                  {item.role ? ` · ${item.role}` : ""}
                </li>
              ))}
            </ul>
            {canManage && collaborator ? (
              <GovernanceForm
                locale={locale}
                action={collaboratorSitesAction}
                label={fr ? "Enregistrer les sites" : "Save site access"}
              >
                <input type="hidden" name="userId" value={person.userId} />
                <SiteScopeEditor
                  locale={locale}
                  options={choices}
                  selected={sitesInScope}
                  industrialAccess={industrialAccess}
                />
              </GovernanceForm>
            ) : null}
            {canManage && (
              <GovernanceForm
                locale={locale}
                action={collaboratorAccessAction}
                label={fr ? "Modifier l’accès" : "Change access"}
                confirm={
                  fr
                    ? "Appliquer ce statut à l’accès à cette organisation ?"
                    : "Apply this access status to this organization?"
                }
              >
                <input type="hidden" name="userId" value={person.userId} />
                <div className="form-grid">
                  <SelectField
                    name="status"
                    label={fr ? "Nouveau statut" : "New status"}
                    defaultValue={person.status}
                    choices={[
                      ["active", labels.active],
                      ["suspended", labels.suspended],
                      ["archived", labels.archived],
                    ]}
                  />
                  <Field name="reason" label={fr ? "Motif" : "Reason"} required maxLength={500} />
                </div>
              </GovernanceForm>
            )}
          </details>
        );
      })}
      {!people.length ? (
        <p>
          {fr
            ? "Aucune appartenance ne correspond à la recherche."
            : "No memberships match the search."}
        </p>
      ) : null}
      <h2>Invitations</h2>
      {invitationRows.map((item) => (
        <details className="governance-detail" key={item.id}>
          <summary>
            <strong>
              {item.firstName} {item.lastName}
            </strong>{" "}
            · {item.email} · {labels[item.state]}
          </summary>
          <p>{formatDateTime(locale, item.expiresAt, org.profile.timeZone)}</p>
          {canManage && item.status === "pending" ? (
            <GovernanceForm
              locale={locale}
              action={manageInvitationAction}
              label={fr ? "Appliquer" : "Apply"}
              confirm={
                fr ? "Confirmer cette action sur l’invitation ?" : "Confirm this invitation action?"
              }
            >
              <input type="hidden" name="invitationId" value={item.id} />
              <SelectField
                name="command"
                label="Action"
                choices={[
                  ["resend", fr ? "Renvoyer" : "Resend"],
                  ["cancel", fr ? "Annuler" : "Cancel"],
                ]}
              />
            </GovernanceForm>
          ) : null}
        </details>
      ))}
      {!invitationRows.length ? (
        <p>
          {fr
            ? "Aucune invitation ne correspond à la recherche."
            : "No invitations match the search."}
        </p>
      ) : null}
    </div>
  );
}
