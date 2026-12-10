-- Incrément 15 : PPAP-01 à PPAP-03 (backend).
-- Les 18 éléments, les niveaux et toute matrice sont DÉMO — non normatifs :
-- aucun référentiel PPAP validé, aucun modèle client autorisé n'est fourni.
-- La provenance est stockée par référence (identifiant + version lisible), jamais
-- par copie du contenu des modules source.
CREATE TABLE ppap_client_profiles (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  code text NOT NULL CHECK (length(trim(code)) > 0),
  name text NOT NULL CHECK (length(trim(name)) > 0),
  version integer NOT NULL CHECK (version > 0),
  demo boolean NOT NULL DEFAULT true,
  provenance text NOT NULL CHECK (length(trim(provenance)) > 0),
  created_by_user_id uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, code, version)
);
CREATE INDEX ppap_client_profiles_tenant_idx ON ppap_client_profiles(tenant_id, created_at);

CREATE TABLE ppap_element_requirements (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  profile_id uuid NOT NULL REFERENCES ppap_client_profiles(id),
  code text NOT NULL CHECK (length(trim(code)) > 0),
  label text NOT NULL CHECK (length(trim(label)) > 0),
  sequence integer NOT NULL CHECK (sequence > 0),
  source_kind text NOT NULL CHECK (source_kind IN (
    'product_revision','apqp_deliverable','apqp_gate_review','fmea_dfmea','fmea_pfmea',
    'control_plan','msa_study','spc_capability','attachment','psw','manual'
  )),
  source_selector text,
  demo boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (profile_id, code),
  UNIQUE (profile_id, sequence)
);
CREATE INDEX ppap_element_requirements_profile_idx
  ON ppap_element_requirements(tenant_id, profile_id, sequence);

CREATE TABLE ppap_level_rules (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  profile_id uuid NOT NULL REFERENCES ppap_client_profiles(id),
  level integer NOT NULL CHECK (level BETWEEN 1 AND 5),
  label text NOT NULL CHECK (length(trim(label)) > 0),
  demo boolean NOT NULL DEFAULT true,
  provenance text NOT NULL CHECK (length(trim(provenance)) > 0),
  created_by_user_id uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (profile_id, level)
);
CREATE INDEX ppap_level_rules_profile_idx ON ppap_level_rules(tenant_id, profile_id, level);

CREATE TABLE ppap_level_requirements (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  level_rule_id uuid NOT NULL REFERENCES ppap_level_rules(id),
  requirement_id uuid NOT NULL REFERENCES ppap_element_requirements(id),
  UNIQUE (level_rule_id, requirement_id)
);
CREATE INDEX ppap_level_requirements_level_idx
  ON ppap_level_requirements(tenant_id, level_rule_id);

CREATE TABLE ppap_submissions (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  project_id uuid NOT NULL REFERENCES projects(id),
  product_revision_id uuid NOT NULL REFERENCES product_revisions(id) ON DELETE RESTRICT,
  profile_id uuid NOT NULL REFERENCES ppap_client_profiles(id),
  level_rule_id uuid NOT NULL REFERENCES ppap_level_rules(id),
  code text NOT NULL CHECK (length(trim(code)) > 0),
  level integer NOT NULL CHECK (level BETWEEN 1 AND 5),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','ready','psw_signed')),
  demo boolean NOT NULL DEFAULT true,
  created_by_user_id uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, project_id, code)
);
CREATE INDEX ppap_submissions_project_idx
  ON ppap_submissions(tenant_id, project_id, created_at);
CREATE INDEX ppap_submissions_status_idx ON ppap_submissions(tenant_id, status);

CREATE TABLE ppap_submission_items (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  submission_id uuid NOT NULL REFERENCES ppap_submissions(id),
  requirement_id uuid NOT NULL REFERENCES ppap_element_requirements(id),
  required boolean NOT NULL DEFAULT true,
  status text NOT NULL DEFAULT 'missing'
    CHECK (status IN ('missing','draft','available','rejected')),
  source_kind text NOT NULL CHECK (source_kind IN (
    'product_revision','apqp_deliverable','apqp_gate_review','fmea_dfmea','fmea_pfmea',
    'control_plan','msa_study','spc_capability','attachment','psw','manual'
  )),
  source_entity_id uuid,
  source_version text,
  source_label text,
  note text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (submission_id, requirement_id)
);
CREATE INDEX ppap_submission_items_submission_idx
  ON ppap_submission_items(tenant_id, submission_id);

