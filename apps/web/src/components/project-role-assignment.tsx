"use client";

import type { tenantRoles } from "@qualichain/db/schema";
import { useState } from "react";
import { scopedRoleAssignmentAction } from "@/actions/organization-governance";
import { PermissionPreview } from "@/components/governance-editors";
import { GovernanceForm } from "@/components/governance-form";
import type { Locale } from "@/lib/i18n/dictionaries";

export function ProjectRoleAssignment({
  projectId,
  locale,
  members,
  roles,
  replaceRoleId,
  canDesignateLead = false,
}: {
  projectId: string;
  locale: Locale;
  members: { id: string; label: string; suggestion: string | null }[];
  roles: Pick<typeof tenantRoles.$inferSelect, "id" | "name" | "scope" | "permissions">[];
  replaceRoleId?: string;
  canDesignateLead?: boolean;
}) {
  const fr = locale === "fr";
  const [memberId, setMemberId] = useState("");
  const [roleId, setRoleId] = useState("");
  return (
    <GovernanceForm
      locale={locale}
      action={scopedRoleAssignmentAction}
      label={
        replaceRoleId
          ? fr
            ? "Remplacer le rôle"
            : "Replace role"
          : fr
            ? "Attribuer le rôle"
            : "Assign role"
      }
      confirm={
        fr
          ? "Attribuer ce rôle et appliquer les permissions de projet à cette appartenance ?"
          : "Assign this role and apply project permissions to this membership?"
      }
    >
      <input type="hidden" name="projectId" value={projectId} />
      {replaceRoleId ? (
        <>
          <input type="hidden" name="membershipId" value={members[0]?.id} />
          <input type="hidden" name="replaceRoleId" value={replaceRoleId} />
        </>
      ) : (
        <label className="field">
          <span>{fr ? "Membre actif" : "Active member"}</span>
          <select
            required
            name="membershipId"
            value={memberId}
            onChange={(event) => {
              const id = event.currentTarget.value;
              const suggestion = members.find((member) => member.id === id)?.suggestion;
              setMemberId(id);
              setRoleId(roles.some((role) => role.id === suggestion) ? (suggestion ?? "") : "");
            }}
          >
            <option value="">{fr ? "Sélectionner un membre" : "Select a member"}</option>
            {members.map(({ id, label }) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="field">
        <span>{fr ? "Rôle de projet" : "Project role"}</span>
        <select
          required
          name="roleId"
          value={roleId}
          onChange={(event) => setRoleId(event.currentTarget.value)}
        >
          <option value="">{fr ? "Sélectionner un rôle" : "Select a role"}</option>
          {roles.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <PermissionPreview role={roles.find(({ id }) => id === roleId)} locale={locale} />
      {canDesignateLead &&
        roles.find(({ id }) => id === roleId)?.permissions.includes("project:team_manage") && (
          <label className="governance-check">
            <input type="checkbox" name="designateLead" value="1" />
            {fr ? "Désigner comme chef de projet" : "Designate as project lead"}
          </label>
        )}
    </GovernanceForm>
  );
}
