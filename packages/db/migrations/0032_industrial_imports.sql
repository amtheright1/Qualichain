CREATE TABLE industrial_imports (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  actor_user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  digest text NOT NULL CHECK (digest ~ '^[0-9a-f]{64}$'),
  category text NOT NULL CHECK (category IN ('article','customer','supplier')),
  preview jsonb NOT NULL,
  imported_count integer CHECK (imported_count > 0),
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((completed_at IS NULL) = (imported_count IS NULL)),
  UNIQUE(tenant_id, actor_user_id, digest)
);
CREATE INDEX industrial_import_history ON industrial_imports(tenant_id,actor_user_id,created_at DESC);
