import { auditEvents, memberships, sites, tenantRoles, users } from "@qualichain/db/schema";
import { permissionName, permissionsFor } from "@qualichain/domain";
import { formUuid } from "@qualichain/validation";
import { and, desc, eq, or, sql } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { organizationRoleAssignmentAction } from "@/actions/organization-governance";
import { PermissionPreview } from "@/components/governance-editors";
import { SelectField } from "@/components/governance-fields";
import { GovernanceForm } from "@/components/governance-form";
import { Card, PageHeader } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { getLocale, translateDynamic } from "@/lib/i18n";
import { projectRoleGrants } from "@/server/project-role-access";
import { actorHasPermission } from "@/server/services";
import { requireRequestContext } from "@/server/session";

export default async function UserDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { actor, db } = await requireRequestContext();
  if (actor.siteId || !actorHasPermission(actor, "user:read") || !formUuid.safeParse(id).success)
    notFound();
  const locale = await getLocale();
  const fr = locale === "fr";
  const rows = await db
    .select({
      member: memberships,
      name: users.displayName,
      email: users.email,
      profile: users.profile,
      active: users.isActive,
      site: sites.name,
      siteStatus: sites.status,
    })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .leftJoin(sites, and(eq(sites.id, memberships.siteId), eq(sites.tenantId, actor.tenantId)))
    .where(and(eq(memberships.tenantId, actor.tenantId), eq(memberships.userId, id)));
  const person = rows[0];
  if (!person) notFound();
  const available = rows.filter(
    ({ member, siteStatus }) =>
      person.active &&
      member.scopeEnabled &&
      member.status === "active" &&
      (!member.siteId || siteStatus === "active"),
  );
  const global = available.find(({ member }) => !member.siteId);
  const [roles, grants, history] = await Promise.all([
    db.select().from(tenantRoles).where(eq(tenantRoles.tenantId, actor.tenantId)),
    available.length
      ? projectRoleGrants(db, {
          userId: id,
          tenantId: actor.tenantId,
          role: "collaborator",
          siteId: null,
        })
      : Promise.resolve([]),
    actorHasPermission(actor, "audit:read")
      ? db
          .select()
          .from(auditEvents)
          .where(
            and(
              eq(auditEvents.tenantId, actor.tenantId),
              or(eq(auditEvents.entityId, id), eq(sql`${auditEvents.metadata}->>'userId'`, id)),
            ),
          )
          .orderBy(desc(auditEvents.occurredAt))
          .limit(25)
      : Promise.resolve([]),
  ]);
  const organizationRole = roles.find(
    ({ id, status }) => id === global?.member.organizationRoleId && status === "active",
  );
  const canManage =
    (global?.member.role === "collaborator" || global?.member.role === "admin_client") &&
    actorHasPermission(actor, "membership:manage");
  return (
    <>
      <PageHeader
        title={person.name}
        subtitle={person.email}
        actions={<Link href="/users">{fr ? "Utilisateurs" : "Users"}</Link>}
      />
      <Card title={fr ? "Appartenances et sites" : "Memberships and sites"}>
        <p>
          <strong>{fr ? "Poste professionnel" : "Job title"}</strong> ·{" "}
          {person.profile.jobTitle || "—"}
        </p>
        <ul className="governance-list">
          {rows.map(({ member, site }) => (
            <li key={member.id}>
              {translateDynamic(locale, `role.${member.role}`)} · {member.status} ·{" "}
              {member.industrialAccess
                ? (site ?? (fr ? "Tous les sites" : "All sites"))
                : fr
                  ? "Aucun accès industriel"
                  : "No industrial access"}
            </li>
          ))}
        </ul>
      </Card>
      <Card title={fr ? "Droits organisationnels" : "Organization rights"}>
        {available.length ? (
          <details>
            <summary>{fr ? "Droits des rôles système" : "System role rights"}</summary>
            <ul className="governance-list">
              {available.map(({ member, site }) => (
                <li key={member.id}>
                  <strong>
                    {translateDynamic(locale, `role.${member.role}`)}
                    {site ? ` · ${site}` : ""}
                  </strong>
                  <p>
                    {permissionsFor(member.role)
                      .filter((permission) => member.industrialAccess || permission !== "site:read")
                      .map((p) => permissionName(p, locale))
                      .join(" · ")}
                  </p>
                </li>
              ))}
            </ul>
          </details>
        ) : null}
        {organizationRole ? (
          <>
            <h3>{organizationRole.name}</h3>
            <PermissionPreview role={organizationRole} locale={locale} />
          </>
        ) : (
          <p>
            {fr
              ? "Aucun rôle organisationnel personnalisé actif."
              : "No active custom organization role."}
          </p>
        )}
        {canManage && (
          <GovernanceForm
            locale={locale}
            action={organizationRoleAssignmentAction}
            label={fr ? "Enregistrer le rôle" : "Save role"}
            confirm={fr ? "Appliquer ce rôle organisationnel ?" : "Apply this organization role?"}
          >
            <input type="hidden" name="userId" value={id} />
            <SelectField
              name="roleId"
              label={fr ? "Rôle organisationnel" : "Organization role"}
              defaultValue={organizationRole?.id ?? ""}
              choices={[
                ["", fr ? "Aucun rôle personnalisé" : "No custom role"],
                ...roles
                  .filter((role) => role.scope === "organization" && role.status === "active")
                  .map((role) => [role.id, role.name] as const),
              ]}
            />
          </GovernanceForm>
        )}
      </Card>
      <Card title={fr ? "Affectations de rôles projet" : "Project role assignments"}>
        {grants.length ? (
          [
            ...new Map(
              grants.map((grant) => [`${grant.projectId}:${grant.roleId}`, grant]),
            ).values(),
          ].map((grant) => (
            <details key={`${grant.projectId}:${grant.roleId}`} className="governance-detail">
              <summary>
                {grant.projectName} · {grant.roleName}
              </summary>
              <PermissionPreview
                role={roles.find((role) => role.id === grant.roleId)}
                locale={locale}
              />
            </details>
          ))
        ) : (
          <p>
            {fr ? "Aucun rôle personnalisé de projet actif." : "No active custom project role."}
          </p>
        )}
      </Card>
      {actorHasPermission(actor, "audit:read") && (
        <Card title={fr ? "Historique des modifications" : "Change history"}>
          {history.length ? (
            <ul className="governance-list">
              {history.map((entry) => (
                <li key={entry.id}>
                  {formatDateTime(locale, entry.occurredAt)} ·{" "}
                  {translateDynamic(locale, `audit.action.${entry.action}`)}
                </li>
              ))}
            </ul>
          ) : (
            <p>{fr ? "Aucune modification enregistrée." : "No changes recorded."}</p>
          )}
        </Card>
      )}
    </>
  );
}
