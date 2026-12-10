-- Incrément 16 : FAI et accès nominatif DÉMO — non normatifs.
-- Aucun formulaire EN9102, portail public ou modèle client protégé n'est fourni.
CREATE TABLE fai_records (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  submission_id uuid NOT NULL REFERENCES ppap_submissions(id),
  product_revision_id uuid NOT NULL REFERENCES product_revisions(id),
  template_code text NOT NULL DEFAULT 'DEMO-FAI-3',
  template_version integer NOT NULL DEFAULT 1 CHECK (template_version > 0),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'finalized')),
  created_by_user_id uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  finalized_at timestamptz,
  UNIQUE (submission_id),
  CHECK ((status = 'draft' AND finalized_at IS NULL) OR
         (status = 'finalized' AND finalized_at IS NOT NULL))
);
CREATE INDEX fai_records_tenant_idx ON fai_records(tenant_id, submission_id);

CREATE TABLE fai_forms (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  record_id uuid NOT NULL REFERENCES fai_records(id),
  form_number integer NOT NULL CHECK (form_number BETWEEN 1 AND 3),
  title text NOT NULL,
  source_kind text NOT NULL CHECK (source_kind IN ('product_revision', 'ppap_submission')),
  source_entity_id uuid NOT NULL,
  source_version text NOT NULL,
  UNIQUE (record_id, form_number)
);
CREATE INDEX fai_forms_record_idx ON fai_forms(tenant_id, record_id);

CREATE TABLE fai_characteristics (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  record_id uuid NOT NULL REFERENCES fai_records(id),
  characteristic_id uuid NOT NULL REFERENCES characteristics(id),
  observed_value text,
  note text,
  recorded_by_user_id uuid REFERENCES users(id),
  recorded_at timestamptz,
  UNIQUE (record_id, characteristic_id),
  CHECK ((observed_value IS NULL AND recorded_at IS NULL AND recorded_by_user_id IS NULL)
    OR (observed_value IS NOT NULL AND recorded_at IS NOT NULL AND recorded_by_user_id IS NOT NULL))
);
CREATE INDEX fai_characteristics_record_idx ON fai_characteristics(tenant_id, record_id);

CREATE TABLE ppap_share_grants (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  submission_id uuid NOT NULL REFERENCES ppap_submissions(id),
  granted_to_user_id uuid NOT NULL REFERENCES users(id),
  granted_by_user_id uuid NOT NULL REFERENCES users(id),
  reason text NOT NULL CHECK (length(trim(reason)) > 0),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  revoked_by_user_id uuid REFERENCES users(id),
  revoke_reason text,
  CHECK ((revoked_at IS NULL AND revoked_by_user_id IS NULL AND revoke_reason IS NULL)
    OR (revoked_at IS NOT NULL AND revoked_by_user_id IS NOT NULL AND length(trim(revoke_reason)) > 0))
);
CREATE INDEX ppap_share_grants_grantee_idx
  ON ppap_share_grants(tenant_id, granted_to_user_id, expires_at);
CREATE INDEX ppap_share_grants_submission_idx
  ON ppap_share_grants(tenant_id, submission_id);

CREATE TABLE ppap_client_decisions (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  grant_id uuid NOT NULL UNIQUE REFERENCES ppap_share_grants(id),
  submission_id uuid NOT NULL REFERENCES ppap_submissions(id),
  decided_by_user_id uuid NOT NULL REFERENCES users(id),
  decision text NOT NULL CHECK (decision IN ('acknowledged', 'changes_requested', 'rejected')),
  comment text NOT NULL CHECK (length(trim(comment)) > 0),
  decided_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ppap_client_decisions_submission_idx
  ON ppap_client_decisions(tenant_id, submission_id);

CREATE FUNCTION guard_fai_record() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' OR OLD.status = 'finalized' THEN
    RAISE EXCEPTION 'fai_record_immutable';
  END IF;
  IF NEW.id <> OLD.id OR NEW.tenant_id <> OLD.tenant_id
    OR NEW.submission_id <> OLD.submission_id
    OR NEW.product_revision_id <> OLD.product_revision_id
    OR NEW.template_code <> OLD.template_code
    OR NEW.template_version <> OLD.template_version
    OR NEW.created_by_user_id <> OLD.created_by_user_id
    OR NEW.created_at <> OLD.created_at
    OR NEW.status <> 'finalized' OR NEW.finalized_at IS NULL THEN
    RAISE EXCEPTION 'fai_record_transition_invalid';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER fai_record_guard BEFORE UPDATE OR DELETE ON fai_records
  FOR EACH ROW EXECUTE FUNCTION guard_fai_record();

CREATE FUNCTION guard_fai_child() RETURNS trigger AS $$
DECLARE parent_status text;
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'fai_child_immutable'; END IF;
  SELECT status INTO parent_status FROM fai_records
    WHERE id = NEW.record_id AND tenant_id = NEW.tenant_id FOR UPDATE;
  IF parent_status IS NULL OR parent_status = 'finalized' THEN
    RAISE EXCEPTION 'fai_record_immutable';
  END IF;
  IF TG_TABLE_NAME = 'fai_forms' AND TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'fai_form_immutable';
  END IF;
  IF TG_TABLE_NAME = 'fai_characteristics' THEN
    IF TG_OP = 'UPDATE' AND
      (NEW.id <> OLD.id OR NEW.tenant_id <> OLD.tenant_id
        OR NEW.record_id <> OLD.record_id OR NEW.characteristic_id <> OLD.characteristic_id) THEN
      RAISE EXCEPTION 'fai_characteristic_identity_immutable';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER fai_form_guard BEFORE INSERT OR UPDATE OR DELETE ON fai_forms
  FOR EACH ROW EXECUTE FUNCTION guard_fai_child();
CREATE TRIGGER fai_characteristic_guard BEFORE INSERT OR UPDATE OR DELETE ON fai_characteristics
  FOR EACH ROW EXECUTE FUNCTION guard_fai_child();

CREATE FUNCTION guard_ppap_share_grant() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' OR OLD.revoked_at IS NOT NULL THEN
    RAISE EXCEPTION 'ppap_grant_immutable';
  END IF;
  IF NEW.id <> OLD.id OR NEW.tenant_id <> OLD.tenant_id
    OR NEW.submission_id <> OLD.submission_id
    OR NEW.granted_to_user_id <> OLD.granted_to_user_id
    OR NEW.granted_by_user_id <> OLD.granted_by_user_id
    OR NEW.reason <> OLD.reason OR NEW.expires_at <> OLD.expires_at
    OR NEW.created_at <> OLD.created_at OR NEW.revoked_at IS NULL
    OR NEW.revoked_by_user_id IS NULL OR length(trim(NEW.revoke_reason)) = 0 THEN
    RAISE EXCEPTION 'ppap_grant_transition_invalid';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER ppap_share_grant_guard BEFORE UPDATE OR DELETE ON ppap_share_grants
  FOR EACH ROW EXECUTE FUNCTION guard_ppap_share_grant();
CREATE TRIGGER ppap_client_decision_append_only BEFORE UPDATE OR DELETE ON ppap_client_decisions
  FOR EACH ROW EXECUTE FUNCTION ppap_configuration_immutable();
