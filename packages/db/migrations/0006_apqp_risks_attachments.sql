-- Increment 5: APQP risk register/metrics and private product file imports.
-- Risk scales/bands are tenant configuration; no severity threshold is seeded.

CREATE TABLE risk_rating_profiles (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
  code text NOT NULL,
  name text NOT NULL,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  scale_min integer NOT NULL DEFAULT 1,
  scale_max integer NOT NULL DEFAULT 5,
  is_default boolean NOT NULL DEFAULT false,
  is_demo boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, code, version),
  CHECK (scale_min >= 1 AND scale_max >= scale_min)
);
CREATE INDEX risk_rating_profiles_tenant_idx ON risk_rating_profiles (tenant_id);

CREATE TABLE risk_rating_bands (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
  profile_id uuid NOT NULL REFERENCES risk_rating_profiles (id) ON DELETE CASCADE,
  sequence integer NOT NULL,
  min_score integer NOT NULL CHECK (min_score >= 0),
  max_score integer NOT NULL,
  label text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (profile_id, sequence),
  CHECK (max_score >= min_score)
);
CREATE INDEX risk_rating_bands_tenant_idx ON risk_rating_bands (tenant_id);

CREATE TABLE project_risks (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
  profile_id uuid NOT NULL REFERENCES risk_rating_profiles (id) ON DELETE RESTRICT,
  code text NOT NULL,
  title text NOT NULL,
  description text,
  category text,
  probability integer NOT NULL CHECK (probability > 0),
  severity integer NOT NULL CHECK (severity > 0),
  status text NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'mitigating', 'accepted', 'closed')),
  owner_user_id uuid REFERENCES users (id) ON DELETE SET NULL,
  due_date date,
  mitigation_plan text,
  created_by_user_id uuid NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (project_id, code)
);
CREATE INDEX project_risks_tenant_project_idx ON project_risks (tenant_id, project_id);
CREATE INDEX project_risks_owner_idx ON project_risks (owner_user_id);

CREATE TABLE attachments (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
  product_revision_id uuid NOT NULL REFERENCES product_revisions (id) ON DELETE RESTRICT,
  kind text NOT NULL DEFAULT 'other' CHECK (kind IN ('drawing', 'bom', 'other')),
  original_name text NOT NULL,
  logical_name text NOT NULL,
  storage_key text NOT NULL,
  mime_type text NOT NULL,
  size_bytes integer NOT NULL CHECK (size_bytes > 0),
  sha256 text NOT NULL,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  uploaded_by_user_id uuid NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, product_revision_id, kind, logical_name, version),
  UNIQUE (tenant_id, storage_key)
);
CREATE INDEX attachments_tenant_project_idx ON attachments (tenant_id, project_id);
CREATE INDEX attachments_revision_idx ON attachments (product_revision_id);

CREATE TABLE bom_items (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
  product_revision_id uuid NOT NULL REFERENCES product_revisions (id) ON DELETE RESTRICT,
  attachment_id uuid REFERENCES attachments (id) ON DELETE RESTRICT,
  item_code text NOT NULL,
  description text NOT NULL,
  quantity double precision NOT NULL CHECK (quantity >= 0),
  unit text NOT NULL,
  sequence integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (product_revision_id, item_code)
);
CREATE INDEX bom_items_tenant_revision_idx ON bom_items (tenant_id, product_revision_id);
CREATE INDEX bom_items_attachment_idx ON bom_items (attachment_id);

CREATE FUNCTION prevent_attachment_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'attachment_immutable';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER attachments_immutable
BEFORE UPDATE OR DELETE ON attachments
FOR EACH ROW EXECUTE FUNCTION prevent_attachment_mutation();

CREATE FUNCTION prevent_bom_item_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'bom_item_immutable';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER bom_items_immutable
BEFORE UPDATE OR DELETE ON bom_items
FOR EACH ROW EXECUTE FUNCTION prevent_bom_item_mutation();
