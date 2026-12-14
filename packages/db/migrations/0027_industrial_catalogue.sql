-- Industrial parties, requirements and article metadata.
CREATE TABLE industrial_parties (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  kind text NOT NULL CHECK (kind IN ('customer', 'supplier')),
  code text NOT NULL,
  name text NOT NULL,
  sector text,
  country text,
  address text,
  quality_contact text,
  quality_email text,
  external_reference text,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  UNIQUE (tenant_id, id, kind),
  UNIQUE (tenant_id, kind, code)
);

CREATE TABLE industrial_families (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  parent_id uuid,
  code text NOT NULL,
  name text NOT NULL,
  UNIQUE (tenant_id, id),
  UNIQUE (tenant_id, code),
  FOREIGN KEY (tenant_id, parent_id) REFERENCES industrial_families(tenant_id, id) ON DELETE RESTRICT,
  CHECK (parent_id IS DISTINCT FROM id)
);
CREATE INDEX industrial_families_parent_idx ON industrial_families(tenant_id, parent_id);
CREATE FUNCTION protect_industrial_family_parent() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.parent_id IS DISTINCT FROM OLD.parent_id THEN RAISE EXCEPTION 'industrial_family_parent_immutable'; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER industrial_family_parent_guard BEFORE UPDATE ON industrial_families
FOR EACH ROW EXECUTE FUNCTION protect_industrial_family_parent();
-- Also handle multi-row inserts. A parent must already exist before inserting a child.
CREATE FUNCTION check_industrial_family_parent() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.parent_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM industrial_families WHERE id=NEW.parent_id AND tenant_id=NEW.tenant_id
  ) THEN RAISE EXCEPTION 'industrial_family_parent_invalid'; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER industrial_family_insert_guard BEFORE INSERT ON industrial_families
FOR EACH ROW EXECUTE FUNCTION check_industrial_family_parent();

ALTER TABLE products
  ADD COLUMN family_id uuid,
  ADD COLUMN sourcing text CHECK (sourcing IN ('make', 'buy', 'both')),
  ADD COLUMN unit_code text,
  ADD CONSTRAINT industrial_product_family_fk FOREIGN KEY (tenant_id, family_id)
    REFERENCES industrial_families(tenant_id, id) ON DELETE RESTRICT;
CREATE INDEX industrial_product_family_idx ON products(tenant_id, family_id);

CREATE TABLE industrial_article_references (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL,
  product_id uuid NOT NULL,
  party_id uuid NOT NULL,
  reference text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, product_id) REFERENCES products(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, party_id) REFERENCES industrial_parties(tenant_id, id) ON DELETE RESTRICT,
  UNIQUE (tenant_id, product_id, party_id, reference),
  UNIQUE (tenant_id, party_id, reference)
);

CREATE TABLE industrial_customer_requirements (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL,
  customer_id uuid NOT NULL,
  party_kind text NOT NULL DEFAULT 'customer' CHECK (party_kind = 'customer'),
  code text NOT NULL,
  version integer NOT NULL CHECK (version > 0),
  module text NOT NULL CHECK (module IN ('general','special','apqp','fmea','control_plan','msa','spc','ppap')),
  title text NOT NULL,
  content text NOT NULL,
  source_reference text,
  created_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, customer_id, party_kind) REFERENCES industrial_parties(tenant_id, id, kind) ON DELETE RESTRICT,
  UNIQUE (tenant_id, customer_id, code, version)
);
CREATE TRIGGER industrial_customer_requirements_append_only BEFORE UPDATE OR DELETE
ON industrial_customer_requirements FOR EACH ROW EXECUTE FUNCTION protect_industrial_reference_identity();

-- Preserve the historical meaning of the legacy fields and backfill only coherent scopes.
INSERT INTO product_revision_contexts
  (id, tenant_id, product_id, product_revision_id, site_id, project_id, origin, created_at)
SELECT gen_random_uuid(), revision.tenant_id, revision.product_id, revision.id,
  site.id, project.id, 'legacy', revision.created_at
FROM product_revisions revision
LEFT JOIN projects project ON project.id = revision.project_id AND project.tenant_id = revision.tenant_id
JOIN sites site ON site.id = coalesce(revision.site_id, project.site_id) AND site.tenant_id = revision.tenant_id
WHERE revision.project_id IS NULL OR (project.id IS NOT NULL AND project.site_id = site.id)
ON CONFLICT (tenant_id, product_revision_id, site_id, project_id) DO NOTHING;

CREATE FUNCTION register_industrial_legacy_revision_scope() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO product_revision_contexts
    (id, tenant_id, product_id, product_revision_id, site_id, project_id, origin, created_by, created_at)
  SELECT gen_random_uuid(), NEW.tenant_id, NEW.product_id, NEW.id,
    site.id, project.id, 'legacy', NEW.created_by, NEW.created_at
  FROM sites site LEFT JOIN projects project ON project.id = NEW.project_id AND project.tenant_id = NEW.tenant_id
  WHERE site.id = coalesce(NEW.site_id, project.site_id) AND site.tenant_id = NEW.tenant_id
    AND (NEW.project_id IS NULL OR (project.id IS NOT NULL AND project.site_id = site.id))
  ON CONFLICT (tenant_id, product_revision_id, site_id, project_id) DO NOTHING;
  RETURN NEW;
END;
$$;
CREATE TRIGGER industrial_legacy_revision_scope AFTER INSERT ON product_revisions
FOR EACH ROW EXECUTE FUNCTION register_industrial_legacy_revision_scope();
