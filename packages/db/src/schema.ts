import type { Permission, Role } from "@qualichain/domain";
import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
  date,
  doublePrecision,
  foreignKey,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export type OrganizationStatus = "pending" | "active" | "rejected" | "suspended" | "archived";
export type SiteStatus = "active" | "inactive" | "archived";
export type AccessStatus = "active" | "suspended" | "archived";
export type TokenPurpose = "verify" | "invite" | "reset" | "email_change";
export type OrganizationProfile = {
  tradeName?: string;
  sector?: string;
  country?: string;
  city?: string;
  address?: string;
  website?: string;
  contactEmail?: string;
  phone?: string;
  language?: "fr" | "en";
  timeZone?: string;
  dateFormat?: "dmy" | "mdy" | "ymd";
  hourFormat?: "12" | "24";
  numberFormat?: string;
  decimalSeparator?: "." | ",";
  weekStart?: "monday" | "sunday";
  units?: "metric" | "imperial";
  standards?: string[];
  notifications?: boolean;
};

export type PersonProfile = {
  firstName?: string;
  lastName?: string;
  jobTitle?: string;
  timeZone?: string;
  notifications?: boolean;
  photo?: string;
};

export type SiteProfile = {
  type?: string;
  country?: string;
  city?: string;
  address?: string;
  manager?: string;
  managerUserId?: string;
  timeZone?: string;
  description?: string;
};

export const tenants = pgTable(
  "tenants",
  {
    id: uuid("id").primaryKey(),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    status: text("status").$type<OrganizationStatus>().notNull().default("active"),
    archivedFrom: text("archived_from").$type<"pending" | "rejected" | "suspended">(),
    accessChangedAt: timestamp("access_changed_at", { withTimezone: true }),
    onboardingStep: integer("onboarding_step").notNull().default(8),
    profile: jsonb("profile").$type<OrganizationProfile>().notNull().default({}),
    logo: text("logo"),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    requestedBy: uuid("requested_by").references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("tenants_slug_unique").on(table.slug)],
);

export const sites = pgTable(
  "sites",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    status: text("status").$type<SiteStatus>().notNull().default("active"),
    profile: jsonb("profile").$type<SiteProfile>().notNull().default({}),
    name: text("name").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("sites_tenant_code_unique").on(table.tenantId, table.code),
    unique("sites_tenant_id_id_unique").on(table.tenantId, table.id),
    index("sites_tenant_idx").on(table.tenantId),
  ],
);

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey(),
    email: text("email").notNull(),
    displayName: text("display_name").notNull(),
    passwordHash: text("password_hash").notNull(),
    locale: text("locale").notNull().default("fr"),
    isActive: boolean("is_active").notNull().default(true),
    emailVerified: boolean("email_verified").notNull().default(true),
    isDemo: boolean("is_demo").notNull().default(false),
    platformAdmin: boolean("platform_admin").notNull().default(false),
    profile: jsonb("profile").$type<PersonProfile>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("users_email_unique").on(table.email)],
);

export const memberships = pgTable(
  "memberships",
  {
    id: uuid("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    siteId: uuid("site_id").references(() => sites.id, { onDelete: "set null" }),
    role: text("role").$type<Role>().notNull(),
    accessChangedAt: timestamp("access_changed_at", { withTimezone: true }),
    scopeEnabled: boolean("scope_enabled").notNull().default(true),
    industrialAccess: boolean("industrial_access").notNull().default(true),
    organizationRoleId: uuid("organization_role_id"),
    suggestedProjectRoleId: uuid("suggested_project_role_id"),
    status: text("status").$type<AccessStatus>().notNull().default("active"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("memberships_user_tenant_site_unique")
      .on(table.userId, table.tenantId, table.siteId)
      .where(sql`site_id is not null`),
    uniqueIndex("memberships_user_tenant_global_unique")
      .on(table.userId, table.tenantId)
      .where(sql`site_id is null`),
    index("memberships_tenant_idx").on(table.tenantId),
  ],
);

export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }).notNull().defaultNow(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("sessions_token_hash_unique").on(table.tokenHash),
    index("sessions_user_idx").on(table.userId),
  ],
);

export const auditEvents = pgTable(
  "audit_events",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id").references(() => tenants.id, { onDelete: "set null" }),
    actorUserId: uuid("actor_user_id").references(() => users.id, { onDelete: "set null" }),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id"),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("audit_events_tenant_time_idx").on(table.tenantId, table.occurredAt),
    index("audit_events_actor_idx").on(table.actorUserId),
  ],
);

export type ProjectPhaseStatus = "planned" | "in_progress" | "complete";
export type ProjectDeliverableStatus = "pending" | "in_progress" | "complete" | "blocked";
export type ProjectGateDecision = "go" | "go_with_conditions" | "stop";
export type ProjectGateChecklistEntry = {
  deliverableId: string;
  code: string;
  title: string;
  status: ProjectDeliverableStatus;
  ownerUserId: string | null;
  dueDate: string | null;
};

export const apqpProjectTemplates = pgTable(
  "apqp_project_templates",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    description: text("description"),
    version: integer("version").notNull().default(1),
    isDemo: boolean("is_demo").notNull().default(false),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("apqp_project_templates_tenant_code_version_unique").on(
      table.tenantId,
      table.code,
      table.version,
    ),
    index("apqp_project_templates_tenant_idx").on(table.tenantId),
  ],
);

export const apqpTemplatePhases = pgTable(
  "apqp_template_phases",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    templateId: uuid("template_id")
      .notNull()
      .references(() => apqpProjectTemplates.id, { onDelete: "cascade" }),
    sequence: integer("sequence").notNull(),
    name: text("name").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("apqp_template_phases_template_sequence_unique").on(
      table.templateId,
      table.sequence,
    ),
    index("apqp_template_phases_tenant_idx").on(table.tenantId),
  ],
);

