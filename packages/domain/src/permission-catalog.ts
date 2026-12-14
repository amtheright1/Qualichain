import type { Permission } from "./permissions";

type Labels = readonly [fr: string, en: string];
type Capability = {
  permission: Permission;
  label: Labels;
  description?: Labels;
  requires?: readonly Permission[];
};
type Group = { module: string; capabilities: readonly Capability[] };

export function updatePermissionSelection(
  current: readonly Permission[],
  selected: readonly Permission[],
  checked: boolean,
  catalog: readonly Capability[],
) {
  const next = new Set(current);
  const add = (permission: Permission) => {
    next.add(permission);
    for (const dependency of catalog.find((item) => item.permission === permission)?.requires ??
      []) {
      if (!next.has(dependency)) add(dependency);
    }
  };
  const remove = (permission: Permission) => {
    next.delete(permission);
    for (const capability of catalog) {
      if (next.has(capability.permission) && capability.requires?.includes(permission))
        remove(capability.permission);
    }
  };
  for (const permission of selected) {
    if (checked) add(permission);
    else remove(permission);
  }
  return [...next];
}

const referenceContextCapabilities: readonly Capability[] = [
  {
    permission: "reference:context_read",
    label: ["Consulter le référentiel dans ce périmètre", "View reference data in this scope"],
    description: [
      "Consulter les révisions et spécifications rattachées à ce périmètre.",
      "View the revisions and specifications linked to this scope.",
    ],
  },
  {
    permission: "reference:reuse",
    label: ["Rattacher une révision au périmètre", "Link a revision to the scope"],
    description: [
      "Dans un projet, réutiliser une révision approuvée mise à disposition du site.",
      "In a project, reuse an approved revision made available to the site.",
    ],
    requires: ["reference:context_read"],
  },
  {
    permission: "reference:apply",
    label: ["Planifier l’application d’une révision", "Schedule revision applicability"],
    description: [
      "Planifier ou clôturer une période dans le périmètre autorisé.",
      "Schedule or close an applicability period within the authorized scope.",
    ],
    requires: ["reference:context_read"],
  },
];

export const PROJECT_PERMISSION_GROUPS: readonly Group[] = [
  {
    module: "APQP",
    capabilities: [
      {
        permission: "apqp:read",
        label: ["Consulter les projets affectés", "View assigned projects"],
        description: [
          "Ouvrir le projet, ses phases et ses livrables.",
          "Open the project, phases and deliverables.",
        ],
      },
      {
        permission: "apqp:manage",
        label: ["Modifier le planning et les livrables", "Edit schedules and deliverables"],
        description: [
          "Mettre à jour les dates et le suivi des livrables du projet.",
          "Update project dates and track deliverables.",
        ],
        requires: ["apqp:read"],
      },
      {
        permission: "project:team_manage",
        label: ["Gérer l’équipe du projet", "Manage the project team"],
        description: [
          "Ajouter ou retirer des membres et modifier leurs rôles dans ce projet, dans la limite des droits délégables.",
          "Add or remove members and change their roles in this project within your delegation rights.",
        ],
        requires: ["apqp:read"],
      },
    ],
  },
  {
    module: "AMDEC / FMEA",
    capabilities: [
      { permission: "fmea:read", label: ["Consulter les AMDEC du projet", "View project FMEAs"] },
      {
        permission: "fmea:manage",
        label: ["Modifier les AMDEC en cours", "Edit draft FMEAs"],
        requires: ["fmea:read"],
      },
    ],
  },
  {
    module: "Plan de surveillance / Control plan",
    capabilities: [
      {
        permission: "control_plan:read",
        label: ["Consulter les plans et leurs sources AMDEC", "View plans and their FMEA sources"],
        requires: ["fmea:read"],
      },
      {
        permission: "control_plan:manage",
        label: ["Modifier les plans en brouillon", "Edit draft control plans"],
        requires: ["control_plan:read"],
      },
    ],
  },
  {
    module: "MSA",
    capabilities: [
      {
        permission: "msa:read",
        label: [
          "Évaluer la validité MSA pour une caractéristique du projet",
          "Assess MSA validity for a project characteristic",
        ],
      },
      {
        permission: "msa:manage",
        label: [
          "Enregistrer des études MSA liées au projet",
          "Record MSA studies linked to the project",
        ],
        requires: ["msa:read"],
      },
    ],
  },
  {
    module: "SPC",
    capabilities: [
      {
        permission: "quality:read",
        label: [
          "Consulter les mesures et cartes du projet",
          "View project measurements and charts",
        ],
        requires: ["msa:read"],
      },
      {
        permission: "quality:write",
        label: [
          "Enregistrer des mesures et études de capabilité",
          "Record measurements and capability studies",
        ],
        requires: ["quality:read", "msa:read"],
      },
    ],
  },
  {
    module: "PPAP",
    capabilities: [
      {
        permission: "ppap:read",
        label: ["Consulter les dossiers PPAP du projet", "View project PPAP submissions"],
      },
      {
        permission: "ppap:manage",
        label: ["Préparer les dossiers PPAP du projet", "Prepare project PPAP submissions"],
        requires: ["ppap:read"],
      },
    ],
  },
  {
    module: "Référentiel / Reference data",
    capabilities: referenceContextCapabilities.map((capability) =>
      capability.permission === "reference:context_read"
        ? { ...capability, requires: ["apqp:read"] }
        : capability,
    ),
  },
  {
    module: "Mobile",
    capabilities: [
      {
        permission: "mobile:use",
        label: ["Consulter les paquets de travail du projet", "View project work packages"],
      },
    ],
  },
];

export const ORGANIZATION_PERMISSION_GROUP: Group = {
  module: "Organisation / Organization",
  capabilities: [
    {
      permission: "user:read",
      label: ["Consulter les membres et invitations", "View members and invitations"],
    },
    {
      permission: "audit:read",
      label: ["Consulter le journal de l’organisation", "View the organization audit log"],
    },
    ...referenceContextCapabilities,
    {
      permission: "reference:define",
      label: ["Créer des versions du référentiel partagé", "Create shared reference versions"],
      description: [
        "Définir les articles et leurs versions partagées au niveau de l’organisation.",
        "Define shared items and their versions at organization level.",
      ],
    },
    {
      permission: "reference:archive",
      label: ["Archiver les articles du référentiel", "Archive reference articles"],
    },
    {
      permission: "reference:history",
      label: ["Consulter l’historique des spécifications", "View specification history"],
    },
  ] satisfies readonly Capability[],
};
