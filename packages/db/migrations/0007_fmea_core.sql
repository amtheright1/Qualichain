-- Increment 6: AMDEC core (AMD-01 to AMD-05).
-- FMEA 7 steps, structure, failure chains, S/O/D configurable, Action Priority,
-- actions with evidence, library. Scales are tenant-configured; demo data is non-normative.

CREATE TABLE fmea_rating_profiles (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
  code text NOT NULL,
  name text NOT NULL,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  scale_min integer NOT NULL DEFAULT 1,
  scale_max integer NOT NULL DEFAULT 10,
  is_default boolean NOT NULL DEFAULT false,
  is_demo boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, code, version),
  CHECK (scale_min >= 1 AND scale_max >= scale_min)
);
CREATE INDEX fmea_rating_profiles_tenant_idx ON fmea_rating_profiles (tenant_id);

CREATE TABLE fmea_rating_scales (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
  profile_id uuid NOT NULL REFERENCES fmea_rating_profiles (id) ON DELETE CASCADE,
  parameter text NOT NULL CHECK (parameter IN ('severity', 'occurrence', 'detection')),
  level integer NOT NULL CHECK (level > 0),
  label text NOT NULL,
  criteria text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (profile_id, parameter, level)
);
CREATE INDEX fmea_rating_scales_tenant_idx ON fmea_rating_scales (tenant_id);

CREATE TABLE fmea_ap_rules (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
  profile_id uuid NOT NULL REFERENCES fmea_rating_profiles (id) ON DELETE CASCADE,
  severity_min integer NOT NULL,
  severity_max integer NOT NULL,
  occurrence_min integer NOT NULL,
  occurrence_max integer NOT NULL,
  detection_min integer NOT NULL,
  detection_max integer NOT NULL,
  action_priority text NOT NULL CHECK (action_priority IN ('high', 'medium', 'low')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX fmea_ap_rules_tenant_idx ON fmea_ap_rules (tenant_id);

CREATE TABLE fmeas (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
  product_revision_id uuid REFERENCES product_revisions (id) ON DELETE RESTRICT,
  type text NOT NULL DEFAULT 'pfmea' CHECK (type IN ('dfmea', 'pfmea')),
  code text NOT NULL,
  name text NOT NULL,
  description text,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'in_progress', 'approved', 'archived')),
  rating_profile_id uuid REFERENCES fmea_rating_profiles (id) ON DELETE SET NULL,
  created_by_user_id uuid NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (project_id, code)
);
CREATE INDEX fmeas_tenant_project_idx ON fmeas (tenant_id, project_id);
CREATE INDEX fmeas_revision_idx ON fmeas (product_revision_id);

