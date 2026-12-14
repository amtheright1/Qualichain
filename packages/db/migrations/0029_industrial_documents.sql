CREATE TABLE industrial_documents (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  code text NOT NULL,
  title text NOT NULL,
  category text NOT NULL CHECK (category IN ('drawing','instruction','certificate','requirement','other')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id,id), UNIQUE (tenant_id,code)
);
CREATE TABLE industrial_document_versions (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL,
  document_id uuid NOT NULL,
  version integer NOT NULL CHECK (version>0),
  original_name text NOT NULL, extension text NOT NULL, storage_key text NOT NULL UNIQUE,
  sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  size_bytes integer NOT NULL CHECK (size_bytes BETWEEN 1 AND 10485760),
  reason text NOT NULL CHECK (btrim(reason)<>''),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','in_review','approved','withdrawn')),
  created_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  submitted_by uuid REFERENCES users(id) ON DELETE RESTRICT,
  approved_by uuid REFERENCES users(id) ON DELETE RESTRICT,
  decided_at timestamptz,
  UNIQUE (tenant_id,id), UNIQUE (tenant_id,document_id,version),
  FOREIGN KEY (tenant_id,document_id) REFERENCES industrial_documents(tenant_id,id) ON DELETE RESTRICT
);
CREATE TABLE industrial_document_links (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL,
  version_id uuid NOT NULL,
  product_id uuid REFERENCES products(id) ON DELETE RESTRICT,
  revision_id uuid REFERENCES product_revisions(id) ON DELETE RESTRICT,
  project_id uuid REFERENCES projects(id) ON DELETE RESTRICT,
  step_id uuid REFERENCES process_steps(id) ON DELETE RESTRICT,
  specification_id uuid REFERENCES characteristics(id) ON DELETE RESTRICT,
  created_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (num_nonnulls(product_id,revision_id,project_id,step_id,specification_id)=1),
  UNIQUE NULLS NOT DISTINCT (tenant_id,version_id,product_id,revision_id,project_id,step_id,specification_id),
  FOREIGN KEY (tenant_id,version_id) REFERENCES industrial_document_versions(tenant_id,id) ON DELETE RESTRICT
);
CREATE INDEX industrial_document_links_project_idx ON industrial_document_links(tenant_id,project_id);
CREATE INDEX industrial_document_links_product_idx ON industrial_document_links(tenant_id,product_id);
CREATE INDEX industrial_document_links_spec_idx ON industrial_document_links(tenant_id,specification_id);

CREATE TABLE industrial_document_markers (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL,
  version_id uuid NOT NULL,
  specification_id uuid NOT NULL REFERENCES characteristics(id) ON DELETE RESTRICT,
  number integer NOT NULL CHECK (number BETWEEN 1 AND 999),
  page integer NOT NULL CHECK (page>0),
  x double precision NOT NULL CHECK (x BETWEEN 0 AND 1),
  y double precision NOT NULL CHECK (y BETWEEN 0 AND 1),
  UNIQUE (tenant_id,version_id,number),
  FOREIGN KEY (tenant_id,version_id) REFERENCES industrial_document_versions(tenant_id,id) ON DELETE RESTRICT
);
CREATE INDEX industrial_document_markers_spec_idx ON industrial_document_markers(tenant_id,specification_id);

CREATE FUNCTION guard_industrial_document_version() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='INSERT' THEN
    IF NEW.status<>'draft' OR num_nonnulls(NEW.submitted_by,NEW.approved_by,NEW.decided_at)<>0 THEN
      RAISE EXCEPTION 'industrial_document_transition_invalid';
    END IF;
    RETURN NEW;
  END IF;
  IF TG_OP='DELETE' OR OLD.status IN ('approved','withdrawn') OR
    (to_jsonb(NEW)-ARRAY['status','submitted_by','approved_by','decided_at'])
      IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','submitted_by','approved_by','decided_at']) THEN
    RAISE EXCEPTION 'industrial_document_immutable';
  END IF;
  IF NOT (
    (OLD.status='draft' AND NEW.status='in_review' AND NEW.submitted_by IS NOT NULL
      AND NEW.approved_by IS NULL AND NEW.decided_at IS NULL) OR
    (OLD.status='in_review' AND NEW.status='approved' AND NEW.approved_by IS NOT NULL
      AND NEW.approved_by<>OLD.submitted_by AND NEW.approved_by<>OLD.created_by
      AND NEW.submitted_by=OLD.submitted_by AND NEW.decided_at IS NOT NULL) OR
    (OLD.status IN ('draft','in_review') AND NEW.status='withdrawn' AND NEW.approved_by IS NULL
      AND NEW.submitted_by IS NOT DISTINCT FROM OLD.submitted_by AND NEW.decided_at IS NOT NULL)
  ) THEN RAISE EXCEPTION 'industrial_document_transition_invalid'; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER industrial_document_version_guard BEFORE INSERT OR UPDATE OR DELETE ON industrial_document_versions
FOR EACH ROW EXECUTE FUNCTION guard_industrial_document_version();

CREATE FUNCTION check_industrial_document_link() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'industrial_document_link_immutable'; END IF;
  IF (NEW.product_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM products WHERE tenant_id=NEW.tenant_id AND id=NEW.product_id))
    OR (NEW.revision_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM product_revisions WHERE tenant_id=NEW.tenant_id AND id=NEW.revision_id))
    OR (NEW.project_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM projects WHERE tenant_id=NEW.tenant_id AND id=NEW.project_id))
    OR (NEW.step_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM process_steps WHERE tenant_id=NEW.tenant_id AND id=NEW.step_id))
    OR (NEW.specification_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM characteristics WHERE tenant_id=NEW.tenant_id AND id=NEW.specification_id))
  THEN RAISE EXCEPTION 'industrial_document_link_scope'; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER industrial_document_link_guard BEFORE INSERT OR UPDATE OR DELETE ON industrial_document_links
FOR EACH ROW EXECUTE FUNCTION check_industrial_document_link();

CREATE FUNCTION check_industrial_document_marker() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE target industrial_document_versions%ROWTYPE;
BEGIN
  IF TG_OP='UPDATE' AND (NEW.tenant_id,NEW.version_id,NEW.id) IS DISTINCT FROM (OLD.tenant_id,OLD.version_id,OLD.id)
    THEN RAISE EXCEPTION 'industrial_document_marker_scope'; END IF;
  IF TG_OP='DELETE' THEN
    SELECT * INTO STRICT target FROM industrial_document_versions WHERE tenant_id=OLD.tenant_id AND id=OLD.version_id FOR UPDATE;
  ELSE
    SELECT * INTO STRICT target FROM industrial_document_versions WHERE tenant_id=NEW.tenant_id AND id=NEW.version_id FOR UPDATE;
  END IF;
  IF target.status<>'draft' OR target.extension<>'pdf' THEN RAISE EXCEPTION 'industrial_document_immutable'; END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  IF NOT EXISTS (SELECT 1 FROM characteristics WHERE tenant_id=NEW.tenant_id AND id=NEW.specification_id)
    THEN RAISE EXCEPTION 'industrial_document_marker_scope'; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER industrial_document_marker_guard BEFORE INSERT OR UPDATE OR DELETE ON industrial_document_markers
FOR EACH ROW EXECUTE FUNCTION check_industrial_document_marker();