export const apqpTemplateDeliverables = pgTable(
  "apqp_template_deliverables",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    templatePhaseId: uuid("template_phase_id")
      .notNull()
      .references(() => apqpTemplatePhases.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    title: text("title").notNull(),
    description: text("description"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("apqp_template_deliverables_phase_code_unique").on(
      table.templatePhaseId,
      table.code,
    ),
    index("apqp_template_deliverables_tenant_idx").on(table.tenantId),
  ],
);

/**
 * Project identity is shared with the product/process reference. APQP-specific
 * phases, deliverables, team and gate events live in the child tables below.
 */
export const projects = pgTable(
  "projects",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    siteId: uuid("site_id").references(() => sites.id, { onDelete: "set null" }),
    apqpTemplateId: uuid("apqp_template_id").references(() => apqpProjectTemplates.id, {
      onDelete: "set null",
    }),
    ownerUserId: uuid("owner_user_id").references(() => users.id, { onDelete: "set null" }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    status: text("status").notNull().default("active"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("projects_tenant_code_unique").on(table.tenantId, table.code),
    unique("projects_tenant_site_id_unique").on(table.tenantId, table.siteId, table.id),
    index("projects_tenant_idx").on(table.tenantId),
  ],
);

export const apqpProjectDrafts = pgTable("apqp_project_drafts", {
  id: uuid("id").primaryKey(),
  tenantId: uuid("tenant_id").notNull(),
  ownerUserId: uuid("owner_user_id").notNull(),
  siteId: uuid("site_id"),
  templateId: uuid("template_id"),
  code: text("code"),
  name: text("name").notNull(),
  notes: text("notes").notNull().default(""),
  revision: integer("revision").notNull().default(1),
  activatedProjectId: uuid("activated_project_id"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const projectTeamMembers = pgTable(
  "project_team_members",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    membershipId: uuid("membership_id")
      .notNull()
      .references(() => memberships.id, { onDelete: "cascade" }),
    assignedByUserId: uuid("assigned_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    roleManaged: boolean("role_managed").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("project_team_members_project_membership_unique").on(
      table.projectId,
      table.membershipId,
    ),
    index("project_team_members_tenant_project_idx").on(table.tenantId, table.projectId),
    index("project_team_members_membership_idx").on(table.membershipId),
  ],
);

export const projectPhases = pgTable(
  "project_phases",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    templatePhaseId: uuid("template_phase_id").references(() => apqpTemplatePhases.id, {
      onDelete: "set null",
    }),
    sequence: integer("sequence").notNull(),
    name: text("name").notNull(),
    status: text("status").$type<ProjectPhaseStatus>().notNull().default("planned"),
    plannedStartDate: date("planned_start_date", { mode: "string" }),
    dueDate: date("due_date", { mode: "string" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("project_phases_project_sequence_unique").on(table.projectId, table.sequence),
    index("project_phases_tenant_project_idx").on(table.tenantId, table.projectId),
  ],
);

export const projectDeliverables = pgTable(
  "project_deliverables",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    phaseId: uuid("phase_id")
      .notNull()
      .references(() => projectPhases.id, { onDelete: "cascade" }),
    templateDeliverableId: uuid("template_deliverable_id").references(
      () => apqpTemplateDeliverables.id,
      { onDelete: "set null" },
    ),
    code: text("code").notNull(),
    title: text("title").notNull(),
    description: text("description"),
    status: text("status").$type<ProjectDeliverableStatus>().notNull().default("pending"),
    ownerUserId: uuid("owner_user_id").references(() => users.id, { onDelete: "set null" }),
    dueDate: date("due_date", { mode: "string" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("project_deliverables_project_code_unique").on(table.projectId, table.code),
    index("project_deliverables_tenant_project_idx").on(table.tenantId, table.projectId),
    index("project_deliverables_phase_idx").on(table.phaseId),
  ],
);

export const apqpDeliverableDependencies = pgTable("apqp_deliverable_dependencies", {
  tenantId: uuid("tenant_id").notNull(),
  projectId: uuid("project_id").notNull(),
  predecessorId: uuid("predecessor_id").notNull(),
  successorId: uuid("successor_id").notNull(),
});

export const projectGateReviews = pgTable(
  "project_gate_reviews",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    phaseId: uuid("phase_id")
      .notNull()
      .references(() => projectPhases.id, { onDelete: "cascade" }),
    decision: text("decision").$type<ProjectGateDecision>().notNull(),
    comment: text("comment").notNull(),
    checklistSnapshot: jsonb("checklist_snapshot").$type<ProjectGateChecklistEntry[]>().notNull(),
    actorUserId: uuid("actor_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    actorRole: text("actor_role").$type<Role>().notNull(),
    signatureIntent: text("signature_intent").notNull(),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("project_gate_reviews_tenant_project_phase_time_idx").on(
      table.tenantId,
      table.projectId,
      table.phaseId,
      table.reviewedAt,
    ),
  ],
);

export type ItemType =
  | "unclassified"
  | "finished"
  | "assembly"
  | "component"
  | "raw_material"
  | "intermediate";

export const products = pgTable(
  "products",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    description: text("description"),
    itemType: text("item_type").$type<ItemType>().notNull().default("unclassified"),
    familyId: uuid("family_id"),
    sourcing: text("sourcing").$type<"make" | "buy" | "both">(),
    unitCode: text("unit_code"),
    status: text("status").$type<"active" | "archived">().notNull().default("active"),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("products_tenant_code_unique").on(table.tenantId, table.code),
    unique("products_tenant_id_id_unique").on(table.tenantId, table.id),
    index("products_tenant_idx").on(table.tenantId),
  ],
);

export const industrialParties = pgTable(
  "industrial_parties",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "restrict" }),
    kind: text("kind").$type<"customer" | "supplier">().notNull(),
    code: text("code").notNull(),
    name: text("name").notNull(),
    sector: text("sector"),
    country: text("country"),
    address: text("address"),
    qualityContact: text("quality_contact"),
    qualityEmail: text("quality_email"),
    externalReference: text("external_reference"),
    status: text("status").$type<"active" | "archived">().notNull().default("active"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (row) => [
    unique().on(row.tenantId, row.id),
    unique().on(row.tenantId, row.id, row.kind),
    unique().on(row.tenantId, row.kind, row.code),
  ],
);

export const industrialFamilies = pgTable(
  "industrial_families",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "restrict" }),
    parentId: uuid("parent_id"),
    code: text("code").notNull(),
    archived: boolean("archived").notNull().default(false),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    name: text("name").notNull(),
  },
  (row) => [
    unique().on(row.tenantId, row.id),
    unique().on(row.tenantId, row.code),
    foreignKey({
      columns: [row.tenantId, row.parentId],
      foreignColumns: [row.tenantId, row.id],
    }).onDelete("restrict"),
  ],
);

export const industrialCustomerRequirements = pgTable(
  "industrial_customer_requirements",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id").notNull(),
    customerId: uuid("customer_id").notNull(),
    partyKind: text("party_kind").$type<"customer">().notNull().default("customer"),
    code: text("code").notNull(),
    version: integer("version").notNull(),
    module: text("module")
      .$type<"general" | "special" | "apqp" | "fmea" | "control_plan" | "msa" | "spc" | "ppap">()
      .notNull(),
    title: text("title").notNull(),
    content: text("content").notNull(),
    sourceReference: text("source_reference"),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (row) => [
    unique().on(row.tenantId, row.customerId, row.code, row.version),
    foreignKey({
      columns: [row.tenantId, row.customerId, row.partyKind],
      foreignColumns: [industrialParties.tenantId, industrialParties.id, industrialParties.kind],
    }).onDelete("restrict"),
  ],
);

export const industrialCustomerClassifications = pgTable("industrial_customer_classifications", {
  id: uuid("id").primaryKey(),
  tenantId: uuid("tenant_id").notNull(),
  customerId: uuid("customer_id").notNull(),
  classId: uuid("class_id").notNull(),
  requirementId: uuid("requirement_id"),
  code: text("code").notNull(),
  label: text("label").notNull(),
  symbol: text("symbol"),
  version: integer("version").notNull(),
  createdBy: uuid("created_by").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const industrialArticleReferences = pgTable(
  "industrial_article_references",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id").notNull(),
    productId: uuid("product_id").notNull(),
    partyId: uuid("party_id").notNull(),
    reference: text("reference").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (row) => [
    unique().on(row.tenantId, row.productId, row.partyId, row.reference),
    unique().on(row.tenantId, row.partyId, row.reference),
    foreignKey({
      columns: [row.tenantId, row.productId],
      foreignColumns: [products.tenantId, products.id],
    }).onDelete("restrict"),
    foreignKey({
      columns: [row.tenantId, row.partyId],
      foreignColumns: [industrialParties.tenantId, industrialParties.id],
    }).onDelete("restrict"),
  ],
);

export type ProductRevisionStatus = "draft" | "in_review" | "approved" | "superseded" | "withdrawn";

export const industrialUnits = pgTable(
  "industrial_units",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id").notNull(),
    code: text("code").notNull(),
    symbol: text("symbol").notNull(),
    dimension: text("dimension").notNull(),
    scaleToBase: numeric("scale_to_base", { precision: 18, scale: 9 }).notNull(),
  },
  (row) => [unique().on(row.tenantId, row.id), unique().on(row.tenantId, row.code)],
);

export type IndustrialProcessSpecificationDefinition = {
  description: string | null;
  specificationMode:
    | "symmetric"
    | "asymmetric"
    | "minimum"
    | "maximum"
    | "interval"
    | "exact"
    | "qualitative"
    | "documentary"
    | null;
  unit: string | null;
  nominalValue: number | null;
  lowerLimit: number | null;
  upperLimit: number | null;
  lowerDeviation: number | null;
  upperDeviation: number | null;
  acceptanceCriterion: string | null;
  sourceReference: string | null;
};

export const industrialProcessSpecificationVersions = pgTable(
  "industrial_process_specification_versions",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id").notNull(),
    identityId: uuid("identity_id").notNull(),
    sourceSpecificationId: uuid("source_specification_id").notNull(),
    version: integer("version").notNull(),
    name: text("name").notNull(),
    definition: jsonb("definition").$type<IndustrialProcessSpecificationDefinition>().notNull(),
    reason: text("reason").notNull(),
    unitId: uuid("unit_id"),
    documentVersionId: uuid("document_version_id"),
    customerRequirementId: uuid("customer_requirement_id"),
    createdBy: uuid("created_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
);

export const industrialCharacteristicInfluences = pgTable(
  "industrial_characteristic_influences",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id").notNull(),
    processIdentityId: uuid("process_identity_id").notNull(),
    productIdentityId: uuid("product_identity_id").notNull(),
    reason: text("reason").notNull(),
    createdBy: uuid("created_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (row) => [unique().on(row.tenantId, row.processIdentityId, row.productIdentityId)],
);

export const industrialLocations = pgTable("industrial_locations", {
  id: uuid("id").primaryKey(),
  tenantId: uuid("tenant_id").notNull(),
  siteId: uuid("site_id").notNull(),
  parentId: uuid("parent_id"),
  kind: text("kind").$type<"workshop" | "line" | "station">().notNull(),
  code: text("code").notNull(),
  archived: boolean("archived").notNull().default(false),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  name: text("name").notNull(),
});
export const industrialResources = pgTable("industrial_resources", {
  id: uuid("id").primaryKey(),
  tenantId: uuid("tenant_id").notNull(),
  siteId: uuid("site_id").notNull(),
  locationId: uuid("location_id"),
  kind: text("kind").$type<"machine" | "equipment" | "tool">().notNull(),
  code: text("code").notNull(),
  name: text("name").notNull(),
  details: text("details"),
  status: text("status").$type<"active" | "unavailable" | "archived">().notNull().default("active"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
export const industrialRoutings = pgTable("industrial_routings", {
  id: uuid("id").primaryKey(),
  tenantId: uuid("tenant_id").notNull(),
  productId: uuid("product_id").notNull(),
  code: text("code").notNull(),
  name: text("name").notNull(),
});
export const industrialRoutingVersions = pgTable("industrial_routing_versions", {
  id: uuid("id").primaryKey(),
  tenantId: uuid("tenant_id").notNull(),
  routingId: uuid("routing_id").notNull(),
  productId: uuid("product_id").notNull(),
  productRevisionId: uuid("product_revision_id"),
  siteId: uuid("site_id").notNull(),
  version: integer("version").notNull(),
  reason: text("reason").notNull(),
  createdBy: uuid("created_by").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  sealedAt: timestamp("sealed_at", { withTimezone: true }),
  lockVersion: integer("lock_version").notNull().default(0),
});
export const industrialRoutingOperations = pgTable("industrial_routing_operations", {
  id: uuid("id").primaryKey(),
  tenantId: uuid("tenant_id").notNull(),
  routingVersionId: uuid("routing_version_id").notNull(),
  siteId: uuid("site_id").notNull(),
  workstationId: uuid("workstation_id"),
  sequence: integer("sequence").notNull(),
  code: text("code").notNull(),
  name: text("name").notNull(),
  cycleSeconds: integer("cycle_seconds"),
  sourceStepId: uuid("source_step_id"),
});
export const industrialRoutingEdges = pgTable("industrial_routing_edges", {
  id: uuid("id").primaryKey(),
  tenantId: uuid("tenant_id").notNull(),
  routingVersionId: uuid("routing_version_id").notNull(),
  fromId: uuid("from_id").notNull(),
  toId: uuid("to_id").notNull(),
  kind: text("kind").$type<"sequence" | "decision" | "parallel" | "rework">().notNull(),
  label: text("label"),
});
export const industrialOperationUses = pgTable("industrial_operation_uses", {
  id: uuid("id").primaryKey(),
  tenantId: uuid("tenant_id").notNull(),
  routingVersionId: uuid("routing_version_id").notNull(),
  siteId: uuid("site_id").notNull(),
  operationId: uuid("operation_id").notNull(),
  resourceId: uuid("resource_id"),
  instrumentId: uuid("instrument_id"),
  specificationId: uuid("specification_id"),
  documentVersionId: uuid("document_version_id"),
  bomLineId: uuid("bom_line_id"),
});

export const industrialDocuments = pgTable(
  "industrial_documents",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id").notNull(),
    code: text("code").notNull(),
    title: text("title").notNull(),
    category: text("category")
      .$type<"drawing" | "instruction" | "certificate" | "requirement" | "other">()
      .notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (row) => [unique().on(row.tenantId, row.id), unique().on(row.tenantId, row.code)],
);

export const industrialDocumentVersions = pgTable(
  "industrial_document_versions",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id").notNull(),
    documentId: uuid("document_id").notNull(),
    version: integer("version").notNull(),
    originalName: text("original_name").notNull(),
    extension: text("extension").notNull(),
    storageKey: text("storage_key").notNull().unique(),
    sha256: text("sha256").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    reason: text("reason").notNull(),
    status: text("status")
      .$type<"draft" | "in_review" | "approved" | "withdrawn">()
      .notNull()
      .default("draft"),
    createdBy: uuid("created_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    submittedBy: uuid("submitted_by"),
    approvedBy: uuid("approved_by"),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
  },
  (row) => [
    unique().on(row.tenantId, row.id),
    unique().on(row.tenantId, row.documentId, row.version),
  ],
);

export const industrialDocumentLinks = pgTable(
  "industrial_document_links",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id").notNull(),
    versionId: uuid("version_id").notNull(),
    productId: uuid("product_id"),
    revisionId: uuid("revision_id"),
    projectId: uuid("project_id"),
    stepId: uuid("step_id"),
    specificationId: uuid("specification_id"),
    createdBy: uuid("created_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (row) => [
    unique()
      .on(
        row.tenantId,
        row.versionId,
        row.productId,
        row.revisionId,
        row.projectId,
        row.stepId,
        row.specificationId,
      )
      .nullsNotDistinct(),
  ],
);

export const industrialDocumentMarkers = pgTable(
  "industrial_document_markers",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id").notNull(),
    versionId: uuid("version_id").notNull(),
    specificationId: uuid("specification_id").notNull(),
    number: integer("number").notNull(),
    page: integer("page").notNull(),
    x: doublePrecision("x").notNull(),
    y: doublePrecision("y").notNull(),
  },
  (row) => [unique().on(row.tenantId, row.versionId, row.number)],
);

export const industrialBomVersions = pgTable(
  "industrial_bom_versions",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id").notNull(),
    productId: uuid("product_id").notNull(),
    productRevisionId: uuid("product_revision_id").notNull(),
    previousId: uuid("previous_id"),
    version: integer("version").notNull(),
    status: text("status").$type<"draft" | "sealed">().notNull().default("draft"),
    reason: text("reason").notNull(),
    createdBy: uuid("created_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    sealedBy: uuid("sealed_by"),
    sealedAt: timestamp("sealed_at", { withTimezone: true }),
    lockVersion: integer("lock_version").notNull().default(0),
  },
  (row) => [
    unique().on(row.tenantId, row.id),
    unique().on(row.tenantId, row.productId, row.id),
    unique().on(row.tenantId, row.productRevisionId, row.id),
    unique().on(row.tenantId, row.productRevisionId, row.version),
  ],
);

export const industrialBomLines = pgTable(
  "industrial_bom_lines",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id").notNull(),
    bomVersionId: uuid("bom_version_id").notNull(),
    componentId: uuid("component_id").notNull(),
    componentRevisionId: uuid("component_revision_id"),
    childBomVersionId: uuid("child_bom_version_id"),
    position: integer("position").notNull(),
    quantity: numeric("quantity", { precision: 18, scale: 6 }).notNull(),
    unit: text("unit").notNull(),
  },
  (row) => [unique().on(row.tenantId, row.bomVersionId, row.position)],
);
export type ProductRevisionWorkflowAction =
  | "draft_updated"
  | "submitted"
  | "changes_requested"
  | "approved"
  | "withdrawn";

export const productRevisions = pgTable(
  "product_revisions",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
    siteId: uuid("site_id").references(() => sites.id, { onDelete: "set null" }),
    revision: text("revision").notNull(),
    previousRevisionId: uuid("previous_revision_id"),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "restrict" }),
    changeReason: text("change_reason"),
    label: text("label"),
    status: text("status").$type<ProductRevisionStatus>().notNull().default("draft"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("product_revisions_product_revision_unique").on(table.productId, table.revision),
    unique("product_revisions_tenant_product_id_unique").on(
      table.tenantId,
      table.productId,
      table.id,
    ),
    foreignKey({
      name: "product_revisions_product_owner_fk",
      columns: [table.tenantId, table.productId],
      foreignColumns: [products.tenantId, products.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "product_revisions_predecessor_fk",
      columns: [table.tenantId, table.productId, table.previousRevisionId],
      foreignColumns: [table.tenantId, table.productId, table.id],
    }).onDelete("restrict"),
    index("product_revisions_tenant_idx").on(table.tenantId),
    index("product_revisions_project_idx").on(table.projectId),
  ],
);

export const productRevisionWorkflowEvents = pgTable(
  "product_revision_workflow_events",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    productRevisionId: uuid("product_revision_id")
      .notNull()
      .references(() => productRevisions.id, { onDelete: "restrict" }),
    actorUserId: uuid("actor_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    actorRole: text("actor_role").$type<Role>().notNull(),
    action: text("action").$type<ProductRevisionWorkflowAction>().notNull(),
    fromStatus: text("from_status").$type<ProductRevisionStatus>(),
    toStatus: text("to_status").$type<ProductRevisionStatus>().notNull(),
    comment: text("comment").notNull(),
    signatureIntent: text("signature_intent"),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("product_revision_workflow_events_revision_time_idx").on(
      table.productRevisionId,
      table.occurredAt,
    ),
    index("product_revision_workflow_events_tenant_idx").on(table.tenantId),
  ],
);

export const processes = pgTable(
  "processes",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    productRevisionId: uuid("product_revision_id")
      .notNull()
      .references(() => productRevisions.id, { onDelete: "cascade" }),
    siteId: uuid("site_id").references(() => sites.id, { onDelete: "set null" }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("processes_revision_code_unique").on(table.productRevisionId, table.code),
    index("processes_tenant_idx").on(table.tenantId),
    index("processes_revision_idx").on(table.productRevisionId),
  ],
);

export const processSteps = pgTable(
  "process_steps",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    processId: uuid("process_id")
      .notNull()
      .references(() => processes.id, { onDelete: "cascade" }),
    sequence: integer("sequence").notNull(),
    code: text("code").notNull(),
    name: text("name").notNull(),
    description: text("description"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("process_steps_process_sequence_unique").on(table.processId, table.sequence),
    uniqueIndex("process_steps_process_code_unique").on(table.processId, table.code),
    index("process_steps_tenant_idx").on(table.tenantId),
    index("process_steps_process_idx").on(table.processId),
  ],
);

export const workElementCategories = pgTable(
  "work_element_categories",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    label: text("label").notNull(),
    description: text("description"),
    sortOrder: integer("sort_order").notNull().default(0),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("work_element_categories_tenant_code_unique").on(table.tenantId, table.code),
    index("work_element_categories_tenant_idx").on(table.tenantId),
  ],
);

export const workElements = pgTable(
  "work_elements",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    processStepId: uuid("process_step_id")
      .notNull()
      .references(() => processSteps.id, { onDelete: "cascade" }),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => workElementCategories.id, { onDelete: "restrict" }),
    name: text("name").notNull(),
    description: text("description"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("work_elements_step_category_name_unique").on(
      table.processStepId,
      table.categoryId,
      table.name,
    ),
    index("work_elements_tenant_idx").on(table.tenantId),
    index("work_elements_step_idx").on(table.processStepId),
  ],
);

export const characteristicClasses = pgTable(
  "characteristic_classes",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    label: text("label").notNull(),
    description: text("description"),
    sortOrder: integer("sort_order").notNull().default(0),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("characteristic_classes_tenant_code_unique").on(table.tenantId, table.code),
    unique("characteristic_classes_tenant_id_unique").on(table.tenantId, table.id),
    index("characteristic_classes_tenant_idx").on(table.tenantId),
  ],
);

export const customerSymbols = pgTable(
  "customer_symbols",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    label: text("label").notNull(),
    description: text("description"),
    sortOrder: integer("sort_order").notNull().default(0),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("customer_symbols_tenant_code_unique").on(table.tenantId, table.code),
    unique("customer_symbols_tenant_id_unique").on(table.tenantId, table.id),
    index("customer_symbols_tenant_idx").on(table.tenantId),
  ],
);

