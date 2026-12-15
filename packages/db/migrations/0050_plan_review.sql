CREATE UNIQUE INDEX plan_review_scope ON control_plan_revisions(tenant_id,id);
CREATE TABLE plan_reviews(
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL, revision_id uuid NOT NULL,
 sequence integer NOT NULL, actor_id uuid NOT NULL REFERENCES users(id),
 decision text NOT NULL CHECK(decision IN ('submitted','accepted','rejected')),
 comment text NOT NULL CHECK(length(trim(comment)) BETWEEN 1 AND 2000),
 snapshot jsonb NOT NULL, digest text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(revision_id,sequence),
 FOREIGN KEY (tenant_id,revision_id) REFERENCES control_plan_revisions(tenant_id,id));
CREATE TRIGGER plan_reviews_immutable BEFORE UPDATE OR DELETE ON plan_reviews
 FOR EACH ROW EXECUTE FUNCTION msa_append_only();
