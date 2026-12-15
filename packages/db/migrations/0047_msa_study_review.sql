CREATE UNIQUE INDEX msa_studies_tenant_id_unique ON msa_studies (tenant_id, id);

CREATE TABLE msa_study_reviews (
  study_id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL,
  decision text NOT NULL CHECK (decision IN ('approved', 'rejected')),
  comment text NOT NULL CHECK (length(trim(comment)) BETWEEN 1 AND 2000),
  reviewer_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  decided_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, study_id) REFERENCES msa_studies (tenant_id, id) ON DELETE RESTRICT
);

CREATE TRIGGER msa_study_reviews_immutable BEFORE UPDATE OR DELETE ON msa_study_reviews
  FOR EACH ROW EXECUTE FUNCTION msa_append_only();