export const characteristicIdentities = pgTable(
  "characteristic_identities",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id").notNull(),
    productId: uuid("product_id").notNull(),
    code: text("code").notNull(),
    kind: text("kind")
      .$type<"unspecified" | "product" | "process">()
      .notNull()
      .default("unspecified"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique("characteristic_identities_code_unique").on(table.tenantId, table.code),
    unique("characteristic_identities_key").on(
      table.tenantId,
      table.productId,
      table.id,
      table.code,
    ),
    foreignKey({
      name: "characteristic_identities_product_fk",
      columns: [table.tenantId, table.productId],
      foreignColumns: [products.tenantId, products.id],
    }).onDelete("restrict"),
  ],
);

export const characteristics = pgTable(
  "characteristics",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    productRevisionId: uuid("product_revision_id")
      .notNull()
      .references(() => productRevisions.id, { onDelete: "restrict" }),
    // The SQL BEFORE INSERT trigger fills both keys for the legacy creation path.
    productId: uuid("product_id").notNull().default(sql`null`),
    identityId: uuid("identity_id").notNull().default(sql`null`),
    specificationVersion: integer("specification_version").notNull().default(1),
    previousSpecificationId: uuid("previous_specification_id"),
    specificationKind: text("specification_kind")
      .$type<"unspecified" | "quantitative" | "qualitative">()
      .notNull()
      .default("unspecified"),
    acceptanceCriterion: text("acceptance_criterion"),
    specificationMode: text("specification_mode").$type<
      | "symmetric"
      | "asymmetric"
      | "minimum"
      | "maximum"
      | "interval"
      | "exact"
      | "qualitative"
      | "documentary"
    >(),
    lowerDeviation: doublePrecision("lower_deviation"),
    upperDeviation: doublePrecision("upper_deviation"),
    unitId: uuid("unit_id"),
    documentVersionId: uuid("document_version_id"),
    customerRequirementId: uuid("customer_requirement_id"),
    sourceReference: text("source_reference"),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "restrict" }),
    changeReason: text("change_reason"),
    classId: uuid("class_id")
      .notNull()
      .references(() => characteristicClasses.id, { onDelete: "restrict" }),
    customerSymbolId: uuid("customer_symbol_id").references(() => customerSymbols.id, {
      onDelete: "set null",
    }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    description: text("description"),
    unit: text("unit"),
    nominalValue: doublePrecision("nominal_value"),
    lowerLimit: doublePrecision("lower_limit"),
    upperLimit: doublePrecision("upper_limit"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("characteristics_tenant_code_idx").on(table.tenantId, table.code),
    unique("characteristics_identity_version_unique").on(
      table.tenantId,
      table.identityId,
      table.specificationVersion,
    ),
    unique("characteristics_identity_revision_unique").on(
      table.tenantId,
      table.identityId,
      table.productRevisionId,
    ),
    unique("characteristics_specification_key").on(table.tenantId, table.identityId, table.id),
    foreignKey({
      name: "characteristics_identity_fk",
      columns: [table.tenantId, table.productId, table.identityId, table.code],
      foreignColumns: [
        characteristicIdentities.tenantId,
        characteristicIdentities.productId,
        characteristicIdentities.id,
        characteristicIdentities.code,
      ],
    }).onDelete("restrict"),
    foreignKey({
      name: "characteristics_revision_owner_fk",
      columns: [table.tenantId, table.productId, table.productRevisionId],
      foreignColumns: [productRevisions.tenantId, productRevisions.productId, productRevisions.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "characteristics_class_owner_fk",
      columns: [table.tenantId, table.classId],
      foreignColumns: [characteristicClasses.tenantId, characteristicClasses.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "characteristics_symbol_owner_fk",
      columns: [table.tenantId, table.customerSymbolId],
      foreignColumns: [customerSymbols.tenantId, customerSymbols.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "characteristics_previous_fk",
      columns: [table.tenantId, table.identityId, table.previousSpecificationId],
      foreignColumns: [table.tenantId, table.identityId, table.id],
    }).onDelete("restrict"),
    index("characteristics_previous_idx").on(
      table.tenantId,
      table.identityId,
      table.previousSpecificationId,
    ),
    index("characteristics_tenant_idx").on(table.tenantId),
    index("characteristics_revision_idx").on(table.productRevisionId),
  ],
);

export const productRevisionContexts = pgTable(
  "product_revision_contexts",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id").notNull(),
    productId: uuid("product_id").notNull(),
    productRevisionId: uuid("product_revision_id").notNull(),
    siteId: uuid("site_id").notNull(),
    projectId: uuid("project_id"),
    origin: text("origin").$type<"legacy" | "explicit">().notNull().default("explicit"),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique("revision_contexts_tenant_id_unique").on(table.tenantId, table.id),
    unique("revision_contexts_scope_unique")
      .on(table.tenantId, table.productRevisionId, table.siteId, table.projectId)
      .nullsNotDistinct(),
    foreignKey({
      name: "revision_contexts_revision_fk",
      columns: [table.tenantId, table.productId, table.productRevisionId],
      foreignColumns: [productRevisions.tenantId, productRevisions.productId, productRevisions.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "revision_contexts_site_fk",
      columns: [table.tenantId, table.siteId],
      foreignColumns: [sites.tenantId, sites.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "revision_contexts_project_fk",
      columns: [table.tenantId, table.siteId, table.projectId],
      foreignColumns: [projects.tenantId, projects.siteId, projects.id],
    }).onDelete("restrict"),
    index("revision_contexts_site_product_idx").on(table.tenantId, table.siteId, table.productId),
    index("revision_contexts_site_project_idx").on(table.tenantId, table.siteId, table.projectId),
  ],
);

export const productRevisionApplicabilities = pgTable(
  "product_revision_applicabilities",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id").notNull(),
    contextId: uuid("context_id").notNull(),
    startsOn: date("starts_on").notNull(),
    endsOn: date("ends_on"),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    reason: text("reason").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    closedOn: date("closed_on"),
    closedBy: uuid("closed_by").references(() => users.id, { onDelete: "restrict" }),
    closureReason: text("closure_reason"),
    closedAt: timestamp("closed_at", { withTimezone: true }),
  },
  (table) => [
    foreignKey({
      name: "revision_applicabilities_context_fk",
      columns: [table.tenantId, table.contextId],
      foreignColumns: [productRevisionContexts.tenantId, productRevisionContexts.id],
    }).onDelete("restrict"),
    index("revision_applicabilities_context_idx").on(table.tenantId, table.contextId),
  ],
);

export const characteristicProcessLinks = pgTable(
  "characteristic_process_links",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    characteristicId: uuid("characteristic_id")
      .notNull()
      .references(() => characteristics.id, { onDelete: "cascade" }),
    processStepId: uuid("process_step_id")
      .notNull()
      .references(() => processSteps.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("characteristic_process_links_unique").on(
      table.characteristicId,
      table.processStepId,
    ),
    index("characteristic_process_links_tenant_idx").on(table.tenantId),
    index("characteristic_process_links_step_idx").on(table.processStepId),
  ],
);

export type ProjectRiskStatus = "open" | "mitigating" | "accepted" | "closed";

/**
 * Tenant-configurable risk scoring profile. Scales and bands are explicit
 * configuration; no quality severity threshold is hardcoded by the product.
 */
export const riskRatingProfiles = pgTable(
  "risk_rating_profiles",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    version: integer("version").notNull().default(1),
    scaleMin: integer("scale_min").notNull().default(1),
    scaleMax: integer("scale_max").notNull().default(5),
    isDefault: boolean("is_default").notNull().default(false),
    isDemo: boolean("is_demo").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("risk_rating_profiles_tenant_code_version_unique").on(
      table.tenantId,
      table.code,
      table.version,
    ),
    index("risk_rating_profiles_tenant_idx").on(table.tenantId),
  ],
);

export const riskRatingBands = pgTable(
  "risk_rating_bands",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    profileId: uuid("profile_id")
      .notNull()
      .references(() => riskRatingProfiles.id, { onDelete: "cascade" }),
    sequence: integer("sequence").notNull(),
    minScore: integer("min_score").notNull(),
    maxScore: integer("max_score").notNull(),
    label: text("label").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("risk_rating_bands_profile_sequence_unique").on(table.profileId, table.sequence),
    index("risk_rating_bands_tenant_idx").on(table.tenantId),
  ],
);

export const projectRisks = pgTable(
  "project_risks",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    profileId: uuid("profile_id")
      .notNull()
      .references(() => riskRatingProfiles.id, { onDelete: "restrict" }),
    code: text("code").notNull(),
    title: text("title").notNull(),
    description: text("description"),
    category: text("category"),
    probability: integer("probability").notNull(),
    severity: integer("severity").notNull(),
    status: text("status").$type<ProjectRiskStatus>().notNull().default("open"),
    ownerUserId: uuid("owner_user_id").references(() => users.id, { onDelete: "set null" }),
    dueDate: date("due_date", { mode: "string" }),
    mitigationPlan: text("mitigation_plan"),
    createdByUserId: uuid("created_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("project_risks_project_code_unique").on(table.projectId, table.code),
    index("project_risks_tenant_project_idx").on(table.tenantId, table.projectId),
    index("project_risks_owner_idx").on(table.ownerUserId),
  ],
);

export type AttachmentKind = "drawing" | "bom" | "other";

/**
 * Immutable attachment metadata. Bytes live in private storage under an opaque
 * key; every upload creates a new row and increments the logical version.
 */
export const attachments = pgTable(
  "attachments",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    productRevisionId: uuid("product_revision_id")
      .notNull()
      .references(() => productRevisions.id, { onDelete: "restrict" }),
    kind: text("kind").$type<AttachmentKind>().notNull().default("other"),
    originalName: text("original_name").notNull(),
    logicalName: text("logical_name").notNull(),
    storageKey: text("storage_key").notNull(),
    mimeType: text("mime_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    sha256: text("sha256").notNull(),
    version: integer("version").notNull().default(1),
    uploadedByUserId: uuid("uploaded_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("attachments_tenant_revision_kind_name_version_unique").on(
      table.tenantId,
      table.productRevisionId,
      table.kind,
      table.logicalName,
      table.version,
    ),
    uniqueIndex("attachments_tenant_storage_key_unique").on(table.tenantId, table.storageKey),
    index("attachments_tenant_project_idx").on(table.tenantId, table.projectId),
    index("attachments_revision_idx").on(table.productRevisionId),
  ],
);

export const bomItems = pgTable(
  "bom_items",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    productRevisionId: uuid("product_revision_id")
      .notNull()
      .references(() => productRevisions.id, { onDelete: "restrict" }),
    attachmentId: uuid("attachment_id").references(() => attachments.id, {
      onDelete: "restrict",
    }),
    itemCode: text("item_code").notNull(),
    description: text("description").notNull(),
    quantity: doublePrecision("quantity").notNull(),
    unit: text("unit").notNull(),
    sequence: integer("sequence").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("bom_items_revision_item_code_unique").on(table.productRevisionId, table.itemCode),
    index("bom_items_tenant_revision_idx").on(table.tenantId, table.productRevisionId),
    index("bom_items_attachment_idx").on(table.attachmentId),
  ],
);

