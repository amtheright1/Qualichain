CREATE TABLE industrial_locations (
  id uuid PRIMARY KEY, tenant_id uuid NOT NULL, site_id uuid NOT NULL, parent_id uuid,
  kind text NOT NULL CHECK(kind IN ('workshop','line','station')), code text NOT NULL, name text NOT NULL,
  UNIQUE (tenant_id,site_id,id), UNIQUE(tenant_id,site_id,code),
  FOREIGN KEY(tenant_id,site_id) REFERENCES sites(tenant_id,id) ON DELETE RESTRICT,
  FOREIGN KEY(tenant_id,site_id,parent_id) REFERENCES industrial_locations(tenant_id,site_id,id) ON DELETE RESTRICT,
  CHECK(id IS DISTINCT FROM parent_id)
);
CREATE FUNCTION guard_industrial_location() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE parent_kind text;
BEGIN
  IF TG_OP='UPDATE' AND (NEW.tenant_id,NEW.site_id,NEW.parent_id,NEW.kind)
    IS DISTINCT FROM (OLD.tenant_id,OLD.site_id,OLD.parent_id,OLD.kind) THEN
    RAISE EXCEPTION 'industrial_location_context_immutable';
  END IF;
  IF NEW.parent_id IS NOT NULL THEN
    SELECT kind INTO parent_kind FROM industrial_locations WHERE tenant_id=NEW.tenant_id AND site_id=NEW.site_id AND id=NEW.parent_id;
    IF parent_kind IS NULL OR NEW.kind='workshop' OR parent_kind='station' OR industrial_location_rank(parent_kind)>=industrial_location_rank(NEW.kind) THEN
      RAISE EXCEPTION 'industrial_location_parent';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE FUNCTION industrial_location_rank(text) RETURNS integer LANGUAGE sql IMMUTABLE STRICT AS $$
  SELECT CASE $1 WHEN 'workshop' THEN 1 WHEN 'line' THEN 2 WHEN 'station' THEN 3 END
$$;
CREATE TRIGGER industrial_location_guard BEFORE INSERT OR UPDATE ON industrial_locations
FOR EACH ROW EXECUTE FUNCTION guard_industrial_location();

CREATE TABLE industrial_resources (
  id uuid PRIMARY KEY, tenant_id uuid NOT NULL, site_id uuid NOT NULL, location_id uuid,
  kind text NOT NULL CHECK(kind IN ('machine','equipment','tool')),
  code text NOT NULL, name text NOT NULL, details text,
  status text NOT NULL DEFAULT 'active' CHECK(status IN ('active','unavailable','archived')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id,id), UNIQUE(tenant_id,site_id,id), UNIQUE(tenant_id,code),
  FOREIGN KEY(tenant_id,site_id) REFERENCES sites(tenant_id,id) ON DELETE RESTRICT,
  FOREIGN KEY(tenant_id,site_id,location_id) REFERENCES industrial_locations(tenant_id,site_id,id) ON DELETE RESTRICT
);
ALTER TABLE msa_instruments ADD CONSTRAINT msa_instruments_tenant_site_key UNIQUE (tenant_id,site_id,id);

