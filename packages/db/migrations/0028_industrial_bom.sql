CREATE TABLE industrial_bom_versions (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL,
  product_id uuid NOT NULL,
  product_revision_id uuid NOT NULL,
  previous_id uuid,
  version integer NOT NULL CHECK (version > 0),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','sealed')),
  reason text NOT NULL CHECK (length(btrim(reason)) > 0),
  created_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  sealed_by uuid REFERENCES users(id) ON DELETE RESTRICT,
  sealed_at timestamptz,
  lock_version integer NOT NULL DEFAULT 0 CHECK (lock_version >= 0),
  UNIQUE (tenant_id, id),
  UNIQUE (tenant_id, product_id, id),
  UNIQUE (tenant_id, product_revision_id, id),
  UNIQUE (tenant_id, product_revision_id, version),
  FOREIGN KEY (tenant_id, product_id, product_revision_id)
    REFERENCES product_revisions(tenant_id, product_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, product_revision_id, previous_id)
    REFERENCES industrial_bom_versions(tenant_id, product_revision_id, id) ON DELETE RESTRICT,
  CHECK ((status = 'sealed' AND sealed_by IS NOT NULL AND sealed_at IS NOT NULL) OR
    (status = 'draft' AND sealed_by IS NULL AND sealed_at IS NULL))
);
CREATE TABLE industrial_bom_lines (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL,
  bom_version_id uuid NOT NULL,
  component_id uuid NOT NULL,
  component_revision_id uuid,
  child_bom_version_id uuid,
  position integer NOT NULL CHECK (position > 0),
  quantity numeric(18,6) NOT NULL CHECK (quantity > 0 AND quantity <> 'NaN'),
  unit text NOT NULL CHECK (length(btrim(unit)) > 0),
  UNIQUE (tenant_id, bom_version_id, position),
  FOREIGN KEY (tenant_id, bom_version_id) REFERENCES industrial_bom_versions(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, component_id) REFERENCES products(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, component_id, component_revision_id)
    REFERENCES product_revisions(tenant_id, product_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, component_id, child_bom_version_id)
    REFERENCES industrial_bom_versions(tenant_id, product_id, id) ON DELETE RESTRICT
);
CREATE INDEX industrial_bom_component_idx ON industrial_bom_lines(tenant_id, component_id);
CREATE INDEX industrial_bom_child_idx ON industrial_bom_lines(tenant_id, child_bom_version_id);

CREATE FUNCTION guard_industrial_bom_version() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'draft' THEN RAISE EXCEPTION 'industrial_bom_version_immutable'; END IF;
    RETURN NEW;
  END IF;
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'industrial_bom_version_immutable'; END IF;
  IF OLD.status = 'sealed' OR
    (to_jsonb(NEW) - ARRAY['status','sealed_by','sealed_at','lock_version']) IS DISTINCT FROM
    (to_jsonb(OLD) - ARRAY['status','sealed_by','sealed_at','lock_version']) THEN
    RAISE EXCEPTION 'industrial_bom_version_immutable';
  END IF;
  IF NEW.status='sealed' AND NOT EXISTS (
    SELECT 1 FROM industrial_bom_lines WHERE tenant_id=NEW.tenant_id AND bom_version_id=NEW.id
  ) THEN RAISE EXCEPTION 'industrial_bom_empty'; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER industrial_bom_version_guard BEFORE INSERT OR UPDATE OR DELETE ON industrial_bom_versions
FOR EACH ROW EXECUTE FUNCTION guard_industrial_bom_version();

CREATE FUNCTION guard_industrial_bom_line() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  owner industrial_bom_versions%ROWTYPE;
  child industrial_bom_versions%ROWTYPE;
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW.tenant_id, NEW.bom_version_id, NEW.id)
    IS DISTINCT FROM (OLD.tenant_id, OLD.bom_version_id, OLD.id) THEN
    RAISE EXCEPTION 'industrial_bom_line_owner_immutable';
  END IF;
  IF TG_OP = 'DELETE' THEN
    SELECT * INTO STRICT owner FROM industrial_bom_versions
    WHERE tenant_id=OLD.tenant_id AND id=OLD.bom_version_id FOR UPDATE;
  ELSE
    SELECT * INTO STRICT owner FROM industrial_bom_versions
    WHERE tenant_id=NEW.tenant_id AND id=NEW.bom_version_id FOR UPDATE;
  END IF;
  IF owner.status <> 'draft' THEN RAISE EXCEPTION 'industrial_bom_version_immutable'; END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  IF NEW.component_id = owner.product_id THEN RAISE EXCEPTION 'industrial_bom_cycle'; END IF;
  IF NEW.child_bom_version_id IS NOT NULL THEN
    SELECT * INTO STRICT child FROM industrial_bom_versions
    WHERE tenant_id=NEW.tenant_id AND id=NEW.child_bom_version_id AND product_id=NEW.component_id;
    IF child.status <> 'sealed' OR NEW.component_revision_id IS DISTINCT FROM child.product_revision_id THEN
      RAISE EXCEPTION 'industrial_bom_child_invalid';
    END IF;
    IF EXISTS (
      WITH RECURSIVE parts(component_id, child_bom_version_id) AS (
        SELECT line.component_id, line.child_bom_version_id FROM industrial_bom_lines line
          WHERE line.tenant_id=owner.tenant_id AND line.bom_version_id=child.id
        UNION
        SELECT line.component_id, line.child_bom_version_id FROM industrial_bom_lines line
        JOIN parts parent ON parent.child_bom_version_id=line.bom_version_id
        WHERE line.tenant_id=owner.tenant_id
      ) SELECT 1 FROM parts WHERE component_id=owner.product_id
    ) THEN RAISE EXCEPTION 'industrial_bom_cycle'; END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER industrial_bom_line_guard BEFORE INSERT OR UPDATE OR DELETE ON industrial_bom_lines
FOR EACH ROW EXECUTE FUNCTION guard_industrial_bom_line();
