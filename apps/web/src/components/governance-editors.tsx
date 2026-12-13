"use client";

import type { sites, tenantRoles } from "@qualichain/db/schema";
import {
  ORGANIZATION_PERMISSION_GROUP,
  type Permission,
  PROJECT_PERMISSION_GROUPS,
  permissionsFor,
  ROLE_LABEL_KEYS,
  type ROLES,
  updatePermissionSelection,
} from "@qualichain/domain";
import { SITE_TYPES } from "@qualichain/validation";
import { useCallback, useState } from "react";
import { inviteAction, saveRoleAction, saveSiteAction } from "@/actions/organization-governance";
import { CountryField, Field, PersonFields, SelectField } from "@/components/governance-fields";
import { GovernanceForm } from "@/components/governance-form";
import { type Locale, translateDynamic } from "@/lib/i18n/dictionaries";

type SiteOption = { id: string; name: string; code: string };
type RoleOption = Pick<typeof tenantRoles.$inferSelect, "id" | "name" | "scope" | "permissions">;

const permissionLabels = [...PROJECT_PERMISSION_GROUPS, ORGANIZATION_PERMISSION_GROUP].flatMap(
  ({ capabilities }) => capabilities,
);

export function PermissionPreview({ role, locale }: { role?: RoleOption; locale: Locale }) {
  if (!role) return null;
  return (
    <ul className="governance-list">
      {permissionLabels
        .filter(({ permission }) => role.permissions.includes(permission))
        .map(({ permission, label }) => (
          <li key={permission}>{label[locale === "fr" ? 0 : 1]}</li>
        ))}
    </ul>
  );
}

