-- Incrément 8: tenant-configured plan phases, PFMEA-linked draft plans and audit events.
-- Instrument/MSA/workstation IDs are reserved contracts only; publication remains fail-closed.
-- Review locks PFMEA controls before they can be used as a plan source.
CREATE OR REPLACE FUNCTION guard_fmea_child() RETURNS trigger AS $$
DECLARE old_status text;
DECLARE new_status text;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    SELECT status INTO old_status FROM fmeas WHERE id = OLD.fmea_id FOR UPDATE;
    IF old_status IN ('in_review','approved') THEN RAISE EXCEPTION 'fmea_immutable'; END IF;
  END IF;
  IF TG_OP <> 'DELETE' THEN
    SELECT status INTO new_status FROM fmeas WHERE id = NEW.fmea_id FOR UPDATE;
    IF new_status IN ('in_review','approved') THEN RAISE EXCEPTION 'fmea_immutable'; END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TABLE control_plan_phase_profiles (
  id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES tenants(id),
  version integer NOT NULL CHECK (version > 0),
  name text NOT NULL, created_by_user_id uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, version)
);
CREATE TABLE control_plan_phase_rules (
  id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES tenants(id),
  profile_id uuid NOT NULL REFERENCES control_plan_phase_profiles(id),
  phase_code text NOT NULL CHECK (phase_code IN ('prototype','prelaunch','production','safe_launch')),
  sequence integer NOT NULL CHECK (sequence BETWEEN 1 AND 4),
  UNIQUE (profile_id, phase_code), UNIQUE (profile_id, sequence)
);
CREATE TABLE control_plan_exit_criteria (
  id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES tenants(id),
  phase_rule_id uuid NOT NULL REFERENCES control_plan_phase_rules(id),
  description text NOT NULL CHECK (length(trim(description)) > 0),
  UNIQUE (phase_rule_id, description)
);

