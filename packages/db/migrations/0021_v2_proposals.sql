-- V2 DEMO only: proposals never mutate approved FMEA or signed PPAP.
CREATE TABLE v2_ai_suggestions (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  project_id uuid NOT NULL REFERENCES projects(id),
  fmea_id uuid NOT NULL REFERENCES fmeas(id),
  source_version integer NOT NULL,
  adapter text NOT NULL DEFAULT 'DEMO-LOCAL-1',
  proposal text NOT NULL,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'accepted', 'rejected')),
  created_by_user_id uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_by_user_id uuid REFERENCES users(id),
  reviewed_at timestamptz,
  review_reason text,
  CHECK ((status = 'draft' AND reviewed_by_user_id IS NULL AND reviewed_at IS NULL AND review_reason IS NULL)
    OR (status <> 'draft' AND reviewed_by_user_id IS NOT NULL AND reviewed_at IS NOT NULL
      AND length(trim(review_reason)) > 0))
);
CREATE INDEX v2_ai_suggestions_scope_idx ON v2_ai_suggestions(tenant_id, project_id, fmea_id);

CREATE TABLE v2_ppap_trigger_rules (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  kind text NOT NULL CHECK (kind IN ('process', 'site', 'supplier')),
  version integer NOT NULL CHECK (version > 0),
  enabled boolean NOT NULL,
  provenance text NOT NULL CHECK (length(trim(provenance)) > 0),
  created_by_user_id uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, kind, version)
);
CREATE INDEX v2_ppap_trigger_rules_latest_idx ON v2_ppap_trigger_rules(tenant_id, kind, version DESC);

CREATE TABLE v2_ppap_change_events (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  project_id uuid NOT NULL REFERENCES projects(id),
  source_submission_id uuid NOT NULL REFERENCES ppap_submissions(id),
  kind text NOT NULL CHECK (kind IN ('process', 'site', 'supplier')),
  description text NOT NULL CHECK (length(trim(description)) > 0),
  rule_id uuid REFERENCES v2_ppap_trigger_rules(id),
  status text NOT NULL CHECK (status IN ('no_match', 'draft', 'accepted', 'rejected')),
  created_by_user_id uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_by_user_id uuid REFERENCES users(id),
  reviewed_at timestamptz,
  review_reason text,
  CHECK ((status IN ('no_match', 'draft') AND reviewed_by_user_id IS NULL
    AND reviewed_at IS NULL AND review_reason IS NULL)
    OR (status IN ('accepted', 'rejected') AND reviewed_by_user_id IS NOT NULL
      AND reviewed_at IS NOT NULL AND length(trim(review_reason)) > 0)),
  CHECK ((status = 'no_match' AND rule_id IS NULL) OR (status <> 'no_match' AND rule_id IS NOT NULL))
);
CREATE INDEX v2_ppap_change_events_scope_idx ON v2_ppap_change_events(tenant_id, project_id, source_submission_id);

CREATE FUNCTION v2_proposal_guard() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'v2_proposal_immutable'; END IF;
  IF OLD.status <> 'draft' OR NEW.status NOT IN ('accepted', 'rejected')
    OR NEW.id <> OLD.id OR NEW.tenant_id <> OLD.tenant_id
    OR NEW.project_id <> OLD.project_id OR NEW.created_by_user_id <> OLD.created_by_user_id
    OR NEW.created_at <> OLD.created_at OR NEW.reviewed_by_user_id IS NULL
    OR NEW.reviewed_at IS NULL OR length(trim(NEW.review_reason)) = 0 THEN
    RAISE EXCEPTION 'v2_proposal_transition_invalid';
  END IF;
  IF TG_TABLE_NAME = 'v2_ai_suggestions' THEN
    IF NEW.fmea_id <> OLD.fmea_id OR NEW.source_version <> OLD.source_version
      OR NEW.adapter <> OLD.adapter OR NEW.proposal <> OLD.proposal THEN
      RAISE EXCEPTION 'v2_proposal_identity_immutable';
    END IF;
  END IF;
  IF TG_TABLE_NAME = 'v2_ppap_change_events' THEN
    IF NEW.source_submission_id <> OLD.source_submission_id OR NEW.kind <> OLD.kind
      OR NEW.description <> OLD.description OR NEW.rule_id <> OLD.rule_id THEN
      RAISE EXCEPTION 'v2_proposal_identity_immutable';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER v2_ai_suggestion_guard BEFORE UPDATE OR DELETE ON v2_ai_suggestions
  FOR EACH ROW EXECUTE FUNCTION v2_proposal_guard();
CREATE TRIGGER v2_ppap_change_guard BEFORE UPDATE OR DELETE ON v2_ppap_change_events
  FOR EACH ROW EXECUTE FUNCTION v2_proposal_guard();
CREATE TRIGGER v2_ppap_trigger_immutable BEFORE UPDATE OR DELETE ON v2_ppap_trigger_rules
  FOR EACH ROW EXECUTE FUNCTION ppap_configuration_immutable();
