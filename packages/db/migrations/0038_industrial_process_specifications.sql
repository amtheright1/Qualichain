CREATE TABLE industrial_process_specification_versions (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL,
  identity_id uuid NOT NULL,
  source_specification_id uuid NOT NULL,
  version integer NOT NULL CHECK (version > 0),
  name text NOT NULL CHECK (btrim(name) <> ''),
  definition jsonb NOT NULL CHECK (jsonb_typeof(definition) = 'object'),
  reason text NOT NULL CHECK (btrim(reason) <> ''),
  unit_id uuid,
  document_version_id uuid,
  customer_requirement_id uuid,
  created_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, identity_id, version),
  FOREIGN KEY (tenant_id, identity_id, source_specification_id) REFERENCES characteristics(tenant_id, identity_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, unit_id) REFERENCES industrial_units(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, document_version_id) REFERENCES industrial_document_versions(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, customer_requirement_id) REFERENCES industrial_customer_requirements(tenant_id, id) ON DELETE RESTRICT
);

CREATE FUNCTION require_industrial_process_identity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM characteristic_identities WHERE tenant_id = NEW.tenant_id AND id = NEW.identity_id AND kind = 'process') THEN
    RAISE EXCEPTION 'industrial_process_identity_required';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER industrial_process_specification_kind BEFORE INSERT ON industrial_process_specification_versions
  FOR EACH ROW EXECUTE FUNCTION require_industrial_process_identity();
CREATE TRIGGER industrial_process_specification_immutable BEFORE UPDATE OR DELETE ON industrial_process_specification_versions
  FOR EACH ROW EXECUTE FUNCTION protect_industrial_reference_identity();
