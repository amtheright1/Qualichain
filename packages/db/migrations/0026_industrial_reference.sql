-- Industrial reference foundations. Existing UUIDs remain the exact proof targets.
ALTER TABLE products
  ADD COLUMN item_type text NOT NULL DEFAULT 'unclassified'
    CHECK (item_type IN ('unclassified', 'finished', 'assembly', 'component', 'raw_material', 'intermediate')),
  ADD COLUMN status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  ADD COLUMN created_by uuid REFERENCES users(id) ON DELETE RESTRICT,
  ADD CONSTRAINT products_tenant_id_id_unique UNIQUE (tenant_id, id);

ALTER TABLE sites ADD CONSTRAINT sites_tenant_id_id_unique UNIQUE (tenant_id, id);
ALTER TABLE projects
  ADD CONSTRAINT projects_tenant_site_id_unique UNIQUE (tenant_id, site_id, id);
ALTER TABLE characteristic_classes
  ADD CONSTRAINT characteristic_classes_tenant_id_unique UNIQUE (tenant_id, id);
ALTER TABLE customer_symbols
  ADD CONSTRAINT customer_symbols_tenant_id_unique UNIQUE (tenant_id, id);

-- Fail closed on inconsistent ownership. The migration runner rolls the entire file back.
DO $$
DECLARE invalid_id uuid;
BEGIN
  SELECT revision.id INTO invalid_id
  FROM product_revisions revision
  JOIN products product ON product.id = revision.product_id
  WHERE revision.tenant_id <> product.tenant_id LIMIT 1;
  IF FOUND THEN RAISE EXCEPTION 'industrial_revision_owner_mismatch: %', invalid_id; END IF;

  SELECT spec.id INTO invalid_id
  FROM characteristics spec
  JOIN product_revisions revision ON revision.id = spec.product_revision_id
  JOIN characteristic_classes class ON class.id = spec.class_id
  LEFT JOIN customer_symbols symbol ON symbol.id = spec.customer_symbol_id
  WHERE spec.tenant_id <> revision.tenant_id OR spec.tenant_id <> class.tenant_id
    OR (symbol.id IS NOT NULL AND spec.tenant_id <> symbol.tenant_id) LIMIT 1;
  IF FOUND THEN RAISE EXCEPTION 'industrial_specification_owner_mismatch: %', invalid_id; END IF;
END;
$$;

ALTER TABLE product_revisions
  ADD COLUMN previous_revision_id uuid,
  ADD COLUMN created_by uuid REFERENCES users(id) ON DELETE RESTRICT,
  ADD COLUMN change_reason text,
  ADD CONSTRAINT product_revisions_tenant_product_id_unique UNIQUE (tenant_id, product_id, id),
  ADD CONSTRAINT product_revisions_product_owner_fk FOREIGN KEY (tenant_id, product_id)
    REFERENCES products(tenant_id, id) ON DELETE RESTRICT,
  ADD CONSTRAINT product_revisions_predecessor_fk FOREIGN KEY (tenant_id, product_id, previous_revision_id)
    REFERENCES product_revisions(tenant_id, product_id, id) ON DELETE RESTRICT,
  ADD CONSTRAINT product_revisions_predecessor_check CHECK (
    previous_revision_id IS NULL OR (previous_revision_id <> id AND nullif(btrim(change_reason), '') IS NOT NULL)
  );