export const fmeas = pgTable(
  "fmeas",
  {
    processFamily: text("process_family"),
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    productRevisionId: uuid("product_revision_id").references(() => productRevisions.id, {
      onDelete: "restrict",
    }),
    routingVersionId: uuid("routing_version_id"),
    type: text("type").notNull().default("pfmea"),
    code: text("code").notNull(),
    name: text("name").notNull(),
    description: text("description"),
    version: integer("version").notNull().default(1),
    status: text("status").notNull().default("draft"),
    parentFmeaId: uuid("parent_fmea_id").references((): AnyPgColumn => fmeas.id, {
      onDelete: "restrict",
    }),
    ratingProfileId: uuid("rating_profile_id").references(() => fmeaRatingProfiles.id, {
      onDelete: "set null",
    }),
    createdByUserId: uuid("created_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("fmeas_project_code_unique").on(table.projectId, table.code),
    index("fmeas_tenant_project_idx").on(table.tenantId, table.projectId),
    index("fmeas_revision_idx").on(table.productRevisionId),
  ],
);

export const fmeaWorkflowEvents = pgTable("fmea_workflow_events", {
  id: uuid("id").primaryKey(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id),
  fmeaId: uuid("fmea_id")
    .notNull()
    .references(() => fmeas.id),
  actorUserId: uuid("actor_user_id")
    .notNull()
    .references(() => users.id),
  action: text("action").$type<"submitted" | "approved" | "changes_requested">().notNull(),
  fromStatus: text("from_status").notNull(),
  toStatus: text("to_status").notNull(),
  comment: text("comment").notNull(),
  occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
});

export const fmeaNonconformities = pgTable("fmea_nonconformities", {
  id: uuid("id").primaryKey(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id),
  projectId: uuid("project_id")
    .notNull()
    .references(() => projects.id),
  fmeaId: uuid("fmea_id")
    .notNull()
    .references(() => fmeas.id),
  chainId: uuid("chain_id")
    .notNull()
    .references(() => fmeaFailureChains.id),
  kind: text("kind").$type<"nonconformity" | "claim">().notNull(),
  externalReference: text("external_reference").notNull(),
  description: text("description").notNull(),
  createdByUserId: uuid("created_by_user_id")
    .notNull()
    .references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const fmeaChangeProposals = pgTable("fmea_change_proposals", {
  id: uuid("id").primaryKey(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id),
  nonconformityId: uuid("nonconformity_id")
    .notNull()
    .references(() => fmeaNonconformities.id),
  sourceFmeaId: uuid("source_fmea_id")
    .notNull()
    .references(() => fmeas.id),
  chainId: uuid("chain_id")
    .notNull()
    .references(() => fmeaFailureChains.id),
  oldEffect: text("old_effect").notNull(),
  proposedEffect: text("proposed_effect").notNull(),
  rationale: text("rationale").notNull(),
  status: text("status").$type<"pending" | "accepted" | "rejected">().notNull().default("pending"),
  createdByUserId: uuid("created_by_user_id")
    .notNull()
    .references(() => users.id),
  reviewedByUserId: uuid("reviewed_by_user_id").references(() => users.id),
  reviewComment: text("review_comment"),
  newFmeaId: uuid("new_fmea_id").references(() => fmeas.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
});

export const fmeaExportTemplates = pgTable("fmea_export_templates", {
  id: uuid("id").primaryKey(),
  code: text("code").notNull(),
  version: integer("version").notNull(),
  format: text("format").$type<"xlsx" | "pdf">().notNull(),
  isDemo: boolean("is_demo").notNull().default(true),
});

export const fmeaExportJobs = pgTable("fmea_export_jobs", {
  id: uuid("id").primaryKey(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id),
  fmeaId: uuid("fmea_id")
    .notNull()
    .references(() => fmeas.id),
  templateId: uuid("template_id")
    .notNull()
    .references(() => fmeaExportTemplates.id),
  requestedByUserId: uuid("requested_by_user_id")
    .notNull()
    .references(() => users.id),
  contentBase64: text("content_base64").notNull(),
  sha256: text("sha256").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const fmeaStructureNodes = pgTable(
  "fmea_structure_nodes",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    fmeaId: uuid("fmea_id")
      .notNull()
      .references(() => fmeas.id, { onDelete: "cascade" }),
    parentId: uuid("parent_id").references((): AnyPgColumn => fmeaStructureNodes.id, {
      onDelete: "cascade",
    }),
    processStepId: uuid("process_step_id").references(() => processSteps.id, {
      onDelete: "restrict",
    }),
    routingOperationId: uuid("routing_operation_id"),
    sequence: integer("sequence").notNull(),
    name: text("name").notNull(),
    description: text("description"),
    isFunction: boolean("is_function").notNull().default(false),
    elementType: text("element_type"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("fmea_structure_fmea_idx").on(table.fmeaId),
    index("fmea_structure_parent_idx").on(table.parentId),
    index("fmea_structure_process_step_idx").on(table.processStepId),
  ],
);

export const fmeaFunctions = pgTable(
  "fmea_functions",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    fmeaId: uuid("fmea_id")
      .notNull()
      .references(() => fmeas.id, { onDelete: "cascade" }),
    structureNodeId: uuid("structure_node_id").references(() => fmeaStructureNodes.id, {
      onDelete: "set null",
    }),
    functionText: text("function_text").notNull(),
    requirement: text("requirement"),
    sequence: integer("sequence").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("fmea_functions_fmea_idx").on(table.fmeaId)],
);

export const fmeaFailureChains = pgTable(
  "fmea_failure_chains",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    fmeaId: uuid("fmea_id")
      .notNull()
      .references(() => fmeas.id, { onDelete: "cascade" }),
    functionId: uuid("function_id")
      .notNull()
      .references(() => fmeaFunctions.id, { onDelete: "cascade" }),
    effect: text("effect").notNull(),
    severity: integer("severity").notNull(),
    classification: text("classification"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("fmea_failure_chains_fmea_idx").on(table.fmeaId),
    index("fmea_failure_chains_function_idx").on(table.functionId),
  ],
);

export const fmeaFailureModes = pgTable(
  "fmea_failure_modes",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    fmeaId: uuid("fmea_id")
      .notNull()
      .references(() => fmeas.id, { onDelete: "cascade" }),
    failureChainId: uuid("failure_chain_id")
      .notNull()
      .references(() => fmeaFailureChains.id, { onDelete: "cascade" }),
    modeText: text("mode_text").notNull(),
    libraryItemId: uuid("library_item_id").references(() => fmeaLibraryItems.id, {
      onDelete: "restrict",
    }),
    preventionControl: text("prevention_control"),
    occurrence: integer("occurrence"),
    detectionControl: text("detection_control"),
    detection: integer("detection"),
    sequence: integer("sequence").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("fmea_failure_modes_fmea_idx").on(table.fmeaId),
    index("fmea_failure_modes_chain_idx").on(table.failureChainId),
  ],
);

export const fmeaCauses = pgTable(
  "fmea_causes",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    fmeaId: uuid("fmea_id")
      .notNull()
      .references(() => fmeas.id, { onDelete: "cascade" }),
    failureModeId: uuid("failure_mode_id")
      .notNull()
      .references(() => fmeaFailureModes.id, { onDelete: "cascade" }),
    causeText: text("cause_text").notNull(),
    libraryItemId: uuid("library_item_id").references(() => fmeaLibraryItems.id, {
      onDelete: "restrict",
    }),
    characteristicId: uuid("characteristic_id").references(() => characteristics.id, {
      onDelete: "restrict",
    }),
    severity: integer("severity"),
    causeCategory: text("cause_category"),
    processStepId: uuid("process_step_id").references(() => processSteps.id, {
      onDelete: "set null",
    }),
    workElementId: uuid("work_element_id").references(() => workElements.id, {
      onDelete: "set null",
    }),
    preventionControl: text("prevention_control"),
    occurrence: integer("occurrence").notNull(),
    detectionControl: text("detection_control"),
    detection: integer("detection").notNull(),
    sequence: integer("sequence").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("fmea_causes_fmea_idx").on(table.fmeaId),
    index("fmea_causes_mode_idx").on(table.failureModeId),
    index("fmea_causes_step_idx").on(table.processStepId),
    index("fmea_causes_element_idx").on(table.workElementId),
    index("fmea_causes_characteristic_idx").on(table.characteristicId),
  ],
);

export const fmeaRatingProfiles = pgTable(
  "fmea_rating_profiles",
  {
    showRpn: boolean("show_rpn").notNull().default(true),
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    version: integer("version").notNull().default(1),
    scaleMin: integer("scale_min").notNull().default(1),
    scaleMax: integer("scale_max").notNull().default(10),
    isDefault: boolean("is_default").notNull().default(false),
    isDemo: boolean("is_demo").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("fmea_rating_profiles_tenant_code_version_unique").on(
      table.tenantId,
      table.code,
      table.version,
    ),
    index("fmea_rating_profiles_tenant_idx").on(table.tenantId),
  ],
);

export const fmeaRatingScales = pgTable(
  "fmea_rating_scales",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    profileId: uuid("profile_id")
      .notNull()
      .references(() => fmeaRatingProfiles.id, { onDelete: "cascade" }),
    parameter: text("parameter").notNull(),
    level: integer("level").notNull(),
    label: text("label").notNull(),
    criteria: text("criteria"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("fmea_rating_scales_profile_parameter_level_unique").on(
      table.profileId,
      table.parameter,
      table.level,
    ),
    index("fmea_rating_scales_tenant_idx").on(table.tenantId),
  ],
);

export const fmeaApRules = pgTable(
  "fmea_ap_rules",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    profileId: uuid("profile_id")
      .notNull()
      .references(() => fmeaRatingProfiles.id, { onDelete: "cascade" }),
    severityMin: integer("severity_min").notNull(),
    severityMax: integer("severity_max").notNull(),
    occurrenceMin: integer("occurrence_min").notNull(),
    occurrenceMax: integer("occurrence_max").notNull(),
    detectionMin: integer("detection_min").notNull(),
    detectionMax: integer("detection_max").notNull(),
    actionPriority: text("action_priority").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("fmea_ap_rules_tenant_idx").on(table.tenantId)],
);

export const fmeaActions = pgTable(
  "fmea_actions",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    fmeaId: uuid("fmea_id")
      .notNull()
      .references(() => fmeas.id, { onDelete: "cascade" }),
    causeId: uuid("cause_id")
      .notNull()
      .references(() => fmeaCauses.id, { onDelete: "cascade" }),
    actionType: text("action_type").notNull(),
    description: text("description").notNull(),
    ownerUserId: uuid("owner_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    dueDate: date("due_date").notNull(),
    status: text("status").notNull().default("open"),
    priority: text("priority").notNull().default("medium"),
    createdByUserId: uuid("created_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("fmea_actions_fmea_idx").on(table.fmeaId),
    index("fmea_actions_cause_idx").on(table.causeId),
    index("fmea_actions_owner_idx").on(table.ownerUserId),
    index("fmea_actions_due_idx").on(table.dueDate, table.status),
  ],
);

export const fmeaActionEvidence = pgTable(
  "fmea_action_evidence",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    actionId: uuid("action_id")
      .notNull()
      .references(() => fmeaActions.id, { onDelete: "cascade" }),
    attachmentId: uuid("attachment_id").references(() => attachments.id, {
      onDelete: "restrict",
    }),
    description: text("description"),
    createdByUserId: uuid("created_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("fmea_action_evidence_action_idx").on(table.actionId)],
);

export const fmeaRatingHistory = pgTable(
  "fmea_rating_history",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    fmeaId: uuid("fmea_id")
      .notNull()
      .references(() => fmeas.id, { onDelete: "cascade" }),
    causeId: uuid("cause_id")
      .notNull()
      .references(() => fmeaCauses.id, { onDelete: "cascade" }),
    actionId: uuid("action_id").references(() => fmeaActions.id, {
      onDelete: "set null",
    }),
    severity: integer("severity").notNull(),
    occurrence: integer("occurrence").notNull(),
    detection: integer("detection").notNull(),
    rpn: integer("rpn"),
    actionPriority: text("action_priority"),
    actorUserId: uuid("actor_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    comment: text("comment"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("fmea_rating_history_fmea_idx").on(table.fmeaId),
    index("fmea_rating_history_cause_idx").on(table.causeId),
  ],
);

export const fmeaLibraries = pgTable(
  "fmea_libraries",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id").references(() => tenants.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    description: text("description"),
    scope: text("scope").notNull().default("tenant"),
    processFamily: text("process_family"),
    version: integer("version").notNull().default(1),
    isDemo: boolean("is_demo").notNull().default(false),
    createdByUserId: uuid("created_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("fmea_libraries_tenant_code_version_unique").on(
      table.tenantId,
      table.code,
      table.version,
    ),
    index("fmea_libraries_tenant_idx").on(table.tenantId),
  ],
);

export const fmeaLibraryItems = pgTable(
  "fmea_library_items",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    libraryId: uuid("library_id")
      .notNull()
      .references(() => fmeaLibraries.id, { onDelete: "cascade" }),
    itemType: text("item_type").notNull(),
    text: text("text").notNull(),
    category: text("category"),
    metadata: jsonb("metadata"),
    sequence: integer("sequence").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("fmea_library_items_library_type_text_unique").on(
      table.libraryId,
      table.itemType,
      table.text,
    ),
    index("fmea_library_items_library_idx").on(table.libraryId),
  ],
);

export const controlPlanPhaseProfiles = pgTable("control_plan_phase_profiles", {
  classificationIds: uuid("classification_ids").array().notNull().default(sql`'{}'::uuid[]`),
  requirementId: uuid("requirement_id"),
  id: uuid("id").primaryKey(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id),
  version: integer("version").notNull(),
  name: text("name").notNull(),
  createdByUserId: uuid("created_by_user_id")
    .notNull()
    .references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
export const controlPlanPhaseRules = pgTable("control_plan_phase_rules", {
  id: uuid("id").primaryKey(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id),
  profileId: uuid("profile_id")
    .notNull()
    .references(() => controlPlanPhaseProfiles.id),
  phaseCode: text("phase_code")
    .$type<"prototype" | "prelaunch" | "production" | "safe_launch">()
    .notNull(),
  sequence: integer("sequence").notNull(),
});
export const controlPlanExitCriteria = pgTable("control_plan_exit_criteria", {
  id: uuid("id").primaryKey(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id),
  phaseRuleId: uuid("phase_rule_id")
    .notNull()
    .references(() => controlPlanPhaseRules.id),
  description: text("description").notNull(),
});
export const controlPlans = pgTable("control_plans", {
  id: uuid("id").primaryKey(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id),
  projectId: uuid("project_id")
    .notNull()
    .references(() => projects.id),
  code: text("code").notNull(),
  name: text("name").notNull(),
  createdByUserId: uuid("created_by_user_id")
    .notNull()
    .references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
export const controlPlanRevisions = pgTable("control_plan_revisions", {
  id: uuid("id").primaryKey(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id),
  planId: uuid("plan_id")
    .notNull()
    .references(() => controlPlans.id),
  sourceFmeaId: uuid("source_fmea_id")
    .notNull()
    .references(() => fmeas.id),
  phaseRuleId: uuid("phase_rule_id")
    .notNull()
    .references(() => controlPlanPhaseRules.id),
  version: integer("version").notNull(),
  status: text("status").$type<"draft" | "superseded">().notNull().default("draft"),
  createdByUserId: uuid("created_by_user_id")
    .notNull()
    .references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
export const controlPlanLines = pgTable("control_plan_lines", {
  id: uuid("id").primaryKey(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id),
  revisionId: uuid("revision_id")
    .notNull()
    .references(() => controlPlanRevisions.id),
  sourceKind: text("source_kind").$type<"mode" | "cause">().notNull(),
  sourceEntityId: uuid("source_entity_id").notNull(),
  controlKind: text("control_kind").$type<"prevention" | "detection">().notNull(),
  sourceControlText: text("source_control_text").notNull(),
  characteristicId: uuid("characteristic_id").references(() => characteristics.id, {
    onDelete: "restrict",
  }),
  processStepId: uuid("process_step_id").references(() => processSteps.id, {
    onDelete: "restrict",
  }),
  routingOperationId: uuid("routing_operation_id"),
  measurementMethod: text("measurement_method"),
  measurementMeans: text("measurement_means"),
  sample: text("sample"),
  frequency: text("frequency"),
  reactionPlan: text("reaction_plan"),
  instrumentId: uuid("instrument_id"),
  msaStudyId: uuid("msa_study_id"),
  calibrationId: uuid("calibration_id"),
  workstationId: uuid("workstation_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
export const controlPlanCriterionChecks = pgTable("control_plan_criterion_checks", {
  id: uuid("id").primaryKey(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id),
  revisionId: uuid("revision_id")
    .notNull()
    .references(() => controlPlanRevisions.id),
  criterionId: uuid("criterion_id")
    .notNull()
    .references(() => controlPlanExitCriteria.id),
  met: boolean("met").notNull(),
  comment: text("comment").notNull(),
  actorUserId: uuid("actor_user_id")
    .notNull()
    .references(() => users.id),
  occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
});
export const controlPlanTransitions = pgTable("control_plan_transitions", {
  id: uuid("id").primaryKey(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id),
  fromRevisionId: uuid("from_revision_id")
    .notNull()
    .references(() => controlPlanRevisions.id),
  toRevisionId: uuid("to_revision_id")
    .notNull()
    .references(() => controlPlanRevisions.id),
  actorUserId: uuid("actor_user_id")
    .notNull()
    .references(() => users.id),
  kind: text("kind").$type<"phase" | "source_update">().notNull(),
  comment: text("comment").notNull(),
  occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
});

export const msaInstruments = pgTable("msa_instruments", {
  id: uuid("id").primaryKey(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id),
  siteId: uuid("site_id")
    .notNull()
    .references(() => sites.id),
  code: text("code").notNull(),
  name: text("name").notNull(),
  resolution: doublePrecision("resolution").notNull(),
  unit: text("unit").notNull(),
  status: text("status").$type<"active" | "withdrawn">().notNull().default("active"),
  createdByUserId: uuid("created_by_user_id")
    .notNull()
    .references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const msaCalibrations = pgTable("msa_calibrations", {
  id: uuid("id").primaryKey(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id),
  instrumentId: uuid("instrument_id")
    .notNull()
    .references(() => msaInstruments.id),
  performedAt: date("performed_at").notNull(),
  dueAt: date("due_at").notNull(),
  passed: boolean("passed").notNull(),
  certificate: text("certificate").notNull(),
  recordedByUserId: uuid("recorded_by_user_id")
    .notNull()
    .references(() => users.id),
  recordedAt: timestamp("recorded_at", { withTimezone: true }).notNull().defaultNow(),
});

export const msaRuleSets = pgTable("msa_rule_sets", {
  id: uuid("id").primaryKey(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id),
  code: text("code").notNull(),
  version: integer("version").notNull(),
  provenance: text("provenance").notNull(),
  validated: boolean("validated").notNull().default(false),
  ndcFactor: doublePrecision("ndc_factor").notNull(),
  maxPercentRr: doublePrecision("max_percent_rr"),
  minKappa: doublePrecision("min_kappa"),
  allowDerogation: boolean("allow_derogation").notNull().default(false),
  createdByUserId: uuid("created_by_user_id")
    .notNull()
    .references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const msaStudies = pgTable("msa_studies", {
  projectId: uuid("project_id"),
  id: uuid("id").primaryKey(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id),
  instrumentId: uuid("instrument_id")
    .notNull()
    .references(() => msaInstruments.id),
  characteristicId: uuid("characteristic_id").references(() => characteristics.id),
  ruleSetId: uuid("rule_set_id")
    .notNull()
    .references(() => msaRuleSets.id),
  kind: text("kind")
    .$type<"anova" | "average_range" | "attribute" | "bias" | "linearity" | "stability">()
    .notNull(),
  inputs: jsonb("inputs").notNull(),
  result: jsonb("result").notNull(),
  acceptable: boolean("acceptable"),
  createdByUserId: uuid("created_by_user_id")
    .notNull()
    .references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const msaStudyReviews = pgTable("msa_study_reviews", {
  studyId: uuid("study_id").primaryKey(),
  tenantId: uuid("tenant_id").notNull(),
  decision: text("decision").$type<"approved" | "rejected">().notNull(),
  comment: text("comment").notNull(),
  reviewerId: uuid("reviewer_id")
    .notNull()
    .references(() => users.id),
  decidedAt: timestamp("decided_at", { withTimezone: true }).notNull().defaultNow(),
});

export const msaDerogations = pgTable("msa_derogations", {
  id: uuid("id").primaryKey(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id),
  instrumentId: uuid("instrument_id")
    .notNull()
    .references(() => msaInstruments.id),
  ruleSetId: uuid("rule_set_id")
    .notNull()
    .references(() => msaRuleSets.id),
  reason: text("reason").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  grantedByUserId: uuid("granted_by_user_id")
    .notNull()
    .references(() => users.id),
  grantedAt: timestamp("granted_at", { withTimezone: true }).notNull().defaultNow(),
});

export type SpcRuleDefinition = {
  id: string;
  kind:
    | "beyond_limits"
    | "same_side"
    | "trend"
    | "alternating"
    | "beyond_sigma"
    | "inside_sigma"
    | "outside_sigma";
  params: Record<string, number>;
  enabled?: boolean;
};

export type SpcChartKind = "xbar_r" | "xbar_s" | "individuals" | "p" | "np" | "c" | "u";

export const spcRuleSets = pgTable(
  "spc_rule_sets",
  {
    classificationIds: uuid("classification_ids").array().notNull().default(sql`'{}'::uuid[]`),
    requirementId: uuid("requirement_id"),
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id),
    code: text("code").notNull(),
    version: integer("version").notNull(),
    chartKind: text("chart_kind").$type<SpcChartKind>().notNull(),
    provenance: text("provenance").notNull(),
    validated: boolean("validated").notNull().default(false),
    constants: jsonb("constants").$type<Record<string, number>>().notNull(),
    rules: jsonb("rules").$type<SpcRuleDefinition[]>().notNull(),
    createdByUserId: uuid("created_by_user_id")
      .notNull()
      .references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("spc_rule_sets_tenant_code_version_unique").on(
      table.tenantId,
      table.code,
      table.version,
    ),
    index("spc_rule_sets_tenant_chart_idx").on(table.tenantId, table.chartKind),
  ],
);

export const spcMeasurements = pgTable(
  "spc_measurements",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id),
    siteId: uuid("site_id")
      .notNull()
      .references(() => sites.id),
    projectId: uuid("project_id").references(() => projects.id),
    characteristicId: uuid("characteristic_id")
      .notNull()
      .references(() => characteristics.id),
    instrumentId: uuid("instrument_id")
      .notNull()
      .references(() => msaInstruments.id),
    controlPlanRevisionId: uuid("control_plan_revision_id").references(
      () => controlPlanRevisions.id,
    ),
    controlPlanLineId: uuid("control_plan_line_id").references(() => controlPlanLines.id),
    lot: text("lot").notNull(),
    value: doublePrecision("value").notNull(),
    unit: text("unit").notNull(),
    precision: doublePrecision("precision").notNull(),
    source: text("source").$type<"manual" | "offline_sync" | "mobile" | "api">().notNull(),
    deviceId: text("device_id"),
    clientMutationId: text("client_mutation_id").notNull(),
    measuredAt: timestamp("measured_at", { withTimezone: true }).notNull(),
    recordedAt: timestamp("recorded_at", { withTimezone: true }).notNull().defaultNow(),
    recordedByUserId: uuid("recorded_by_user_id")
      .notNull()
      .references(() => users.id),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
  },
  (table) => [
    uniqueIndex("spc_measurements_tenant_mutation_unique").on(
      table.tenantId,
      table.clientMutationId,
    ),
    index("spc_measurements_series_idx").on(
      table.tenantId,
      table.characteristicId,
      table.instrumentId,
      table.measuredAt,
    ),
    index("spc_measurements_instrument_idx").on(table.tenantId, table.instrumentId),
  ],
);

export const spcEvaluations = pgTable(
  "spc_evaluations",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id),
    characteristicId: uuid("characteristic_id")
      .notNull()
      .references(() => characteristics.id),
    instrumentId: uuid("instrument_id")
      .notNull()
      .references(() => msaInstruments.id),
    ruleSetId: uuid("rule_set_id")
      .notNull()
      .references(() => spcRuleSets.id),
    chartKind: text("chart_kind").$type<SpcChartKind>().notNull(),
    inputs: jsonb("inputs").notNull(),
    result: jsonb("result").notNull(),
    ruleValidated: boolean("rule_validated").notNull(),
    createdByUserId: uuid("created_by_user_id")
      .notNull()
      .references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("spc_evaluations_series_idx").on(
      table.tenantId,
      table.characteristicId,
      table.instrumentId,
      table.createdAt,
    ),
  ],
);

export const spcAttributeSubgroups = pgTable("spc_attribute_subgroups", {
  id: uuid("id").primaryKey(),
  tenantId: uuid("tenant_id").notNull(),
  siteId: uuid("site_id").notNull(),
  projectId: uuid("project_id").notNull(),
  characteristicId: uuid("characteristic_id").notNull(),
  instrumentId: uuid("instrument_id").notNull(),
  countKind: text("count_kind").$type<"nonconforming" | "nonconformities">().notNull(),
  count: integer("count").notNull(),
  sampleSize: integer("sample_size").notNull(),
  lot: text("lot").notNull(),
  clientMutationId: text("client_mutation_id").notNull(),
  measuredAt: timestamp("measured_at", { withTimezone: true }).notNull(),
  recordedAt: timestamp("recorded_at", { withTimezone: true }).notNull().defaultNow(),
  recordedByUserId: uuid("recorded_by_user_id").notNull(),
});

export const spcAlerts = pgTable(
  "spc_alerts",
  {
    ownerId: uuid("owner_id"),
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id),
    evaluationId: uuid("evaluation_id")
      .notNull()
      .references(() => spcEvaluations.id),
    characteristicId: uuid("characteristic_id")
      .notNull()
      .references(() => characteristics.id),
    instrumentId: uuid("instrument_id")
      .notNull()
      .references(() => msaInstruments.id),
    ruleSetId: uuid("rule_set_id")
      .notNull()
      .references(() => spcRuleSets.id),
    ruleId: text("rule_id").notNull(),
    ruleKind: text("rule_kind").notNull(),
    signalKey: text("signal_key").notNull(),
    status: text("status").$type<"open" | "closed">().notNull().default("open"),
    openedAt: timestamp("opened_at", { withTimezone: true }).notNull().defaultNow(),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    closedByUserId: uuid("closed_by_user_id").references(() => users.id),
  },
  (table) => [
    uniqueIndex("spc_alerts_signal_unique").on(
      table.tenantId,
      table.characteristicId,
      table.instrumentId,
      table.ruleSetId,
      table.signalKey,
    ),
    index("spc_alerts_open_idx").on(table.tenantId, table.status, table.openedAt),
  ],
);

export const spcReactionSteps = pgTable(
  "spc_reaction_steps",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id),
    alertId: uuid("alert_id")
      .notNull()
      .references(() => spcAlerts.id),
    kind: text("kind")
      .$type<"containment" | "investigation" | "corrective" | "verification" | "closure">()
      .notNull(),
    notes: text("notes").notNull(),
    actorUserId: uuid("actor_user_id")
      .notNull()
      .references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("spc_reaction_steps_alert_idx").on(table.tenantId, table.alertId, table.createdAt),
  ],
);

export const spcNotificationOutbox = pgTable(
  "spc_notification_outbox",
  {
    recipientId: uuid("recipient_id"),
    lease: uuid("lease"),
    leaseUntil: timestamp("lease_until", { withTimezone: true }),
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id),
    alertId: uuid("alert_id")
      .notNull()
      .references(() => spcAlerts.id),
    channel: text("channel").$type<"in_app">().notNull().default("in_app"),
    payload: jsonb("payload").notNull(),
    status: text("status").$type<"pending" | "delivered" | "failed">().notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("spc_notification_outbox_status_idx").on(table.tenantId, table.status, table.createdAt),
  ],
);

export const spcCapabilityStudies = pgTable(
  "spc_capability_studies",
  {
    projectId: uuid("project_id"),
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id),
    characteristicId: uuid("characteristic_id")
      .notNull()
      .references(() => characteristics.id),
    instrumentId: uuid("instrument_id")
      .notNull()
      .references(() => msaInstruments.id),
    ruleSetId: uuid("rule_set_id").references(() => spcRuleSets.id),
    inputs: jsonb("inputs").notNull(),
    result: jsonb("result").notNull(),
    createdByUserId: uuid("created_by_user_id")
      .notNull()
      .references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("spc_capability_studies_series_idx").on(
      table.tenantId,
      table.characteristicId,
      table.instrumentId,
      table.createdAt,
    ),
  ],
);

export const spcChartAnnotations = pgTable(
  "spc_chart_annotations",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id),
    characteristicId: uuid("characteristic_id")
      .notNull()
      .references(() => characteristics.id),
    instrumentId: uuid("instrument_id").references(() => msaInstruments.id),
    measurementId: uuid("measurement_id").references(() => spcMeasurements.id),
    kind: text("kind").$type<"lot" | "tool" | "adjustment" | "other">().notNull(),
    label: text("label").notNull(),
    notes: text("notes"),
    annotatedAt: timestamp("annotated_at", { withTimezone: true }).notNull(),
    actorUserId: uuid("actor_user_id")
      .notNull()
      .references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("spc_chart_annotations_series_idx").on(
      table.tenantId,
      table.characteristicId,
      table.annotatedAt,
    ),
    index("spc_chart_annotations_measurement_idx").on(table.tenantId, table.measurementId),
  ],
);

export const mobileWorkPackages = pgTable(
  "mobile_work_packages",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id),
    siteId: uuid("site_id")
      .notNull()
      .references(() => sites.id),
    planRevisionId: uuid("plan_revision_id").references(() => controlPlanRevisions.id),
    version: integer("version").notNull(),
    etag: text("etag").notNull(),
    payload: jsonb("payload").notNull(),
    generatedByUserId: uuid("generated_by_user_id")
      .notNull()
      .references(() => users.id),
    generatedAt: timestamp("generated_at", { withTimezone: true }).notNull().defaultNow(),
    validUntil: timestamp("valid_until", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("mobile_work_packages_tenant_etag_unique").on(table.tenantId, table.etag),
    index("mobile_work_packages_project_idx").on(
      table.tenantId,
      table.projectId,
      table.generatedAt,
    ),
  ],
);

export const mobileSyncMutations = pgTable(
  "mobile_sync_mutations",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id),
    packageId: uuid("package_id").references(() => mobileWorkPackages.id),
    deviceId: text("device_id"),
    kind: text("kind").$type<"measurement">().notNull(),
    clientMutationId: text("client_mutation_id").notNull(),
    payloadHash: text("payload_hash").notNull(),
    status: text("status").$type<"synced" | "duplicate" | "conflict" | "rejected">().notNull(),
    entityId: text("entity_id"),
    errorCode: text("error_code"),
    actorUserId: uuid("actor_user_id")
      .notNull()
      .references(() => users.id),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("mobile_sync_mutations_tenant_key_unique").on(
      table.tenantId,
      table.clientMutationId,
    ),
    index("mobile_sync_mutations_package_idx").on(
      table.tenantId,
      table.packageId,
      table.receivedAt,
    ),
  ],
);

/**
 * PPAP configuration. Every profile is demo/non-normative in this increment:
 * no licenced customer matrix or validated 18-element reference is embedded.
 */
export type PpapSourceKind =
  | "product_revision"
  | "apqp_deliverable"
  | "apqp_gate_review"
  | "fmea_dfmea"
  | "fmea_pfmea"
  | "control_plan"
  | "msa_study"
  | "spc_capability"
  | "attachment"
  | "psw"
  | "manual";

export type PpapItemStatus = "missing" | "draft" | "available" | "rejected";
export type PpapSubmissionStatus = "draft" | "ready" | "psw_signed";

export const ppapClientProfiles = pgTable(
  "ppap_client_profiles",
  {
    classificationIds: uuid("classification_ids").array().notNull().default(sql`'{}'::uuid[]`),
    requirementId: uuid("requirement_id"),
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id),
    code: text("code").notNull(),
    name: text("name").notNull(),
    version: integer("version").notNull(),
    demo: boolean("demo").notNull().default(true),
    provenance: text("provenance").notNull(),
    createdByUserId: uuid("created_by_user_id")
      .notNull()
      .references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("ppap_client_profiles_tenant_code_version_unique").on(
      table.tenantId,
      table.code,
      table.version,
    ),
    index("ppap_client_profiles_tenant_idx").on(table.tenantId, table.createdAt),
  ],
);

export const ppapElementRequirements = pgTable(
  "ppap_element_requirements",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id),
    profileId: uuid("profile_id")
      .notNull()
      .references(() => ppapClientProfiles.id),
    code: text("code").notNull(),
    label: text("label").notNull(),
    sequence: integer("sequence").notNull(),
    sourceKind: text("source_kind").$type<PpapSourceKind>().notNull(),
    sourceSelector: text("source_selector"),
    demo: boolean("demo").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("ppap_element_requirements_profile_code_unique").on(table.profileId, table.code),
    uniqueIndex("ppap_element_requirements_profile_sequence_unique").on(
      table.profileId,
      table.sequence,
    ),
    index("ppap_element_requirements_profile_idx").on(
      table.tenantId,
      table.profileId,
      table.sequence,
    ),
  ],
);