CREATE TABLE industrial_routings (
  id uuid PRIMARY KEY, tenant_id uuid NOT NULL, product_id uuid NOT NULL, code text NOT NULL, name text NOT NULL,
  UNIQUE(tenant_id,id), UNIQUE(tenant_id,product_id,id), UNIQUE(tenant_id,product_id,code),
  FOREIGN KEY(tenant_id,product_id) REFERENCES products(tenant_id,id) ON DELETE RESTRICT
);
CREATE TABLE industrial_routing_versions (
  id uuid PRIMARY KEY, tenant_id uuid NOT NULL, routing_id uuid NOT NULL, product_id uuid NOT NULL,
  product_revision_id uuid, site_id uuid NOT NULL, version integer NOT NULL CHECK(version>0),
  reason text NOT NULL CHECK(btrim(reason)<>''), created_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(), sealed_at timestamptz,
  lock_version integer NOT NULL DEFAULT 0 CHECK(lock_version>=0),
  UNIQUE(tenant_id,id), UNIQUE(tenant_id,site_id,id), UNIQUE(tenant_id,routing_id,version),
  FOREIGN KEY(tenant_id,product_id,routing_id) REFERENCES industrial_routings(tenant_id,product_id,id) ON DELETE RESTRICT,
  FOREIGN KEY(tenant_id,product_id,product_revision_id) REFERENCES product_revisions(tenant_id,product_id,id) ON DELETE RESTRICT,
  FOREIGN KEY(tenant_id,site_id) REFERENCES sites(tenant_id,id) ON DELETE RESTRICT
);
CREATE TABLE industrial_routing_operations (
  id uuid PRIMARY KEY, tenant_id uuid NOT NULL, routing_version_id uuid NOT NULL, site_id uuid NOT NULL,
  workstation_id uuid, sequence integer NOT NULL CHECK(sequence>0), code text NOT NULL, name text NOT NULL,
  cycle_seconds integer CHECK(cycle_seconds>=0), source_step_id uuid REFERENCES process_steps(id) ON DELETE RESTRICT,
  UNIQUE(tenant_id,routing_version_id,id), UNIQUE(tenant_id,site_id,routing_version_id,id),
  UNIQUE(tenant_id,routing_version_id,code), UNIQUE(tenant_id,routing_version_id,sequence),
  FOREIGN KEY(tenant_id,site_id,routing_version_id) REFERENCES industrial_routing_versions(tenant_id,site_id,id) ON DELETE RESTRICT,
  FOREIGN KEY(tenant_id,site_id,workstation_id) REFERENCES industrial_locations(tenant_id,site_id,id) ON DELETE RESTRICT
);
CREATE TABLE industrial_routing_edges (
  id uuid PRIMARY KEY, tenant_id uuid NOT NULL, routing_version_id uuid NOT NULL,
  from_id uuid NOT NULL, to_id uuid NOT NULL, kind text NOT NULL CHECK(kind IN ('sequence','decision','parallel','rework')),
  label text,
  UNIQUE(tenant_id,routing_version_id,from_id,to_id,kind), CHECK(from_id<>to_id),
  FOREIGN KEY(tenant_id,routing_version_id,from_id) REFERENCES industrial_routing_operations(tenant_id,routing_version_id,id) ON DELETE RESTRICT,
  FOREIGN KEY(tenant_id,routing_version_id,to_id) REFERENCES industrial_routing_operations(tenant_id,routing_version_id,id) ON DELETE RESTRICT
);
CREATE TABLE industrial_operation_uses (
  id uuid PRIMARY KEY, tenant_id uuid NOT NULL, routing_version_id uuid NOT NULL, site_id uuid NOT NULL, operation_id uuid NOT NULL,
  resource_id uuid, instrument_id uuid, specification_id uuid REFERENCES characteristics(id) ON DELETE RESTRICT,
  document_version_id uuid REFERENCES industrial_document_versions(id) ON DELETE RESTRICT,
  bom_line_id uuid REFERENCES industrial_bom_lines(id) ON DELETE RESTRICT,
  CHECK(num_nonnulls(resource_id,instrument_id,specification_id,document_version_id,bom_line_id)=1),
  UNIQUE NULLS NOT DISTINCT(tenant_id,operation_id,resource_id,instrument_id,specification_id,document_version_id,bom_line_id),
  FOREIGN KEY(tenant_id,site_id,routing_version_id,operation_id) REFERENCES industrial_routing_operations(tenant_id,site_id,routing_version_id,id) ON DELETE RESTRICT,
  FOREIGN KEY(tenant_id,site_id,resource_id) REFERENCES industrial_resources(tenant_id,site_id,id) ON DELETE RESTRICT,
  FOREIGN KEY(tenant_id,site_id,instrument_id) REFERENCES msa_instruments(tenant_id,site_id,id) ON DELETE RESTRICT
);
CREATE INDEX industrial_operation_uses_spec_idx ON industrial_operation_uses(tenant_id,specification_id);
CREATE INDEX industrial_operation_uses_doc_idx ON industrial_operation_uses(tenant_id,document_version_id);
CREATE INDEX industrial_operation_uses_resource_idx ON industrial_operation_uses(tenant_id,resource_id);

