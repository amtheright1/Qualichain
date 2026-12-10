-- Increment 4: APQP project setup, five-phase plan, deliverables and gate history.
-- The built-in template is generic demo content, not an AIAG/AS9145/customer template.

CREATE TABLE apqp_project_templates (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
  code text NOT NULL,
  name text NOT NULL,
  description text,
  version integer NOT NULL CHECK (version > 0),
  is_demo boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, code, version)
);
CREATE INDEX apqp_project_templates_tenant_idx ON apqp_project_templates (tenant_id);

CREATE TABLE apqp_template_phases (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
  template_id uuid NOT NULL REFERENCES apqp_project_templates (id) ON DELETE CASCADE,
  sequence integer NOT NULL CHECK (sequence BETWEEN 1 AND 5),
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (template_id, sequence)
);
CREATE INDEX apqp_template_phases_tenant_idx ON apqp_template_phases (tenant_id);

CREATE TABLE apqp_template_deliverables (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
  template_phase_id uuid NOT NULL REFERENCES apqp_template_phases (id) ON DELETE CASCADE,
  code text NOT NULL,
  title text NOT NULL,
  description text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (template_phase_id, code)
);
CREATE INDEX apqp_template_deliverables_tenant_idx ON apqp_template_deliverables (tenant_id);

ALTER TABLE projects
  ADD COLUMN apqp_template_id uuid REFERENCES apqp_project_templates (id) ON DELETE SET NULL,
  ADD COLUMN owner_user_id uuid REFERENCES users (id) ON DELETE SET NULL;

CREATE TABLE project_team_members (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
  membership_id uuid NOT NULL REFERENCES memberships (id) ON DELETE CASCADE,
  assigned_by_user_id uuid REFERENCES users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (project_id, membership_id)
);
CREATE INDEX project_team_members_tenant_project_idx ON project_team_members (tenant_id, project_id);
CREATE INDEX project_team_members_membership_idx ON project_team_members (membership_id);

CREATE TABLE project_phases (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
  template_phase_id uuid REFERENCES apqp_template_phases (id) ON DELETE SET NULL,
  sequence integer NOT NULL CHECK (sequence BETWEEN 1 AND 5),
  name text NOT NULL,
  status text NOT NULL DEFAULT 'planned'
    CHECK (status IN ('planned', 'in_progress', 'complete')),
  planned_start_date date,
  due_date date,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (project_id, sequence),
  CHECK (planned_start_date IS NULL OR due_date IS NULL OR planned_start_date <= due_date)
);
CREATE INDEX project_phases_tenant_project_idx ON project_phases (tenant_id, project_id);

CREATE TABLE project_deliverables (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
  phase_id uuid NOT NULL REFERENCES project_phases (id) ON DELETE CASCADE,
  template_deliverable_id uuid REFERENCES apqp_template_deliverables (id) ON DELETE SET NULL,
  code text NOT NULL,
  title text NOT NULL,
  description text,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'in_progress', 'complete', 'blocked')),
  owner_user_id uuid REFERENCES users (id) ON DELETE SET NULL,
  due_date date,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (project_id, code)
);
CREATE INDEX project_deliverables_tenant_project_idx ON project_deliverables (tenant_id, project_id);
CREATE INDEX project_deliverables_phase_idx ON project_deliverables (phase_id);

CREATE TABLE project_gate_reviews (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
  phase_id uuid NOT NULL REFERENCES project_phases (id) ON DELETE CASCADE,
  decision text NOT NULL CHECK (decision IN ('go', 'go_with_conditions', 'stop')),
  comment text NOT NULL,
  checklist_snapshot jsonb NOT NULL,
  actor_user_id uuid NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  actor_role text NOT NULL,
  signature_intent text NOT NULL,
  reviewed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX project_gate_reviews_tenant_project_phase_time_idx
  ON project_gate_reviews (tenant_id, project_id, phase_id, reviewed_at);

CREATE FUNCTION prevent_project_gate_review_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'project_gate_review_immutable';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER project_gate_reviews_append_only
BEFORE UPDATE OR DELETE ON project_gate_reviews
FOR EACH ROW EXECUTE FUNCTION prevent_project_gate_review_mutation();