export const ppapLevelRules = pgTable(
  "ppap_level_rules",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id),
    profileId: uuid("profile_id")
      .notNull()
      .references(() => ppapClientProfiles.id),
    level: integer("level").notNull(),
    label: text("label").notNull(),
    demo: boolean("demo").notNull().default(true),
    provenance: text("provenance").notNull(),
    createdByUserId: uuid("created_by_user_id")
      .notNull()
      .references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("ppap_level_rules_profile_level_unique").on(table.profileId, table.level),
    index("ppap_level_rules_profile_idx").on(table.tenantId, table.profileId, table.level),
  ],
);

export const ppapLevelRequirements = pgTable(
  "ppap_level_requirements",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id),
    levelRuleId: uuid("level_rule_id")
      .notNull()
      .references(() => ppapLevelRules.id),
    requirementId: uuid("requirement_id")
      .notNull()
      .references(() => ppapElementRequirements.id),
  },
  (table) => [
    uniqueIndex("ppap_level_requirements_level_requirement_unique").on(
      table.levelRuleId,
      table.requirementId,
    ),
    index("ppap_level_requirements_level_idx").on(table.tenantId, table.levelRuleId),
  ],
);

export const ppapSubmissions = pgTable(
  "ppap_submissions",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id),
    productRevisionId: uuid("product_revision_id")
      .notNull()
      .references(() => productRevisions.id, { onDelete: "restrict" }),
    profileId: uuid("profile_id")
      .notNull()
      .references(() => ppapClientProfiles.id),
    levelRuleId: uuid("level_rule_id")
      .notNull()
      .references(() => ppapLevelRules.id),
    code: text("code").notNull(),
    level: integer("level").notNull(),
    status: text("status").$type<PpapSubmissionStatus>().notNull().default("draft"),
    demo: boolean("demo").notNull().default(true),
    createdByUserId: uuid("created_by_user_id")
      .notNull()
      .references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("ppap_submissions_project_code_unique").on(
      table.tenantId,
      table.projectId,
      table.code,
    ),
    index("ppap_submissions_project_idx").on(table.tenantId, table.projectId, table.createdAt),
    index("ppap_submissions_status_idx").on(table.tenantId, table.status),
  ],
);