CREATE FUNCTION guard_industrial_routing_version() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='INSERT' THEN
    IF NEW.sealed_at IS NOT NULL THEN RAISE EXCEPTION 'industrial_routing_immutable'; END IF;
    RETURN NEW;
  END IF;
  IF TG_OP='DELETE' OR OLD.sealed_at IS NOT NULL OR
    (to_jsonb(NEW)-ARRAY['sealed_at','lock_version']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['sealed_at','lock_version']) THEN
    RAISE EXCEPTION 'industrial_routing_immutable';
  END IF;
  IF NEW.sealed_at IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM industrial_routing_operations WHERE tenant_id=NEW.tenant_id AND routing_version_id=NEW.id
  ) THEN RAISE EXCEPTION 'industrial_routing_empty'; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER industrial_routing_version_guard BEFORE INSERT OR UPDATE OR DELETE ON industrial_routing_versions
FOR EACH ROW EXECUTE FUNCTION guard_industrial_routing_version();

CREATE FUNCTION guard_industrial_routing_child() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE route industrial_routing_versions%ROWTYPE;
BEGIN
  IF TG_OP='UPDATE' AND (NEW.tenant_id,NEW.routing_version_id,NEW.id)
    IS DISTINCT FROM (OLD.tenant_id,OLD.routing_version_id,OLD.id) THEN
    RAISE EXCEPTION 'industrial_routing_immutable';
  END IF;
  IF TG_OP='DELETE' THEN
    SELECT * INTO STRICT route FROM industrial_routing_versions WHERE tenant_id=OLD.tenant_id AND id=OLD.routing_version_id FOR UPDATE;
  ELSE
    SELECT * INTO STRICT route FROM industrial_routing_versions WHERE tenant_id=NEW.tenant_id AND id=NEW.routing_version_id FOR UPDATE;
  END IF;
  IF route.sealed_at IS NOT NULL THEN RAISE EXCEPTION 'industrial_routing_immutable'; END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  IF TG_TABLE_NAME='industrial_routing_operations' THEN
    IF NEW.workstation_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM industrial_locations WHERE tenant_id=route.tenant_id AND site_id=route.site_id AND id=NEW.workstation_id AND kind='station'
    ) THEN RAISE EXCEPTION 'industrial_routing_context'; END IF;
    IF NEW.source_step_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM process_steps step JOIN processes process ON process.id=step.process_id AND process.tenant_id=step.tenant_id
      JOIN product_revisions revision ON revision.id=process.product_revision_id AND revision.tenant_id=process.tenant_id
      WHERE step.id=NEW.source_step_id AND step.tenant_id=route.tenant_id AND revision.product_id=route.product_id
        AND (route.product_revision_id IS NULL OR revision.id=route.product_revision_id)
        AND (process.site_id IS NULL OR process.site_id=route.site_id)
    ) THEN RAISE EXCEPTION 'industrial_routing_context'; END IF;
  ELSIF TG_TABLE_NAME='industrial_operation_uses' THEN
    IF NEW.specification_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM characteristics WHERE tenant_id=route.tenant_id AND product_id=route.product_id AND id=NEW.specification_id
        AND (route.product_revision_id IS NULL OR product_revision_id=route.product_revision_id)
    ) THEN RAISE EXCEPTION 'industrial_routing_context'; END IF;
    IF NEW.document_version_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM industrial_document_versions WHERE tenant_id=route.tenant_id AND id=NEW.document_version_id AND status='approved'
    ) THEN RAISE EXCEPTION 'industrial_routing_context'; END IF;
    IF NEW.bom_line_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM industrial_bom_lines line JOIN industrial_bom_versions bom ON bom.id=line.bom_version_id AND bom.tenant_id=line.tenant_id
      WHERE line.id=NEW.bom_line_id AND line.tenant_id=route.tenant_id AND bom.status='sealed'
        AND bom.product_id=route.product_id AND (route.product_revision_id IS NULL OR bom.product_revision_id=route.product_revision_id)
    ) THEN RAISE EXCEPTION 'industrial_routing_context'; END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER industrial_operation_guard BEFORE INSERT OR UPDATE OR DELETE ON industrial_routing_operations
FOR EACH ROW EXECUTE FUNCTION guard_industrial_routing_child();
CREATE TRIGGER industrial_routing_edges_guard BEFORE INSERT OR UPDATE OR DELETE ON industrial_routing_edges
FOR EACH ROW EXECUTE FUNCTION guard_industrial_routing_child();
CREATE TRIGGER industrial_operation_uses_guard BEFORE INSERT OR UPDATE OR DELETE ON industrial_operation_uses
FOR EACH ROW EXECUTE FUNCTION guard_industrial_routing_child();