CREATE TABLE characteristic_identities (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL,
  product_id uuid NOT NULL,
  code text NOT NULL,
  kind text NOT NULL DEFAULT 'unspecified' CHECK (kind IN ('unspecified', 'product', 'process')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT characteristic_identities_product_fk FOREIGN KEY (tenant_id, product_id)
    REFERENCES products(tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT characteristic_identities_code_unique UNIQUE (tenant_id, code),
  CONSTRAINT characteristic_identities_key UNIQUE (tenant_id, product_id, id, code)
);

ALTER TABLE characteristics
  ADD COLUMN product_id uuid,
  ADD COLUMN identity_id uuid,
  ADD COLUMN specification_version integer NOT NULL DEFAULT 1 CHECK (specification_version > 0),
  ADD COLUMN previous_specification_id uuid,
  ADD COLUMN specification_kind text NOT NULL DEFAULT 'unspecified'
    CHECK (specification_kind IN ('unspecified', 'quantitative', 'qualitative')),
  ADD COLUMN acceptance_criterion text,
  ADD COLUMN source_reference text,
  ADD COLUMN created_by uuid REFERENCES users(id) ON DELETE RESTRICT,
  ADD COLUMN change_reason text;

-- One identity per legacy row. Reusing the UUID value in a different table is
-- deterministic and never infers a relationship between different legacy rows.
INSERT INTO characteristic_identities (id, tenant_id, product_id, code, created_at)
SELECT spec.id, spec.tenant_id, revision.product_id, spec.code, spec.created_at
FROM characteristics spec JOIN product_revisions revision ON revision.id = spec.product_revision_id
ON CONFLICT (id) DO NOTHING;

ALTER TABLE characteristics DISABLE TRIGGER characteristics_revision_guard;
UPDATE characteristics spec
SET identity_id = identity.id, product_id = identity.product_id,
  specification_kind = CASE WHEN num_nonnulls(spec.nominal_value, spec.lower_limit, spec.upper_limit) > 0
    THEN 'quantitative' ELSE 'unspecified' END
FROM characteristic_identities identity WHERE identity.id = spec.id AND spec.identity_id IS NULL;
ALTER TABLE characteristics ENABLE TRIGGER characteristics_revision_guard;

DROP INDEX characteristics_tenant_code_unique;
ALTER TABLE characteristics
  ALTER COLUMN product_id SET NOT NULL,
  ALTER COLUMN identity_id SET NOT NULL,
  ADD CONSTRAINT characteristics_identity_fk FOREIGN KEY (tenant_id, product_id, identity_id, code)
    REFERENCES characteristic_identities(tenant_id, product_id, id, code) ON DELETE RESTRICT,
  ADD CONSTRAINT characteristics_revision_owner_fk FOREIGN KEY (tenant_id, product_id, product_revision_id)
    REFERENCES product_revisions(tenant_id, product_id, id) ON DELETE RESTRICT,
  ADD CONSTRAINT characteristics_class_owner_fk FOREIGN KEY (tenant_id, class_id)
    REFERENCES characteristic_classes(tenant_id, id) ON DELETE RESTRICT,
  ADD CONSTRAINT characteristics_symbol_owner_fk FOREIGN KEY (tenant_id, customer_symbol_id)
    REFERENCES customer_symbols(tenant_id, id) ON DELETE RESTRICT,
  ADD CONSTRAINT characteristics_identity_version_unique UNIQUE (tenant_id, identity_id, specification_version),
  ADD CONSTRAINT characteristics_identity_revision_unique UNIQUE (tenant_id, identity_id, product_revision_id),
  ADD CONSTRAINT characteristics_specification_key UNIQUE (tenant_id, identity_id, id),
  ADD CONSTRAINT characteristics_previous_fk FOREIGN KEY (tenant_id, identity_id, previous_specification_id)
    REFERENCES characteristics(tenant_id, identity_id, id) ON DELETE RESTRICT,
  ADD CONSTRAINT characteristics_specification_chain_check CHECK (
    (specification_version = 1 AND previous_specification_id IS NULL) OR
    (specification_version > 1 AND previous_specification_id IS NOT NULL
      AND previous_specification_id <> id AND nullif(btrim(change_reason), '') IS NOT NULL)
  ),
  ADD CONSTRAINT characteristics_qualitative_check CHECK (
    specification_kind <> 'qualitative' OR (
      nullif(btrim(acceptance_criterion), '') IS NOT NULL AND
      num_nonnulls(nominal_value, lower_limit, upper_limit) = 0
    )
  );
CREATE INDEX characteristics_tenant_code_idx ON characteristics (tenant_id, code);
CREATE INDEX characteristics_previous_idx ON characteristics (tenant_id, identity_id, previous_specification_id);

CREATE FUNCTION initialize_characteristic_specification() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  revision_product_id uuid;
  previous_version integer;
BEGIN
  SELECT product_id INTO revision_product_id FROM product_revisions
  WHERE tenant_id = NEW.tenant_id AND id = NEW.product_revision_id FOR SHARE;
  NEW.product_id := coalesce(NEW.product_id, revision_product_id);
  IF NEW.identity_id IS NULL THEN
    NEW.identity_id := NEW.id;
    INSERT INTO characteristic_identities (id, tenant_id, product_id, code, created_at)
    VALUES (NEW.id, NEW.tenant_id, NEW.product_id, NEW.code, NEW.created_at);
  END IF;
  IF NEW.specification_kind = 'unspecified'
    AND num_nonnulls(NEW.nominal_value, NEW.lower_limit, NEW.upper_limit) > 0 THEN
    NEW.specification_kind := 'quantitative';
  END IF;
  IF NEW.previous_specification_id IS NOT NULL THEN
    SELECT specification_version INTO previous_version FROM characteristics
    WHERE tenant_id = NEW.tenant_id AND identity_id = NEW.identity_id
      AND id = NEW.previous_specification_id;
    IF NEW.specification_version - 1 IS DISTINCT FROM previous_version THEN
      RAISE EXCEPTION 'industrial_specification_predecessor_invalid';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER characteristics_initialize_specification BEFORE INSERT ON characteristics
FOR EACH ROW EXECUTE FUNCTION initialize_characteristic_specification();

CREATE TABLE product_revision_contexts (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL,
  product_id uuid NOT NULL,
  product_revision_id uuid NOT NULL,
  site_id uuid NOT NULL,
  project_id uuid,
  origin text NOT NULL DEFAULT 'explicit' CHECK (origin IN ('legacy', 'explicit')),
  created_by uuid REFERENCES users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT revision_contexts_tenant_id_unique UNIQUE (tenant_id, id),
  CONSTRAINT revision_contexts_scope_unique UNIQUE NULLS NOT DISTINCT
    (tenant_id, product_revision_id, site_id, project_id),
  CONSTRAINT revision_contexts_revision_fk FOREIGN KEY (tenant_id, product_id, product_revision_id)
    REFERENCES product_revisions(tenant_id, product_id, id) ON DELETE RESTRICT,
  CONSTRAINT revision_contexts_site_fk FOREIGN KEY (tenant_id, site_id)
    REFERENCES sites(tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT revision_contexts_project_fk FOREIGN KEY (tenant_id, site_id, project_id)
    REFERENCES projects(tenant_id, site_id, id) ON DELETE RESTRICT
);
CREATE INDEX revision_contexts_site_product_idx ON product_revision_contexts (tenant_id, site_id, product_id);
CREATE INDEX revision_contexts_site_project_idx ON product_revision_contexts (tenant_id, site_id, project_id);

-- Lift only coherent, explicit legacy scopes. A legacy attachment never implies
-- production applicability or site-wide permission to share with other projects.
INSERT INTO product_revision_contexts
  (id, tenant_id, product_id, product_revision_id, site_id, project_id, origin, created_at)
SELECT revision.id, revision.tenant_id, revision.product_id, revision.id,
  site.id, project.id, 'legacy', revision.created_at
FROM product_revisions revision
LEFT JOIN projects project ON project.id = revision.project_id AND project.tenant_id = revision.tenant_id
JOIN sites site ON site.id = coalesce(revision.site_id, project.site_id) AND site.tenant_id = revision.tenant_id
WHERE revision.project_id IS NULL OR (project.id IS NOT NULL AND project.site_id = site.id)
ON CONFLICT (tenant_id, product_revision_id, site_id, project_id) DO NOTHING;

CREATE TABLE product_revision_applicabilities (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL,
  context_id uuid NOT NULL,
  starts_on date NOT NULL,
  ends_on date,
  created_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  reason text NOT NULL CHECK (btrim(reason) <> ''),
  created_at timestamptz NOT NULL DEFAULT now(),
  closed_on date,
  closed_by uuid REFERENCES users(id) ON DELETE RESTRICT,
  closure_reason text,
  closed_at timestamptz,
  CONSTRAINT revision_applicabilities_context_fk FOREIGN KEY (tenant_id, context_id)
    REFERENCES product_revision_contexts(tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT revision_applicabilities_dates_check CHECK (ends_on IS NULL OR ends_on > starts_on),
  CONSTRAINT revision_applicabilities_closure_check CHECK (
    (num_nonnulls(closed_on, closed_by, closure_reason, closed_at) = 0) OR
    (num_nonnulls(closed_on, closed_by, closure_reason, closed_at) = 4
      AND closed_on >= starts_on AND (ends_on IS NULL OR closed_on < ends_on)
      AND btrim(closure_reason) <> '')
  )
);
CREATE INDEX revision_applicabilities_context_idx ON product_revision_applicabilities (tenant_id, context_id);

CREATE FUNCTION protect_industrial_reference_identity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'industrial_reference_identity_immutable';
END;
$$;
CREATE TRIGGER characteristic_identities_immutable BEFORE UPDATE OR DELETE ON characteristic_identities
FOR EACH ROW EXECUTE FUNCTION protect_industrial_reference_identity();
-- A specification can also be referenced by a historical payload without a
-- foreign key, including a demo work package created while its revision is draft.
CREATE TRIGGER characteristics_no_delete BEFORE DELETE ON characteristics
FOR EACH ROW EXECUTE FUNCTION protect_industrial_reference_identity();
CREATE TRIGGER revision_contexts_immutable BEFORE UPDATE OR DELETE ON product_revision_contexts
FOR EACH ROW EXECUTE FUNCTION protect_industrial_reference_identity();

CREATE FUNCTION guard_revision_applicability() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  target product_revision_contexts%ROWTYPE;
  revision_status text;
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'industrial_applicability_immutable'; END IF;
  IF TG_OP = 'UPDATE' AND (
    OLD.closed_on IS NOT NULL OR NEW.closed_on IS NULL OR NEW.closed_on < CURRENT_DATE OR
    (to_jsonb(NEW) - ARRAY['closed_on', 'closed_by', 'closure_reason', 'closed_at'])
      IS DISTINCT FROM
    (to_jsonb(OLD) - ARRAY['closed_on', 'closed_by', 'closure_reason', 'closed_at'])
  ) THEN RAISE EXCEPTION 'industrial_applicability_immutable'; END IF;
  IF TG_OP = 'INSERT' AND (NEW.closed_on IS NOT NULL OR NEW.starts_on < CURRENT_DATE) THEN
    RAISE EXCEPTION 'industrial_applicability_date_invalid';
  END IF;

  SELECT * INTO STRICT target FROM product_revision_contexts
  WHERE tenant_id = NEW.tenant_id AND id = NEW.context_id;
  -- Serialize competing schedules for the same article, including site-wide
  -- rows that intersect project rows. A row write also detects stale snapshots
  -- at higher isolation levels. No article metadata is changed.
  UPDATE products SET updated_at = updated_at WHERE tenant_id = target.tenant_id AND id = target.product_id
    AND (TG_OP = 'UPDATE' OR status = 'active');
  IF NOT FOUND THEN RAISE EXCEPTION 'industrial_article_archived'; END IF;
  IF TG_OP = 'UPDATE' THEN RETURN NEW; END IF;

  SELECT status INTO revision_status FROM product_revisions
  WHERE tenant_id = target.tenant_id AND id = target.product_revision_id FOR SHARE;
  IF revision_status IS DISTINCT FROM 'approved' THEN
    RAISE EXCEPTION 'industrial_revision_not_approved';
  END IF;

  IF EXISTS (
    SELECT 1 FROM product_revision_applicabilities current
    JOIN product_revision_contexts scope ON scope.tenant_id = current.tenant_id
      AND scope.id = current.context_id
    WHERE scope.tenant_id = target.tenant_id AND scope.site_id = target.site_id
      AND scope.product_id = target.product_id
      AND (scope.project_id IS NULL OR target.project_id IS NULL OR scope.project_id = target.project_id)
      AND daterange(current.starts_on, coalesce(current.closed_on, current.ends_on), '[)')
        && daterange(NEW.starts_on, NEW.ends_on, '[)')
  ) THEN RAISE EXCEPTION 'industrial_applicability_overlap'; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER revision_applicabilities_guard BEFORE INSERT OR UPDATE OR DELETE
ON product_revision_applicabilities FOR EACH ROW EXECUTE FUNCTION guard_revision_applicability();