export const ppapSubmissionItems = pgTable(
  "ppap_submission_items",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id),
    submissionId: uuid("submission_id")
      .notNull()
      .references(() => ppapSubmissions.id),
    requirementId: uuid("requirement_id")
      .notNull()
      .references(() => ppapElementRequirements.id),
    required: boolean("required").notNull().default(true),
    status: text("status").$type<PpapItemStatus>().notNull().default("missing"),
    sourceKind: text("source_kind").$type<PpapSourceKind>().notNull(),
    sourceEntityId: uuid("source_entity_id"),
    sourceVersion: text("source_version"),
    sourceLabel: text("source_label"),
    note: text("note"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("ppap_submission_items_submission_requirement_unique").on(
      table.submissionId,
      table.requirementId,
    ),
    index("ppap_submission_items_submission_idx").on(table.tenantId, table.submissionId),
  ],
);

export const ppapPsw = pgTable(
  "ppap_psw",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id),
    submissionId: uuid("submission_id")
      .notNull()
      .references(() => ppapSubmissions.id),
    productRevisionId: uuid("product_revision_id")
      .notNull()
      .references(() => productRevisions.id, { onDelete: "restrict" }),
    level: integer("level").notNull(),
    statement: text("statement").notNull(),
    signatureIntent: text("signature_intent").notNull(),
    signedByUserId: uuid("signed_by_user_id")
      .notNull()
      .references(() => users.id),
    signedByRole: text("signed_by_role").$type<Role>().notNull(),
    signedAt: timestamp("signed_at", { withTimezone: true }).notNull().defaultNow(),
    demo: boolean("demo").notNull().default(true),
  },
  (table) => [
    uniqueIndex("ppap_psw_submission_unique").on(table.submissionId),
    index("ppap_psw_tenant_idx").on(table.tenantId, table.signedAt),
  ],
);

