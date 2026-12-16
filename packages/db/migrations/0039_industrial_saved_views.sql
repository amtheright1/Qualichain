CREATE TABLE industrial_saved_views (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  table_kind text NOT NULL CHECK (table_kind IN ('articles','specifications','routings')),
  name text NOT NULL CHECK (btrim(name) <> ''),
  filters jsonb NOT NULL CHECK (jsonb_typeof(filters) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, user_id, table_kind, name)
);
