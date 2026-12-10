-- V2 DEMO training only. Attempts are independent from production quality records.
CREATE TABLE v2_training_attempts (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  site_id uuid REFERENCES sites(id),
  user_id uuid NOT NULL REFERENCES users(id),
  client_attempt_id uuid NOT NULL,
  course_code text NOT NULL,
  course_version integer NOT NULL CHECK (course_version > 0),
  answers jsonb NOT NULL,
  fingerprint text NOT NULL,
  correct_count integer NOT NULL,
  question_count integer NOT NULL CHECK (question_count > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (correct_count >= 0 AND correct_count <= question_count),
  UNIQUE (tenant_id, user_id, client_attempt_id)
);
CREATE INDEX v2_training_attempts_scope_idx
  ON v2_training_attempts(tenant_id, user_id, site_id, course_code, course_version, created_at);

CREATE FUNCTION v2_training_attempt_immutable() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'v2_training_attempt_immutable';
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER v2_training_attempt_guard BEFORE UPDATE OR DELETE ON v2_training_attempts
  FOR EACH ROW EXECUTE FUNCTION v2_training_attempt_immutable();
