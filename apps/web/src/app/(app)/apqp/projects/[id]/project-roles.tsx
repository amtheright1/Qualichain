import {
  memberships,
  projectTeamMembers,
  projectTeamRoles,
  tenantRoles,
  users,
} from "@qualichain/db/schema";
import { and, asc, eq, isNull, or } from "drizzle-orm";
import { scopedRoleAssignmentAction } from "@/actions/organization-governance";
import { GovernanceForm } from "@/components/governance-form";
import { ProjectRoleAssignment } from "@/components/project-role-assignment";
import { type Locale, translateDynamic } from "@/lib/i18n/dictionaries";
import type { ProjectTeamMemberRow } from "@/server/apqp-services";
import {
  canDelegateProjectRole,
  projectTeamDelegation,
  protectedProjectTeamUsers,
} from "@/server/organization-governance";
import type { RequestContext } from "@/server/session";

export async function ProjectRoles({
  context,
  project,
  locale,
}: {
  context: RequestContext;
  project: {
    id: string;
    siteId: string | null;
    ownerUserId: string | null;
    teamMembers: ProjectTeamMemberRow[];
  };
  locale: Locale;
}) {
  const { actor, db } = context;
  const fr = locale === "fr";
  const conditions = and(
    eq(memberships.tenantId, actor.tenantId),
    eq(memberships.status, "active"),
    eq(memberships.scopeEnabled, true),
    eq(memberships.industrialAccess, true),
    eq(users.isActive, true),
    eq(users.platformAdmin, false),
    or(
      isNull(memberships.siteId),
      project.siteId ? eq(memberships.siteId, project.siteId) : undefined,
    ),
  );
  const [delegation, roles] = await Promise.all([
    projectTeamDelegation(db, actor, project.id),
    db
      .select({ role: tenantRoles, membershipId: projectTeamMembers.membershipId })
      .from(projectTeamRoles)
      .innerJoin(
        projectTeamMembers,
        and(
          eq(projectTeamMembers.id, projectTeamRoles.teamMemberId),
          eq(projectTeamMembers.tenantId, projectTeamRoles.tenantId),
        ),
      )
      .innerJoin(
        tenantRoles,
        and(
          eq(tenantRoles.id, projectTeamRoles.roleId),
          eq(tenantRoles.tenantId, projectTeamRoles.tenantId),
        ),
      )
      .where(
        and(
          eq(projectTeamRoles.tenantId, actor.tenantId),
          eq(projectTeamMembers.projectId, project.id),
        ),
      )
      .orderBy(asc(tenantRoles.name)),
  ]);
  const protectedUsers =
    delegation && !delegation.administrator
      ? await protectedProjectTeamUsers(db, actor.tenantId, project.id, project.ownerUserId)
      : new Set<string>();
  const canEdit = (member: { userId: string; roleManaged?: boolean }) =>
    member.userId !== actor.userId &&
    (delegation?.administrator ||
      (delegation && !protectedUsers.has(member.userId) && member.roleManaged !== false));
  const [members, catalog] = delegation
    ? await Promise.all([
        db
          .select({
            id: memberships.id,
            userId: users.id,
            label: users.displayName,
            email: users.email,
            suggestion: memberships.suggestedProjectRoleId,
          })
          .from(memberships)
          .innerJoin(users, eq(users.id, memberships.userId))
          .where(conditions)
          .orderBy(asc(users.displayName)),
        db
          .select()
          .from(tenantRoles)
          .where(
            and(
              eq(tenantRoles.tenantId, actor.tenantId),
              eq(tenantRoles.scope, "project"),
              eq(tenantRoles.status, "active"),
            ),
          )
          .orderBy(asc(tenantRoles.name)),
      ])
    : [[], []];
  const delegable = delegation
    ? catalog.filter((role) => canDelegateProjectRole(delegation, role))
    : [];
  const eligible = members
    .filter((member) =>
      canEdit({
        ...member,
        roleManaged: project.teamMembers.find((entry) => entry.membershipId === member.id)
          ?.roleManaged,
      }),
    )
    .map((member) => ({ ...member, label: `${member.label} · ${member.email}` }));
  return (
    <div className="stack">
      {project.teamMembers.map((member) => {
        const assigned = roles
          .filter((entry) => entry.membershipId === member.membershipId)
          .map(({ role }) => role);
        const editable = Boolean(
          delegation &&
            canEdit(member) &&
            assigned.every((role) => canDelegateProjectRole(delegation, role)),
        );
        const candidate = eligible.find(({ id }) => id === member.membershipId);
        const alternatives = delegable.filter((role) => !assigned.some(({ id }) => id === role.id));
        return (
          <article className="governance-detail" key={member.id}>
            <strong>{member.displayName}</strong>
            {member.userId === project.ownerUserId && (
              <span className="badge tone-teal">{fr ? "Chef de projet" : "Project lead"}</span>
            )}
            <dl className="governance-review">
              <dt>{fr ? "Poste professionnel" : "Job title"}</dt>
              <dd>{member.jobTitle || "—"}</dd>
              <dt>{fr ? "Appartenance" : "Membership"}</dt>
              <dd>{translateDynamic(locale, `role.${member.role}`)}</dd>
              <dt>{fr ? "Rôles dans le projet" : "Project roles"}</dt>
              <dd>
                {assigned.length
                  ? assigned
                      .map((role) =>
                        role.status === "active"
                          ? role.name
                          : `${role.name} (${fr ? "inactif" : "inactive"})`,
                      )
                      .join(" · ")
                  : fr
                    ? "Accès hérité du rôle système"
                    : "Access inherited from system role"}
              </dd>
            </dl>
            {delegation &&
              canEdit(member) &&
              assigned.map(
                (role) =>
                  canDelegateProjectRole(delegation, role) && (
                    <details key={role.id}>
                      <summary>
                        {role.name} · {fr ? "Modifier l’affectation" : "Change assignment"}
                      </summary>
                      {candidate && alternatives.length > 0 && (
                        <ProjectRoleAssignment
                          projectId={project.id}
                          locale={locale}
                          roles={alternatives}
                          members={[candidate]}
                          replaceRoleId={role.id}
                        />
                      )}
                      <GovernanceForm
                        locale={locale}
                        action={scopedRoleAssignmentAction}
                        className="governance-assignment"
                        label={fr ? "Retirer le rôle" : "Remove role"}
                      >
                        <input type="hidden" name="projectId" value={project.id} />
                        <input type="hidden" name="membershipId" value={member.membershipId} />
                        <input type="hidden" name="roleId" value={role.id} />
                        <input type="hidden" name="remove" value="1" />
                      </GovernanceForm>
                    </details>
                  ),
              )}
            {editable && (
              <GovernanceForm
                locale={locale}
                action={scopedRoleAssignmentAction}
                className="governance-assignment"
                label={fr ? "Retirer de l’équipe" : "Remove from team"}
                confirm={
                  fr
                    ? "Retirer ce membre et ses affectations de ce projet ?"
                    : "Remove this member and their assignments from this project?"
                }
              >
                <input type="hidden" name="projectId" value={project.id} />
                <input type="hidden" name="membershipId" value={member.membershipId} />
                <input type="hidden" name="remove" value="1" />
              </GovernanceForm>
            )}
          </article>
        );
      })}
      {delegation &&
        (delegable.length && eligible.length ? (
          <ProjectRoleAssignment
            projectId={project.id}
            locale={locale}
            roles={delegable}
            members={eligible}
            canDesignateLead={delegation.administrator}
          />
        ) : (
          <p>
            {fr
              ? "Aucun rôle délégable ou membre éligible pour ce projet."
              : "No delegable role or eligible member for this project."}
          </p>
        ))}
    </div>
  );
}
