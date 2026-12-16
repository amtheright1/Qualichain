export const ROLES = [
  "admin_client",
  "project_manager",
  "quality_engineer",
  "methods",
  "operator",
  "workshop_manager",
  "auditor",
  "consultant",
  "collaborator",
] as const;

export type Role = (typeof ROLES)[number];

export function isRole(value: unknown): value is Role {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}

export const ROLE_LABEL_KEYS: Record<Role, string> = {
  admin_client: "role.admin_client",
  project_manager: "role.project_manager",
  quality_engineer: "role.quality_engineer",
  methods: "role.methods",
  operator: "role.operator",
  workshop_manager: "role.workshop_manager",
  auditor: "role.auditor",
  consultant: "role.consultant",
  collaborator: "role.collaborator",
};
