-- Incrément 7: generic, non-normative exports and human-reviewed NC proposals.
ALTER TABLE fmeas ADD COLUMN parent_fmea_id uuid REFERENCES fmeas(id) ON DELETE RESTRICT;
CREATE UNIQUE INDEX fmeas_parent_version_unique ON fmeas(parent_fmea_id, version);
ALTER TABLE fmeas DROP CONSTRAINT fmeas_status_check;
ALTER TABLE fmeas ADD CONSTRAINT fmeas_status_check
  CHECK (status IN ('draft','in_progress','in_review','approved','archived'));

CREATE TABLE fmea_workflow_events (
  id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES tenants(id),
  fmea_id uuid NOT NULL REFERENCES fmeas(id) ON DELETE RESTRICT,
  actor_user_id uuid NOT NULL REFERENCES users(id), action text NOT NULL
    CHECK (action IN ('submitted','approved','changes_requested')),
  from_status text NOT NULL, to_status text NOT NULL,
  comment text NOT NULL CHECK (length(trim(comment)) > 0),
  occurred_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX fmea_workflow_events_document_idx ON fmea_workflow_events(tenant_id, fmea_id, occurred_at);

CREATE TABLE fmea_nonconformities (
  id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES tenants(id),
  project_id uuid NOT NULL REFERENCES projects(id),
  fmea_id uuid NOT NULL REFERENCES fmeas(id) ON DELETE RESTRICT,
  chain_id uuid NOT NULL REFERENCES fmea_failure_chains(id) ON DELETE RESTRICT,
  kind text NOT NULL CHECK (kind IN ('nonconformity','claim')),
  external_reference text NOT NULL,
  description text NOT NULL,
  created_by_user_id uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, project_id, external_reference)
);

CREATE TABLE fmea_change_proposals (
  id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES tenants(id),
  nonconformity_id uuid NOT NULL REFERENCES fmea_nonconformities(id) ON DELETE RESTRICT,
  source_fmea_id uuid NOT NULL REFERENCES fmeas(id) ON DELETE RESTRICT,
  chain_id uuid NOT NULL REFERENCES fmea_failure_chains(id) ON DELETE RESTRICT,
  old_effect text NOT NULL, proposed_effect text NOT NULL,
  rationale text NOT NULL, status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','accepted','rejected')),
  created_by_user_id uuid NOT NULL REFERENCES users(id),
  reviewed_by_user_id uuid REFERENCES users(id),
  review_comment text, new_fmea_id uuid REFERENCES fmeas(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(), reviewed_at timestamptz,
  UNIQUE (nonconformity_id),
  CHECK ((status = 'pending' AND reviewed_by_user_id IS NULL AND new_fmea_id IS NULL)
    OR (status = 'accepted' AND reviewed_by_user_id IS NOT NULL AND new_fmea_id IS NOT NULL)
    OR (status = 'rejected' AND reviewed_by_user_id IS NOT NULL AND new_fmea_id IS NULL))
);

CREATE TABLE fmea_export_templates (
  id uuid PRIMARY KEY, code text NOT NULL, version integer NOT NULL CHECK (version > 0),
  format text NOT NULL CHECK (format IN ('xlsx','pdf')),
  is_demo boolean NOT NULL DEFAULT true,
  UNIQUE (code, version)
);
INSERT INTO fmea_export_templates (id,code,version,format,is_demo) VALUES
  ('00000000-0000-4000-8000-000000000701','GENERIC-FMEA-XLSX',1,'xlsx',true),
  ('00000000-0000-4000-8000-000000000702','GENERIC-FMEA-PDF',1,'pdf',true);

CREATE TABLE fmea_export_jobs (
  id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES tenants(id),
  fmea_id uuid NOT NULL REFERENCES fmeas(id) ON DELETE RESTRICT,
  template_id uuid NOT NULL REFERENCES fmea_export_templates(id) ON DELETE RESTRICT,
  requested_by_user_id uuid NOT NULL REFERENCES users(id),
  content_base64 text NOT NULL, sha256 text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX fmea_export_jobs_tenant_idx ON fmea_export_jobs(tenant_id, fmea_id);

CREATE TRIGGER fmea_workflow_append_only BEFORE UPDATE OR DELETE ON fmea_workflow_events
FOR EACH ROW EXECUTE FUNCTION prevent_fmea_mutation();
CREATE TRIGGER fmea_nc_append_only BEFORE UPDATE OR DELETE ON fmea_nonconformities
FOR EACH ROW EXECUTE FUNCTION prevent_fmea_mutation();
CREATE TRIGGER fmea_export_template_immutable BEFORE UPDATE OR DELETE ON fmea_export_templates
FOR EACH ROW EXECUTE FUNCTION prevent_fmea_mutation();
CREATE TRIGGER fmea_export_job_immutable BEFORE UPDATE OR DELETE ON fmea_export_jobs
FOR EACH ROW EXECUTE FUNCTION prevent_fmea_mutation();

CREATE FUNCTION guard_fmea_proposal() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'fmea_proposal_immutable'; END IF;
  IF OLD.status <> 'pending' OR NEW.status NOT IN ('accepted','rejected')
    OR NEW.id <> OLD.id OR NEW.created_at <> OLD.created_at
    OR NEW.tenant_id <> OLD.tenant_id OR NEW.source_fmea_id <> OLD.source_fmea_id
    OR NEW.nonconformity_id <> OLD.nonconformity_id OR NEW.chain_id <> OLD.chain_id
    OR NEW.old_effect <> OLD.old_effect OR NEW.proposed_effect <> OLD.proposed_effect
    OR NEW.rationale <> OLD.rationale OR NEW.created_by_user_id <> OLD.created_by_user_id
    OR NEW.reviewed_by_user_id IS NULL
    OR NEW.reviewed_by_user_id = OLD.created_by_user_id
    OR NEW.reviewed_at IS NULL OR length(trim(COALESCE(NEW.review_comment,''))) = 0
  THEN RAISE EXCEPTION 'fmea_proposal_immutable'; END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER fmea_proposal_guard BEFORE UPDATE OR DELETE ON fmea_change_proposals
FOR EACH ROW EXECUTE FUNCTION guard_fmea_proposal();

-- Approved document metadata cannot be silently rewritten or deleted.
CREATE FUNCTION guard_fmea_document() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status = 'approved' THEN RAISE EXCEPTION 'fmea_approved_immutable'; END IF;
    RETURN OLD;
  END IF;
  IF OLD.status = 'approved' THEN RAISE EXCEPTION 'fmea_approved_immutable'; END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER fmea_document_guard BEFORE UPDATE OR DELETE ON fmeas
FOR EACH ROW EXECUTE FUNCTION guard_fmea_document();