export function SiteChoices({
  locale,
  sites: options,
  selected = [],
  explicit = false,
}: {
  locale: Locale;
  sites: SiteOption[];
  selected?: (string | null)[];
  explicit?: boolean;
}) {
  const fr = locale === "fr";
  return (
    <fieldset className="governance-fieldset">
      <legend>{fr ? "Sites autorisés" : "Authorized sites"}</legend>
      {explicit ? null : (
        <p className="field-hint">
          {fr
            ? "Sans sélection, l’accès s’applique à tous les sites."
            : "Leave all unchecked to authorize all sites."}
        </p>
      )}
      <div className="governance-checks">
        {options.map((site) => (
          <label className="governance-check" key={site.id}>
            <input
              type="checkbox"
              name="siteIds"
              value={site.id}
              defaultChecked={selected.includes(site.id)}
            />
            {site.code} · {site.name}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function SiteScopeEditor({
  locale,
  options,
  selected,
  industrialAccess,
}: {
  locale: Locale;
  options: SiteOption[];
  selected: (string | null)[];
  industrialAccess: boolean;
}) {
  const fr = locale === "fr";
  const [scope, setScope] = useState(
    !industrialAccess ? "none" : selected.includes(null) ? "all" : "selected",
  );
  return (
    <>
      <label className="field">
        <span>{fr ? "Périmètre des sites" : "Site scope"}</span>
        <select
          name="siteScope"
          value={scope}
          onChange={(event) => setScope(event.currentTarget.value)}
        >
          <option value="none">{fr ? "Aucun accès industriel" : "No industrial access"}</option>
          <option value="selected" disabled={!options.length}>
            {fr ? "Sites sélectionnés" : "Selected sites"}
          </option>
          <option value="all">{fr ? "Tous les sites" : "All sites"}</option>
        </select>
      </label>
      {scope === "selected" && (
        <SiteChoices locale={locale} sites={options} selected={selected} explicit />
      )}
    </>
  );
}

export function InvitationEditor({
  locale,
  sites: options,
  roles = [],
}: {
  locale: Locale;
  sites: SiteOption[];
  roles?: RoleOption[];
}) {
  const fr = locale === "fr";
  const [siteScope, setSiteScope] = useState("none");
  const [admin, setAdmin] = useState(false);
  const [organization, setOrganization] = useState("");
  const [project, setProject] = useState("");
  return (
    <GovernanceForm
      locale={locale}
      action={inviteAction}
      label={fr ? "Créer l’invitation" : "Create invitation"}
    >
      <PersonFields locale={locale} />
      <div className="form-grid">
        <Field
          name="email"
          type="email"
          label={fr ? "E-mail professionnel" : "Business email"}
          required
          maxLength={254}
        />
        <label className="field">
          <span>{fr ? "Type d’appartenance" : "Membership type"}</span>
          <select
            name="administrator"
            value={admin ? "1" : "0"}
            onChange={(event) => setAdmin(event.currentTarget.value === "1")}
          >
            <option value="0">{fr ? "Collaborateur" : "Collaborator"}</option>
            <option value="1">
              {fr ? "Administrateur de l’organisation" : "Organization administrator"}
            </option>
          </select>
        </label>
      </div>
      {admin ? (
        <input type="hidden" name="siteScope" value="all" />
      ) : (
        <label className="field">
          <span>{fr ? "Périmètre des sites" : "Site scope"}</span>
          <select
            name="siteScope"
            value={siteScope}
            onChange={(event) => setSiteScope(event.currentTarget.value)}
          >
            <option value="none">{fr ? "Aucun accès industriel" : "No industrial access"}</option>
            <option value="selected" disabled={!options.length}>
              {fr ? "Sites sélectionnés" : "Selected sites"}
            </option>
            <option value="all">{fr ? "Tous les sites" : "All sites"}</option>
          </select>
        </label>
      )}
      {!admin && siteScope === "selected" && (
        <SiteChoices locale={locale} sites={options} explicit />
      )}
      {!admin && siteScope !== "selected" && (
        <label className="field">
          <span>{fr ? "Rôle organisationnel" : "Organization role"}</span>
          <select
            name="organizationRoleId"
            value={organization}
            onChange={(event) => setOrganization(event.currentTarget.value)}
          >
            <option value="">{fr ? "Aucun rôle personnalisé" : "No custom role"}</option>
            {roles
              .filter(({ scope }) => scope === "organization")
              .map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
          </select>
        </label>
      )}
      {!admin && siteScope !== "selected" && (
        <PermissionPreview role={roles.find(({ id }) => id === organization)} locale={locale} />
      )}
      {(admin || siteScope !== "none") && (
        <>
          <label className="field">
            <span>{fr ? "Rôle de projet suggéré" : "Suggested project role"}</span>
            <select
              name="suggestedProjectRoleId"
              value={project}
              onChange={(event) => setProject(event.currentTarget.value)}
            >
              <option value="">
                {fr ? "Aucun rôle de projet pour le moment" : "No project role for now"}
              </option>
              {roles
                .filter(({ scope }) => scope === "project")
                .map(({ id, name }) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
            </select>
          </label>
          <small>
            {fr
              ? "La suggestion sera disponible lors d’une affectation à un projet."
              : "The suggestion will be available when assigning a project."}
          </small>
          <PermissionPreview role={roles.find(({ id }) => id === project)} locale={locale} />
        </>
      )}
      <label className="field">
        <span>{fr ? "Message personnalisé" : "Personal message"}</span>
        <textarea name="message" rows={3} maxLength={600} />
      </label>
    </GovernanceForm>
  );
}

export function SiteEditor({
  locale,
  site,
  defaults,
  managers = [],
}: {
  locale: Locale;
  site?: typeof sites.$inferSelect;
  defaults?: { country?: string; timeZone?: string };
  managers?: { id: string; name: string }[];
}) {
  const fr = locale === "fr";
  const profile = site?.profile ?? {};
  const types = fr
    ? ["Usine", "Laboratoire", "Siège", "Entrepôt", "Autre"]
    : ["Factory", "Laboratory", "Headquarters", "Warehouse", "Other"];
  return (
    <GovernanceForm
      locale={locale}
      action={saveSiteAction}
      label={
        site
          ? fr
            ? "Enregistrer les modifications"
            : "Save changes"
          : fr
            ? "Créer le site"
            : "Create site"
      }
      confirm={
        site
          ? fr
            ? "Appliquer les modifications à ce site ?"
            : "Apply changes to this site?"
          : undefined
      }
    >
      {site ? <input type="hidden" name="id" value={site.id} /> : null}
      <div className="form-grid">
        <Field
          name="code"
          label={fr ? "Code du site" : "Site code"}
          defaultValue={site?.code}
          required
          minLength={2}
          maxLength={12}
          pattern="[A-Za-z0-9\-]{2,12}"
        />
        <Field
          name="name"
          label={fr ? "Nom du site" : "Site name"}
          defaultValue={site?.name}
          required
          maxLength={120}
        />
        <SelectField
          name="type"
          label={fr ? "Type de site" : "Site type"}
          defaultValue={profile.type ?? "factory"}
          choices={SITE_TYPES.map((type, i) => [type, types[i] ?? type])}
        />
        <CountryField locale={locale} value={profile.country ?? defaults?.country} />
        <Field
          name="city"
          label={fr ? "Ville" : "City"}
          defaultValue={profile.city}
          required
          maxLength={120}
        />
        <Field
          name="address"
          label={fr ? "Adresse" : "Address"}
          defaultValue={profile.address}
          maxLength={250}
        />
        <Field
          name="manager"
          label={fr ? "Responsable (nom de contact)" : "Site manager (contact name)"}
          defaultValue={profile.manager}
          maxLength={120}
        />
        <SelectField
          name="managerUserId"
          label={fr ? "Compte du responsable" : "Manager account"}
          defaultValue={profile.managerUserId ?? ""}
          choices={[
            ["", fr ? "Affecter plus tard" : "Assign later"],
            ...[...new Map(managers.map((manager) => [manager.id, manager])).values()].map(
              ({ id, name }) => [id, name] as const,
            ),
          ]}
        />
        <Field
          name="timeZone"
          label={fr ? "Fuseau horaire IANA" : "IANA time zone"}
          defaultValue={profile.timeZone}
          placeholder={defaults?.timeZone ?? "UTC"}
          maxLength={100}
        />
        {site ? (
          <SelectField
            name="status"
            label={fr ? "Statut" : "Status"}
            defaultValue={site.status}
            choices={
              site.status === "archived"
                ? [["archived", fr ? "Archivé" : "Archived"]]
                : [
                    ["active", fr ? "Actif" : "Active"],
                    ["inactive", fr ? "Inactif" : "Inactive"],
                    ["archived", fr ? "Archivé" : "Archived"],
                  ]
            }
          />
        ) : (
          <input type="hidden" name="status" value="active" />
        )}
      </div>
      <label className="field">
        <span>Description</span>
        <textarea name="description" rows={3} maxLength={500} defaultValue={profile.description} />
      </label>
    </GovernanceForm>
  );
}

export function RoleEditor({
  locale,
  role,
  duplicate,
  template,
}: {
  locale: Locale;
  role?: typeof tenantRoles.$inferSelect;
  duplicate?: typeof tenantRoles.$inferSelect;
  template?: (typeof ROLES)[number];
}) {
  const fr = locale === "fr";
  const initial = role ?? duplicate;
  const [scope, setScope] = useState(initial?.scope ?? "project");
  const [selected, setSelected] = useState<readonly Permission[]>(
    initial?.permissions ?? (template ? permissionsFor(template) : []),
  );
  const [search, setSearch] = useState("");
  const resetCreation = useCallback(() => {
    setSelected([]);
    setSearch("");
  }, []);
  const groups = scope === "project" ? PROJECT_PERMISSION_GROUPS : [ORGANIZATION_PERMISSION_GROUP];
  const listed = groups.flatMap((group) => group.capabilities);
  const selectedCount = listed.filter(({ permission }) => selected.includes(permission)).length;

  function toggle(permissions: readonly Permission[], checked: boolean) {
    setSelected((current) => updatePermissionSelection(current, permissions, checked, listed));
  }
  return (
    <GovernanceForm
      locale={locale}
      action={saveRoleAction}
      onSuccess={role ? undefined : resetCreation}
      label={
        role ? (fr ? "Enregistrer le rôle" : "Save role") : fr ? "Créer le rôle" : "Create role"
      }
      confirm={
        role
          ? fr
            ? "Appliquer la modification aux affectations de ce rôle ?"
            : "Apply the change to this role’s assignments?"
          : undefined
      }
    >
      {role ? <input type="hidden" name="id" value={role.id} /> : null}
      <Field
        name="name"
        label={fr ? "Nom du rôle" : "Role name"}
        defaultValue={
          role?.name ??
          (duplicate
            ? `${duplicate.name.slice(0, 66)} (${fr ? "copie" : "copy"})`
            : template
              ? translateDynamic(locale, ROLE_LABEL_KEYS[template])
              : undefined)
        }
        required
        maxLength={80}
      />
      <Field
        name="description"
        label="Description"
        defaultValue={initial?.description}
        maxLength={300}
      />
      {role ? (
        <input type="hidden" name="scope" value={scope} />
      ) : (
        <label className="field">
          <span>{fr ? "Périmètre du rôle" : "Role scope"}</span>
          <select
            name="scope"
            value={scope}
            onChange={(event) => {
              setScope(event.currentTarget.value === "organization" ? "organization" : "project");
              setSelected([]);
            }}
          >
            <option value="project">{fr ? "Projet" : "Project"}</option>
            <option value="organization">Organisation</option>
          </select>
        </label>
      )}
      <label className="field">
        <span>{fr ? "Rechercher une permission" : "Find a permission"}</span>
        <input
          value={search}
          onChange={(event) => setSearch(event.currentTarget.value)}
          type="search"
        />
      </label>
      <p role="status">
        {selectedCount} {fr ? "permissions sélectionnées" : "permissions selected"}
      </p>
      {groups.map(({ module, capabilities }) => {
        const visible = capabilities.filter(({ label, permission }) =>
          `${module} ${label[fr ? 0 : 1]} ${permission}`
            .toLocaleLowerCase()
            .includes(search.trim().toLocaleLowerCase()),
        );
        return (
          visible.length > 0 && (
            <fieldset className="governance-fieldset" key={module}>
              <legend>{module}</legend>
              {!search && (
                <div className="toolbar permission-toolbar">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      const sensitive = visible.some(
                        ({ permission }) =>
                          permission.endsWith(":manage") ||
                          permission === "project:team_manage" ||
                          permission === "quality:write" ||
                          permission === "audit:read",
                      );
                      if (
                        !sensitive ||
                        window.confirm(
                          fr
                            ? "Inclure les droits sensibles de ce module ?"
                            : "Include sensitive permissions for this module?",
                        )
                      )
                        toggle(
                          visible.map(({ permission }) => permission),
                          true,
                        );
                    }}
                  >
                    {fr ? "Tout sélectionner" : "Select all"}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() =>
                      toggle(
                        visible.map(({ permission }) => permission),
                        false,
                      )
                    }
                  >
                    {fr ? "Tout désélectionner" : "Clear selection"}
                  </button>
                </div>
              )}
              <div className="permission-matrix">
                {visible.map(({ permission, label, description, requires }) => (
                  <label className="permission-option" key={permission}>
                    <input
                      type="checkbox"
                      checked={selected.includes(permission)}
                      onChange={(event) => toggle([permission], event.currentTarget.checked)}
                    />
                    <span className="permission-copy">
                      <strong>{label[fr ? 0 : 1]}</strong>
                      {description && <span className="field-hint">{description[fr ? 0 : 1]}</span>}
                      {requires && (
                        <small className="field-hint">
                          {fr ? "Active aussi " : "Also enables "}
                          {requires
                            .map(
                              (dependency) =>
                                listed.find((item) => item.permission === dependency)?.label[
                                  fr ? 0 : 1
                                ],
                            )
                            .join(fr ? " et " : " and ")}
                          .
                        </small>
                      )}
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          )
        );
      })}
      {listed
        .filter(({ permission }) => selected.includes(permission))
        .map(({ permission }) => (
          <input key={permission} type="hidden" name="permissions" value={permission} />
        ))}
      <SelectField
        name="status"
        label={fr ? "Statut" : "Status"}
        defaultValue={role?.status ?? "active"}
        choices={[
          ["active", fr ? "Actif" : "Active"],
          ["inactive", fr ? "Inactif" : "Inactive"],
          ["archived", fr ? "Archivé" : "Archived"],
        ]}
      />
    </GovernanceForm>
  );
}