CREATE TABLE ppap_psw (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  submission_id uuid NOT NULL UNIQUE REFERENCES ppap_submissions(id),
  product_revision_id uuid NOT NULL REFERENCES product_revisions(id) ON DELETE RESTRICT,
  level integer NOT NULL CHECK (level BETWEEN 1 AND 5),
  statement text NOT NULL CHECK (length(trim(statement)) > 0),
  signature_intent text NOT NULL CHECK (length(trim(signature_intent)) > 0),
  signed_by_user_id uuid NOT NULL REFERENCES users(id),
  signed_by_role text NOT NULL,
  signed_at timestamptz NOT NULL DEFAULT now(),
  demo boolean NOT NULL DEFAULT true
);
CREATE INDEX ppap_psw_tenant_idx ON ppap_psw(tenant_id, signed_at);

-- Configuration is append-only: a changed matrix creates a new profile version.
CREATE FUNCTION ppap_configuration_immutable() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'ppap_configuration_immutable';
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER ppap_profile_immutable BEFORE UPDATE OR DELETE ON ppap_client_profiles
  FOR EACH ROW EXECUTE FUNCTION ppap_configuration_immutable();
CREATE TRIGGER ppap_element_immutable BEFORE UPDATE OR DELETE ON ppap_element_requirements
  FOR EACH ROW EXECUTE FUNCTION ppap_configuration_immutable();
CREATE TRIGGER ppap_level_rule_immutable BEFORE UPDATE OR DELETE ON ppap_level_rules
  FOR EACH ROW EXECUTE FUNCTION ppap_configuration_immutable();
CREATE TRIGGER ppap_level_requirement_immutable BEFORE UPDATE OR DELETE ON ppap_level_requirements
  FOR EACH ROW EXECUTE FUNCTION ppap_configuration_immutable();

-- A signed PSW freezes the submission identity and its item statuses.
CREATE FUNCTION guard_ppap_submission() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'ppap_submission_immutable';
  END IF;
  IF OLD.status = 'psw_signed' THEN
    RAISE EXCEPTION 'ppap_submission_signed_immutable';
  END IF;
  IF NEW.id <> OLD.id
    OR NEW.tenant_id <> OLD.tenant_id
    OR NEW.project_id <> OLD.project_id
    OR NEW.product_revision_id <> OLD.product_revision_id
    OR NEW.profile_id <> OLD.profile_id
    OR NEW.level_rule_id <> OLD.level_rule_id
    OR NEW.code <> OLD.code
    OR NEW.level <> OLD.level
    OR NEW.demo <> OLD.demo
    OR NEW.created_by_user_id <> OLD.created_by_user_id
  THEN
    RAISE EXCEPTION 'ppap_submission_identity_immutable';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER ppap_submission_guard BEFORE UPDATE OR DELETE ON ppap_submissions
  FOR EACH ROW EXECUTE FUNCTION guard_ppap_submission();

CREATE FUNCTION guard_ppap_submission_item() RETURNS trigger AS $$
DECLARE current_status text;
BEGIN
  IF TG_OP = 'DELETE' THEN
    SELECT status INTO current_status FROM ppap_submissions
      WHERE id = OLD.submission_id FOR UPDATE;
    IF current_status = 'psw_signed' THEN
      RAISE EXCEPTION 'ppap_submission_signed_immutable';
    END IF;
    RETURN OLD;
  END IF;
  SELECT status INTO current_status FROM ppap_submissions
    WHERE id = NEW.submission_id FOR UPDATE;
  IF current_status = 'psw_signed' THEN
    RAISE EXCEPTION 'ppap_submission_signed_immutable';
  END IF;
  IF TG_OP = 'UPDATE' AND (
    NEW.id <> OLD.id
    OR NEW.tenant_id <> OLD.tenant_id
    OR NEW.submission_id <> OLD.submission_id
    OR NEW.requirement_id <> OLD.requirement_id
    OR NEW.source_kind <> OLD.source_kind
  ) THEN
    RAISE EXCEPTION 'ppap_submission_item_identity_immutable';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER ppap_submission_item_guard
  BEFORE INSERT OR UPDATE OR DELETE ON ppap_submission_items
  FOR EACH ROW EXECUTE FUNCTION guard_ppap_submission_item();

CREATE FUNCTION ppap_psw_append_only() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'ppap_psw_immutable';
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER ppap_psw_append_only BEFORE UPDATE OR DELETE ON ppap_psw
  FOR EACH ROW EXECUTE FUNCTION ppap_psw_append_only();