CREATE TABLE control_plans (
  id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES tenants(id),
  project_id uuid NOT NULL REFERENCES projects(id),
  code text NOT NULL, name text NOT NULL,
  created_by_user_id uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (project_id, code)
);
CREATE TABLE control_plan_revisions (
  id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES tenants(id),
  plan_id uuid NOT NULL REFERENCES control_plans(id),
  source_fmea_id uuid NOT NULL REFERENCES fmeas(id) ON DELETE RESTRICT,
  phase_rule_id uuid NOT NULL REFERENCES control_plan_phase_rules(id),
  version integer NOT NULL CHECK (version > 0),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','superseded')),
  created_by_user_id uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (plan_id, version)
);
CREATE INDEX control_plan_revisions_source_idx ON control_plan_revisions(source_fmea_id);
CREATE TABLE control_plan_lines (
  id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES tenants(id),
  revision_id uuid NOT NULL REFERENCES control_plan_revisions(id),
  source_kind text NOT NULL CHECK (source_kind IN ('mode','cause')),
  source_entity_id uuid NOT NULL,
  control_kind text NOT NULL CHECK (control_kind IN ('prevention','detection')),
  source_control_text text NOT NULL,
  characteristic_id uuid REFERENCES characteristics(id) ON DELETE RESTRICT,
  process_step_id uuid REFERENCES process_steps(id) ON DELETE RESTRICT,
  measurement_method text, measurement_means text, sample text, frequency text,
  reaction_plan text,
  instrument_id uuid, msa_study_id uuid, calibration_id uuid, workstation_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (revision_id, source_kind, source_entity_id, control_kind)
);
CREATE INDEX control_plan_lines_characteristic_idx ON control_plan_lines(characteristic_id);
CREATE TABLE control_plan_criterion_checks (
  id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES tenants(id),
  revision_id uuid NOT NULL REFERENCES control_plan_revisions(id),
  criterion_id uuid NOT NULL REFERENCES control_plan_exit_criteria(id),
  met boolean NOT NULL,
  comment text NOT NULL CHECK (length(trim(comment)) > 0),
  actor_user_id uuid NOT NULL REFERENCES users(id),
  occurred_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE control_plan_transitions (
  id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES tenants(id),
  from_revision_id uuid NOT NULL REFERENCES control_plan_revisions(id),
  to_revision_id uuid NOT NULL REFERENCES control_plan_revisions(id),
  actor_user_id uuid NOT NULL REFERENCES users(id),
  kind text NOT NULL CHECK (kind IN ('phase','source_update')),
  comment text NOT NULL CHECK (length(trim(comment)) > 0),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (from_revision_id)
);
-- Database defense in depth: old versions and provenance cannot be silently edited.
CREATE FUNCTION guard_control_plan_revision() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'control_plan_revision_immutable'; END IF;
  IF OLD.status <> 'draft' OR NEW.status <> 'superseded'
    OR NEW.id <> OLD.id OR NEW.tenant_id <> OLD.tenant_id
    OR NEW.plan_id <> OLD.plan_id OR NEW.source_fmea_id <> OLD.source_fmea_id
    OR NEW.phase_rule_id <> OLD.phase_rule_id OR NEW.version <> OLD.version
    OR NEW.created_by_user_id <> OLD.created_by_user_id
  THEN RAISE EXCEPTION 'control_plan_revision_immutable'; END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER control_plan_revision_guard BEFORE UPDATE OR DELETE ON control_plan_revisions
FOR EACH ROW EXECUTE FUNCTION guard_control_plan_revision();
CREATE FUNCTION guard_control_plan_line() RETURNS trigger AS $$
DECLARE current_status text;
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'control_plan_line_immutable'; END IF;
  IF TG_OP = 'UPDATE' AND (
    NEW.id <> OLD.id OR NEW.tenant_id <> OLD.tenant_id
    OR NEW.revision_id <> OLD.revision_id OR NEW.source_kind <> OLD.source_kind
    OR NEW.source_entity_id <> OLD.source_entity_id OR NEW.control_kind <> OLD.control_kind
    OR NEW.source_control_text <> OLD.source_control_text
    OR NEW.characteristic_id IS DISTINCT FROM OLD.characteristic_id
    OR NEW.process_step_id IS DISTINCT FROM OLD.process_step_id
  ) THEN RAISE EXCEPTION 'control_plan_line_provenance_immutable'; END IF;
  SELECT status INTO current_status FROM control_plan_revisions
  WHERE id = NEW.revision_id FOR UPDATE;
  IF current_status <> 'draft' OR current_status IS NULL THEN
    RAISE EXCEPTION 'control_plan_revision_immutable';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER control_plan_line_guard BEFORE INSERT OR UPDATE OR DELETE ON control_plan_lines
FOR EACH ROW EXECUTE FUNCTION guard_control_plan_line();
CREATE FUNCTION guard_control_plan_check_insert() RETURNS trigger AS $$
DECLARE current_status text;
DECLARE phase_id uuid;
BEGIN
  SELECT status, phase_rule_id INTO current_status, phase_id
  FROM control_plan_revisions WHERE id = NEW.revision_id FOR UPDATE;
  IF current_status <> 'draft' OR current_status IS NULL
    OR NOT EXISTS (SELECT 1 FROM control_plan_exit_criteria
      WHERE id = NEW.criterion_id AND phase_rule_id = phase_id AND tenant_id = NEW.tenant_id)
  THEN RAISE EXCEPTION 'invalid_control_plan_criterion'; END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER control_plan_check_insert_guard BEFORE INSERT ON control_plan_criterion_checks
FOR EACH ROW EXECUTE FUNCTION guard_control_plan_check_insert();
CREATE TRIGGER control_plan_profile_immutable BEFORE UPDATE OR DELETE ON control_plan_phase_profiles
FOR EACH ROW EXECUTE FUNCTION prevent_fmea_configuration_mutation();
CREATE TRIGGER control_plan_rule_immutable BEFORE UPDATE OR DELETE ON control_plan_phase_rules
FOR EACH ROW EXECUTE FUNCTION prevent_fmea_configuration_mutation();
CREATE TRIGGER control_plan_criterion_immutable BEFORE UPDATE OR DELETE ON control_plan_exit_criteria
FOR EACH ROW EXECUTE FUNCTION prevent_fmea_configuration_mutation();
CREATE TRIGGER control_plan_check_append_only BEFORE UPDATE OR DELETE ON control_plan_criterion_checks
FOR EACH ROW EXECUTE FUNCTION prevent_fmea_mutation();
CREATE TRIGGER control_plan_transition_append_only BEFORE UPDATE OR DELETE ON control_plan_transitions
FOR EACH ROW EXECUTE FUNCTION prevent_fmea_mutation();