CREATE TABLE fmea_structure_nodes (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
  fmea_id uuid NOT NULL REFERENCES fmeas (id) ON DELETE CASCADE,
  parent_id uuid REFERENCES fmea_structure_nodes (id) ON DELETE CASCADE,
  sequence integer NOT NULL,
  name text NOT NULL,
  description text,
  is_function boolean NOT NULL DEFAULT false,
  element_type text CHECK (element_type IN ('system', 'subsystem', 'component', 'interface', 'parameter')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX fmea_structure_fmea_idx ON fmea_structure_nodes (fmea_id);
CREATE INDEX fmea_structure_parent_idx ON fmea_structure_nodes (parent_id);

CREATE TABLE fmea_functions (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
  fmea_id uuid NOT NULL REFERENCES fmeas (id) ON DELETE CASCADE,
  structure_node_id uuid REFERENCES fmea_structure_nodes (id) ON DELETE SET NULL,
  function_text text NOT NULL,
  requirement text,
  sequence integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX fmea_functions_fmea_idx ON fmea_functions (fmea_id);

CREATE TABLE fmea_failure_chains (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
  fmea_id uuid NOT NULL REFERENCES fmeas (id) ON DELETE CASCADE,
  function_id uuid NOT NULL REFERENCES fmea_functions (id) ON DELETE CASCADE,
  effect text NOT NULL,
  severity integer NOT NULL CHECK (severity > 0),
  classification text CHECK (classification IN ('safety', 'regulatory', 'performance', 'other')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX fmea_failure_chains_fmea_idx ON fmea_failure_chains (fmea_id);
CREATE INDEX fmea_failure_chains_function_idx ON fmea_failure_chains (function_id);

CREATE TABLE fmea_failure_modes (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
  fmea_id uuid NOT NULL REFERENCES fmeas (id) ON DELETE CASCADE,
  failure_chain_id uuid NOT NULL REFERENCES fmea_failure_chains (id) ON DELETE CASCADE,
  mode_text text NOT NULL,
  prevention_control text,
  occurrence integer NOT NULL CHECK (occurrence > 0),
  detection_control text,
  detection integer NOT NULL CHECK (detection > 0),
  sequence integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX fmea_failure_modes_fmea_idx ON fmea_failure_modes (fmea_id);
CREATE INDEX fmea_failure_modes_chain_idx ON fmea_failure_modes (failure_chain_id);

CREATE TABLE fmea_causes (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
  fmea_id uuid NOT NULL REFERENCES fmeas (id) ON DELETE CASCADE,
  failure_mode_id uuid NOT NULL REFERENCES fmea_failure_modes (id) ON DELETE CASCADE,
  cause_text text NOT NULL,
  cause_category text CHECK (cause_category IN ('man', 'machine', 'material', 'method', 'environment', 'measurement')),
  process_step_id uuid REFERENCES process_steps (id) ON DELETE SET NULL,
  work_element_id uuid REFERENCES work_elements (id) ON DELETE SET NULL,
  prevention_control text,
  occurrence integer NOT NULL CHECK (occurrence > 0),
  detection_control text,
  detection integer NOT NULL CHECK (detection > 0),
  sequence integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX fmea_causes_fmea_idx ON fmea_causes (fmea_id);
CREATE INDEX fmea_causes_mode_idx ON fmea_causes (failure_mode_id);
CREATE INDEX fmea_causes_step_idx ON fmea_causes (process_step_id);
CREATE INDEX fmea_causes_element_idx ON fmea_causes (work_element_id);

CREATE TABLE fmea_actions (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
  fmea_id uuid NOT NULL REFERENCES fmeas (id) ON DELETE CASCADE,
  cause_id uuid NOT NULL REFERENCES fmea_causes (id) ON DELETE CASCADE,
  action_type text NOT NULL CHECK (action_type IN ('prevention', 'detection', 'both')),
  description text NOT NULL,
  owner_user_id uuid NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  due_date date NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'completed', 'cancelled')),
  priority text NOT NULL DEFAULT 'medium' CHECK (priority IN ('high', 'medium', 'low')),
  created_by_user_id uuid NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX fmea_actions_fmea_idx ON fmea_actions (fmea_id);
CREATE INDEX fmea_actions_cause_idx ON fmea_actions (cause_id);
CREATE INDEX fmea_actions_owner_idx ON fmea_actions (owner_user_id);
CREATE INDEX fmea_actions_due_idx ON fmea_actions (due_date, status);

CREATE TABLE fmea_action_evidence (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
  action_id uuid NOT NULL REFERENCES fmea_actions (id) ON DELETE CASCADE,
  attachment_id uuid REFERENCES attachments (id) ON DELETE RESTRICT,
  description text,
  created_by_user_id uuid NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX fmea_action_evidence_action_idx ON fmea_action_evidence (action_id);

CREATE TABLE fmea_rating_history (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
  fmea_id uuid NOT NULL REFERENCES fmeas (id) ON DELETE CASCADE,
  cause_id uuid NOT NULL REFERENCES fmea_causes (id) ON DELETE CASCADE,
  action_id uuid REFERENCES fmea_actions (id) ON DELETE SET NULL,
  severity integer NOT NULL,
  occurrence integer NOT NULL,
  detection integer NOT NULL,
  rpn integer,
  action_priority text CHECK (action_priority IN ('high', 'medium', 'low')),
  actor_user_id uuid NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  comment text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX fmea_rating_history_fmea_idx ON fmea_rating_history (fmea_id);
CREATE INDEX fmea_rating_history_cause_idx ON fmea_rating_history (cause_id);

CREATE TABLE fmea_libraries (
  id uuid PRIMARY KEY,
  tenant_id uuid REFERENCES tenants (id) ON DELETE CASCADE,
  code text NOT NULL,
  name text NOT NULL,
  description text,
  scope text NOT NULL DEFAULT 'tenant' CHECK (scope IN ('tenant', 'global')),
  process_family text,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  is_demo boolean NOT NULL DEFAULT false,
  created_by_user_id uuid NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, code, version)
);
CREATE INDEX fmea_libraries_tenant_idx ON fmea_libraries (tenant_id);

CREATE TABLE fmea_library_items (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
  library_id uuid NOT NULL REFERENCES fmea_libraries (id) ON DELETE CASCADE,
  item_type text NOT NULL CHECK (item_type IN ('failure_mode', 'cause', 'prevention_control', 'detection_control')),
  text text NOT NULL,
  category text,
  metadata jsonb,
  sequence integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (library_id, item_type, text)
);
CREATE INDEX fmea_library_items_library_idx ON fmea_library_items (library_id);

CREATE FUNCTION prevent_fmea_mutation() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'UPDATE' OR TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'fmea_immutable_after_approval';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER fmeas_immutable
BEFORE UPDATE OR DELETE ON fmeas
FOR EACH ROW
WHEN (OLD.status = 'approved')
EXECUTE FUNCTION prevent_fmea_mutation();