/** Incrément 16 : contrats FAI et accès nominatif DÉMO, sans modèle EN9102. */
export const faiRecords = pgTable(
  "fai_records",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id),
    submissionId: uuid("submission_id")
      .notNull()
      .references(() => ppapSubmissions.id),
    productRevisionId: uuid("product_revision_id")
      .notNull()
      .references(() => productRevisions.id),
    templateCode: text("template_code").notNull().default("DEMO-FAI-3"),
    templateVersion: integer("template_version").notNull().default(1),
    status: text("status").$type<"draft" | "finalized">().notNull().default("draft"),
    createdByUserId: uuid("created_by_user_id")
      .notNull()
      .references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    finalizedAt: timestamp("finalized_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("fai_records_submission_unique").on(table.submissionId),
    index("fai_records_tenant_idx").on(table.tenantId, table.submissionId),
  ],
);

export const faiForms = pgTable(
  "fai_forms",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id),
    recordId: uuid("record_id")
      .notNull()
      .references(() => faiRecords.id),
    formNumber: integer("form_number").notNull(),
    title: text("title").notNull(),
    sourceKind: text("source_kind").$type<"product_revision" | "ppap_submission">().notNull(),
    sourceEntityId: uuid("source_entity_id").notNull(),
    sourceVersion: text("source_version").notNull(),
  },
  (table) => [
    uniqueIndex("fai_forms_record_number_unique").on(table.recordId, table.formNumber),
    index("fai_forms_record_idx").on(table.tenantId, table.recordId),
  ],
);

export const faiCharacteristics = pgTable(
  "fai_characteristics",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id),
    recordId: uuid("record_id")
      .notNull()
      .references(() => faiRecords.id),
    characteristicId: uuid("characteristic_id")
      .notNull()
      .references(() => characteristics.id),
    observedValue: text("observed_value"),
    note: text("note"),
    recordedByUserId: uuid("recorded_by_user_id").references(() => users.id),
    recordedAt: timestamp("recorded_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("fai_characteristics_record_characteristic_unique").on(
      table.recordId,
      table.characteristicId,
    ),
    index("fai_characteristics_record_idx").on(table.tenantId, table.recordId),
  ],
);

