import {
  memberships,
  projects,
  projectTeamMembers,
  projectTeamRoles,
  tenantRoles,
  users,
} from "@qualichain/db/schema";
import { hasPermission, isRole, permissionsFor, ROLE_LABEL_KEYS, ROLES } from "@qualichain/domain";
import { and, asc, eq, ne } from "drizzle-orm";
import Link from "next/link";
import { scopedRoleAssignmentAction } from "@/actions/organization-governance";
import { RoleEditor } from "@/components/governance-editors";
import { SelectField } from "@/components/governance-fields";
import { GovernanceForm } from "@/components/governance-form";
import { AccessDenied, Card, PageHeader } from "@/components/ui";
import { createTranslator, getLocale, translateDynamic } from "@/lib/i18n";
import { requireRequestContext } from "@/server/session";

export default async function RolesPage({
  searchParams,
}: {
  searchParams: Promise<{ template?: string; duplicate?: string; q?: string }>;
}) {
  const context = await requireRequestContext();
  const [locale, { template, duplicate, q }] = await Promise.all([getLocale(), searchParams]);
  const fr = locale === "fr";
  const t = createTranslator(locale);
  if (!hasPermission(context.actor.role, "tenant:manage") || context.actor.siteId) {
    return (
      <AccessDenied
        title={t("common.forbiddenTitle")}
        body={t("common.forbiddenBody")}
        backLabel={t("common.backToDashboard")}
      />
    );
  }
  const id = context.actor.tenantId;
  const [roles, projectOptions, people, assignments] = await Promise.all([
    context.db
      .select()
      .from(tenantRoles)
      .where(eq(tenantRoles.tenantId, id))
      .orderBy(asc(tenantRoles.name)),
    context.db
      .select({ id: projects.id, name: projects.name, code: projects.code })
      .from(projects)
      .where(eq(projects.tenantId, id))
      .orderBy(asc(projects.code)),
    context.db
      .select({
        id: memberships.id,
        name: users.displayName,
        email: users.email,
        siteId: memberships.siteId,
      })
      .from(memberships)
      .innerJoin(users, eq(users.id, memberships.userId))
      .where(
        and(
          eq(memberships.tenantId, id),
          eq(memberships.status, "active"),
          eq(memberships.scopeEnabled, true),
          eq(memberships.industrialAccess, true),
          eq(users.isActive, true),
          eq(users.platformAdmin, false),
          ne(users.id, context.actor.userId),
        ),
      ),
    context.db
      .select({
        roleId: projectTeamRoles.roleId,
        projectId: projects.id,
        project: projects.name,
        memberId: memberships.id,
        userId: users.id,
        user: users.displayName,
      })
      .from(projectTeamRoles)
      .innerJoin(
        projectTeamMembers,
        and(
          eq(projectTeamMembers.id, projectTeamRoles.teamMemberId),
          eq(projectTeamMembers.tenantId, id),
        ),
      )
      .innerJoin(
        projects,
        and(eq(projects.id, projectTeamMembers.projectId), eq(projects.tenantId, id)),
      )
      .innerJoin(
        memberships,
        and(eq(memberships.id, projectTeamMembers.membershipId), eq(memberships.tenantId, id)),
      )
      .innerJoin(users, eq(users.id, memberships.userId))
      .where(eq(projectTeamRoles.tenantId, id)),
  ]);
  const search = typeof q === "string" ? q.trim().slice(0, 80) : "";
  const shown = roles.filter((role) =>
    role.name.toLocaleLowerCase().includes(search.toLocaleLowerCase()),
  );
  const available = roles.filter((role) => role.status === "active" && role.scope === "project");
  return (
    <div className="stack">
      <PageHeader
        title={fr ? "Rôles et permissions" : "Roles and permissions"}
        subtitle={
          fr
            ? "Configurez les rôles de l’organisation et les responsabilités par projet."
            : "Configure organization roles and project responsibilities."
        }
      />
      <Card title={fr ? "Rôles système" : "System roles"}>
        <div className="governance-checks">
          {ROLES.map((role) => (
            <Link
              href={`/roles?template=${role}#create-role`}
              className="btn btn-secondary btn-sm"
              key={role}
              title={permissionsFor(role).join(", ")}
            >
              {translateDynamic(locale, ROLE_LABEL_KEYS[role])} ↗
            </Link>
          ))}
        </div>
      </Card>
      <Card id="create-role" title={fr ? "Créer un rôle" : "Create a role"}>
        <RoleEditor
          key={duplicate ?? template}
          duplicate={roles.find((role) => role.id === duplicate)}
          locale={locale}
          template={isRole(template) ? template : undefined}
        />
      </Card>
      <form className="governance-filters">
        <label className="field">
          <span>{fr ? "Rechercher un rôle" : "Find a role"}</span>
          <input type="search" name="q" defaultValue={search} maxLength={80} />
        </label>
        <button type="submit" className="btn btn-secondary">
          {fr ? "Rechercher" : "Search"}
        </button>
      </form>
      {shown.map((role) => (
        <details className="governance-detail" key={role.id}>
          <summary>
            <strong>{role.name}</strong> ·{" "}
            {role.scope === "project" ? (fr ? "Projet" : "Project") : "Organisation"} ·{" "}
            {role.permissions.length} {fr ? "permissions" : "permissions"} ·{" "}
            {role.status === "active"
              ? fr
                ? "Actif"
                : "Active"
              : role.status === "archived"
                ? fr
                  ? "Archivé"
                  : "Archived"
                : fr
                  ? "Inactif"
                  : "Inactive"}
          </summary>
          <p>{role.description}</p>
          <p>
            {assignments.filter((entry) => entry.roleId === role.id).length}{" "}
            {fr ? "affectations projet" : "project assignments"}
          </p>
          <Link href={`/roles?duplicate=${role.id}#create-role`}>
            {fr ? "Dupliquer" : "Duplicate"}
          </Link>
          {role.status !== "archived" ? <RoleEditor locale={locale} role={role} /> : null}
          <h3>{fr ? "Affectations" : "Assignments"}</h3>
          {assignments
            .filter((entry) => entry.roleId === role.id)
            .map((entry) =>
              entry.userId === context.actor.userId ? (
                <p key={`${entry.memberId}-${entry.projectId}`}>
                  {entry.project} · {entry.user}
                </p>
              ) : (
                <GovernanceForm
                  locale={locale}
                  className="governance-assignment"
                  key={`${entry.memberId}-${entry.projectId}`}
                  action={scopedRoleAssignmentAction}
                  label={fr ? "Retirer" : "Remove"}
                  confirm={fr ? "Retirer cette affectation ?" : "Remove this assignment?"}
                >
                  <input type="hidden" name="projectId" value={entry.projectId} />
                  <input type="hidden" name="membershipId" value={entry.memberId} />
                  <input type="hidden" name="roleId" value={role.id} />
                  <input type="hidden" name="remove" value="1" />
                  <span>
                    {entry.project} · {entry.user}
                  </span>
                </GovernanceForm>
              ),
            )}
        </details>
      ))}
      {available.length && projectOptions.length && people.length ? (
        <Card title={fr ? "Affecter un rôle à un projet" : "Assign a role to a project"}>
          <GovernanceForm
            locale={locale}
            action={scopedRoleAssignmentAction}
            label={fr ? "Affecter" : "Assign"}
          >
            <SelectField
              name="projectId"
              label={fr ? "Projet" : "Project"}
              choices={projectOptions.map((project) => [
                project.id,
                `${project.code} · ${project.name}`,
              ])}
            />
            <SelectField
              name="membershipId"
              label={fr ? "Collaborateur" : "Collaborator"}
              choices={people.map((person) => [person.id, `${person.name} · ${person.email}`])}
            />
            <SelectField
              name="roleId"
              label={fr ? "Rôle attribué" : "Assigned role"}
              choices={available.map((role) => [role.id, role.name])}
            />
          </GovernanceForm>
        </Card>
      ) : (
        <p>
          {fr
            ? "Un rôle actif, un projet et une appartenance active sont nécessaires pour créer une affectation."
            : "An active role, project and active membership are required for an assignment."}
        </p>
      )}
    </div>
  );
}