export const ppapShareGrants = pgTable(
  "ppap_share_grants",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id),
    submissionId: uuid("submission_id")
      .notNull()
      .references(() => ppapSubmissions.id),
    grantedToUserId: uuid("granted_to_user_id")
      .notNull()
      .references(() => users.id),
    grantedByUserId: uuid("granted_by_user_id")
      .notNull()
      .references(() => users.id),
    reason: text("reason").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    revokedByUserId: uuid("revoked_by_user_id").references(() => users.id),
    revokeReason: text("revoke_reason"),
  },
  (table) => [
    index("ppap_share_grants_grantee_idx").on(
      table.tenantId,
      table.grantedToUserId,
      table.expiresAt,
    ),
    index("ppap_share_grants_submission_idx").on(table.tenantId, table.submissionId),
  ],
);

export const ppapClientDecisions = pgTable(
  "ppap_client_decisions",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id),
    grantId: uuid("grant_id")
      .notNull()
      .references(() => ppapShareGrants.id),
    submissionId: uuid("submission_id")
      .notNull()
      .references(() => ppapSubmissions.id),
    decidedByUserId: uuid("decided_by_user_id")
      .notNull()
      .references(() => users.id),
    decision: text("decision").$type<"acknowledged" | "changes_requested" | "rejected">().notNull(),
    comment: text("comment").notNull(),
    decidedAt: timestamp("decided_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("ppap_client_decisions_grant_unique").on(table.grantId),
    index("ppap_client_decisions_submission_idx").on(table.tenantId, table.submissionId),
  ],
);

export type V2ChangeKind = "process" | "site" | "supplier";
export type V2ProposalStatus = "draft" | "accepted" | "rejected";

export const v2AiSuggestions = pgTable(
  "v2_ai_suggestions",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id),
    fmeaId: uuid("fmea_id")
      .notNull()
      .references(() => fmeas.id),
    sourceVersion: integer("source_version").notNull(),
    adapter: text("adapter").notNull().default("DEMO-LOCAL-1"),
    proposal: text("proposal").notNull(),
    status: text("status").$type<V2ProposalStatus>().notNull().default("draft"),
    createdByUserId: uuid("created_by_user_id")
      .notNull()
      .references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    reviewedByUserId: uuid("reviewed_by_user_id").references(() => users.id),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    reviewReason: text("review_reason"),
  },
  (table) => [
    index("v2_ai_suggestions_scope_idx").on(table.tenantId, table.projectId, table.fmeaId),
  ],
);

export const v2PpapTriggerRules = pgTable(
  "v2_ppap_trigger_rules",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id),
    kind: text("kind").$type<V2ChangeKind>().notNull(),
    version: integer("version").notNull(),
    enabled: boolean("enabled").notNull(),
    provenance: text("provenance").notNull(),
    createdByUserId: uuid("created_by_user_id")
      .notNull()
      .references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("v2_ppap_trigger_rules_tenant_kind_version_unique").on(
      table.tenantId,
      table.kind,
      table.version,
    ),
    index("v2_ppap_trigger_rules_latest_idx").on(table.tenantId, table.kind, table.version),
  ],
);

export const v2PpapChangeEvents = pgTable(
  "v2_ppap_change_events",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id),
    sourceSubmissionId: uuid("source_submission_id")
      .notNull()
      .references(() => ppapSubmissions.id),
    kind: text("kind").$type<V2ChangeKind>().notNull(),
    description: text("description").notNull(),
    ruleId: uuid("rule_id").references(() => v2PpapTriggerRules.id),
    status: text("status").$type<V2ProposalStatus | "no_match">().notNull(),
    createdByUserId: uuid("created_by_user_id")
      .notNull()
      .references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    reviewedByUserId: uuid("reviewed_by_user_id").references(() => users.id),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    reviewReason: text("review_reason"),
  },
  (table) => [
    index("v2_ppap_change_events_scope_idx").on(
      table.tenantId,
      table.projectId,
      table.sourceSubmissionId,
    ),
  ],
);

export const v2TrainingAttempts = pgTable(
  "v2_training_attempts",
  {
    id: uuid("id").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id),
    siteId: uuid("site_id").references(() => sites.id),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    clientAttemptId: uuid("client_attempt_id").notNull(),
    courseCode: text("course_code").notNull(),
    courseVersion: integer("course_version").notNull(),
    answers: jsonb("answers").$type<Record<string, string>>().notNull(),
    fingerprint: text("fingerprint").notNull(),
    correctCount: integer("correct_count").notNull(),
    questionCount: integer("question_count").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("v2_training_attempts_tenant_user_client_unique").on(
      table.tenantId,
      table.userId,
      table.clientAttemptId,
    ),
    index("v2_training_attempts_scope_idx").on(
      table.tenantId,
      table.userId,
      table.siteId,
      table.courseCode,
      table.courseVersion,
      table.createdAt,
    ),
  ],
);

export const industrialImpactDecisions = pgTable("industrial_impact_decisions", {
  id: uuid("id").primaryKey(),
  tenantId: uuid("tenant_id").notNull(),
  projectId: uuid("project_id").notNull(),
  identityId: uuid("identity_id").notNull(),
  previousId: uuid("previous_id").notNull(),
  successorId: uuid("successor_id").notNull(),
  decision: text("decision").$type<"dismissed" | "assigned">().notNull(),
  reason: text("reason").notNull(),
  taskId: uuid("task_id"),
  decidedBy: uuid("decided_by").notNull(),
  decidedAt: timestamp("decided_at", { withTimezone: true }).notNull().defaultNow(),
});

export const industrialTasks = pgTable("industrial_tasks", {
  predecessorId: uuid("predecessor_id"),
  gateReviewId: uuid("gate_review_id"),
  preliminaryApprovers: uuid("preliminary_approvers").array().notNull().default(sql`'{}'::uuid[]`),
  approvalIndex: integer("approval_index").notNull().default(0),
  id: uuid("id").primaryKey(),
  tenantId: uuid("tenant_id").notNull(),
  projectId: uuid("project_id").notNull(),
  deliverableId: uuid("deliverable_id"),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  preparation: text("preparation").notNull().default(""),
  dueOn: date("due_on", { mode: "string" }),
  priority: text("priority").$type<"normal" | "high" | "urgent">().notNull(),
  status: text("status")
    .$type<"draft" | "verification" | "approval" | "closed" | "obsolete">()
    .notNull()
    .default("draft"),
  revision: integer("revision").notNull().default(1),
  creatorId: uuid("creator_id").notNull(),
  assigneeId: uuid("assignee_id").notNull(),
  verifierId: uuid("verifier_id"),
  approverId: uuid("approver_id").notNull(),
});

export const industrialTaskEvents = pgTable("industrial_task_events", {
  id: uuid("id").primaryKey(),
  tenantId: uuid("tenant_id").notNull(),
  taskId: uuid("task_id").notNull(),
  actorUserId: uuid("actor_user_id").notNull(),
  revision: integer("revision").notNull(),
  decision: text("decision").notNull(),
  reason: text("reason").notNull().default(""),
  contentHash: text("content_hash").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const industrialSavedViews = pgTable("industrial_saved_views", {
  id: uuid("id").primaryKey(),
  tenantId: uuid("tenant_id").notNull(),
  userId: uuid("user_id").notNull(),
  tableKind: text("table_kind").$type<"articles" | "specifications" | "routings">().notNull(),
  name: text("name").notNull(),
  filters: jsonb("filters")
    .$type<{
      q: string;
      sort: "asc" | "desc";
      size: "10" | "25" | "50";
      filter: string;
      status: string;
      columns: boolean;
      column: string[];
    }>()
    .notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const industrialImports = pgTable("industrial_imports", {
  id: uuid("id").primaryKey(),
  tenantId: uuid("tenant_id").notNull(),
  actorUserId: uuid("actor_user_id").notNull(),
  digest: text("digest").notNull(),
  category: text("category")
    .$type<
      | "article"
      | "customer"
      | "supplier"
      | "family"
      | "unit"
      | "resource"
      | "bom"
      | "specification"
      | "routing"
    >()
    .notNull(),
  preview: jsonb("preview").notNull(),
  importedCount: integer("imported_count"),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const invitations = pgTable("invitations", {
  id: uuid("id").primaryKey(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id),
  email: text("email").notNull(),
  firstName: text("first_name").notNull(),
  lastName: text("last_name").notNull(),
  jobTitle: text("job_title").notNull().default(""),
  message: text("message").notNull().default(""),
  administrator: boolean("administrator").notNull().default(false),
  siteScope: text("site_scope").$type<"all" | "selected" | "none">(),
  organizationRoleId: uuid("organization_role_id"),
  suggestedProjectRoleId: uuid("suggested_project_role_id"),
  locale: text("locale").$type<"fr" | "en">().notNull(),
  status: text("status").$type<"pending" | "accepted" | "cancelled">().notNull().default("pending"),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const invitationSites = pgTable("invitation_sites", {
  tenantId: uuid("tenant_id").notNull(),
  invitationId: uuid("invitation_id").notNull(),
  siteId: uuid("site_id").notNull(),
});

export const accountTokens = pgTable("account_tokens", {
  tokenHash: text("token_hash").primaryKey(),
  purpose: text("purpose").$type<TokenPurpose>().notNull(),
  userId: uuid("user_id").references(() => users.id),
  tenantId: uuid("tenant_id").references(() => tenants.id),
  invitationId: uuid("invitation_id"),
  email: text("email").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  consumedAt: timestamp("consumed_at", { withTimezone: true }),
});

export const authRateLimits = pgTable("auth_rate_limits", {
  key: text("key").primaryKey(),
  attempts: integer("attempts").notNull(),
  resetsAt: timestamp("resets_at", { withTimezone: true }).notNull(),
});

export const tenantRoles = pgTable("tenant_roles", {
  scope: text("scope").$type<"organization" | "project">().notNull().default("project"),
  id: uuid("id").primaryKey(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  permissions: jsonb("permissions").$type<Permission[]>().notNull().default([]),
  status: text("status").$type<SiteStatus>().notNull().default("active"),
});

export const projectTeamRoles = pgTable("project_team_roles", {
  tenantId: uuid("tenant_id").notNull(),
  teamMemberId: uuid("team_member_id").notNull(),
  roleId: uuid("role_id").notNull(),
});

export const planReviews = pgTable("plan_reviews", {
  id: uuid("id").primaryKey(),
  tenantId: uuid("tenant_id").notNull(),
  revisionId: uuid("revision_id").notNull(),
  sequence: integer("sequence").notNull(),
  actorId: uuid("actor_id").notNull(),
  decision: text("decision").notNull(),
  comment: text("comment").notNull(),
  snapshot: jsonb("snapshot").notNull(),
  digest: text("digest").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const externalPpap = pgTable("external_ppap", {
  id: uuid("id").primaryKey(),
  tenantId: uuid("tenant_id").notNull(),
  submissionId: uuid("submission_id").notNull(),
  issuerId: uuid("issuer_id").notNull(),
  recipient: text("recipient").notNull(),
  reason: text("reason").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  inviteHash: text("invite_hash"),
  sessionHash: text("session_hash"),
  sessionEnd: timestamp("session_end", { withTimezone: true }),
  decision: text("decision"),
  comment: text("comment"),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
});
export const externalArchive = pgTable("external_archive", {
  grantId: uuid("grant_id").primaryKey(),
  digest: text("digest").notNull(),
  content: text("content").notNull(),
});

export const privateAttachmentBytes = pgTable(
  "private_attachment_bytes",
  {
    tenantId: uuid("tenant_id").notNull(),
    storageKey: text("storage_key").notNull(),
    contentBase64: text("content_base64").notNull(),
  },
  (row) => [primaryKey({ columns: [row.tenantId, row.storageKey] })],
);
