CREATE TABLE industrial_units (
  id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  code text NOT NULL, symbol text NOT NULL, dimension text NOT NULL,
  scale_to_base numeric(18,9) NOT NULL CHECK(scale_to_base>0 AND scale_to_base<>'NaN'),
  UNIQUE(tenant_id,id), UNIQUE(tenant_id,code)
);
CREATE TRIGGER industrial_unit_immutable BEFORE UPDATE OR DELETE ON industrial_units
FOR EACH ROW EXECUTE FUNCTION protect_industrial_reference_identity();

ALTER TABLE industrial_customer_requirements ADD CONSTRAINT industrial_requirements_tenant_key UNIQUE(tenant_id,id);
ALTER TABLE characteristics
  ADD COLUMN specification_mode text CHECK(specification_mode IN ('symmetric','asymmetric','minimum','maximum','interval','exact','qualitative','documentary')),
  ADD COLUMN lower_deviation double precision,
  ADD COLUMN upper_deviation double precision,
  ADD COLUMN unit_id uuid,
  ADD COLUMN document_version_id uuid,
  ADD COLUMN customer_requirement_id uuid,
  ADD CONSTRAINT industrial_spec_unit_fk FOREIGN KEY(tenant_id,unit_id) REFERENCES industrial_units(tenant_id,id) ON DELETE RESTRICT,
  ADD CONSTRAINT industrial_spec_document_fk FOREIGN KEY(tenant_id,document_version_id) REFERENCES industrial_document_versions(tenant_id,id) ON DELETE RESTRICT,
  ADD CONSTRAINT industrial_spec_requirement_fk FOREIGN KEY(tenant_id,customer_requirement_id) REFERENCES industrial_customer_requirements(tenant_id,id) ON DELETE RESTRICT,
  ADD CONSTRAINT industrial_spec_modes_check CHECK(
    specification_mode IS NULL OR CASE specification_mode
      WHEN 'symmetric' THEN nominal_value IS NOT NULL AND lower_limit IS NOT NULL AND upper_limit IS NOT NULL
        AND lower_deviation IS NOT NULL AND upper_deviation IS NOT NULL AND lower_deviation=upper_deviation AND lower_deviation>0
      WHEN 'asymmetric' THEN nominal_value IS NOT NULL AND lower_limit IS NOT NULL AND upper_limit IS NOT NULL
        AND lower_deviation IS NOT NULL AND upper_deviation IS NOT NULL AND lower_deviation>=0 AND upper_deviation>=0 AND lower_deviation+upper_deviation>0
      WHEN 'minimum' THEN lower_limit IS NOT NULL AND upper_limit IS NULL
      WHEN 'maximum' THEN upper_limit IS NOT NULL AND lower_limit IS NULL
      WHEN 'interval' THEN lower_limit IS NOT NULL AND upper_limit IS NOT NULL AND lower_limit<upper_limit
      WHEN 'exact' THEN nominal_value IS NOT NULL AND lower_limit IS NOT NULL AND upper_limit IS NOT NULL
        AND lower_limit=nominal_value AND upper_limit=nominal_value
      WHEN 'qualitative' THEN nullif(btrim(acceptance_criterion),'') IS NOT NULL AND num_nonnulls(nominal_value,lower_limit,upper_limit)=0
      WHEN 'documentary' THEN document_version_id IS NOT NULL AND num_nonnulls(nominal_value,lower_limit,upper_limit)=0
      ELSE false END
  );
CREATE INDEX industrial_spec_document_idx ON characteristics(tenant_id,document_version_id);
CREATE INDEX industrial_spec_requirement_idx ON characteristics(tenant_id,customer_requirement_id);
CREATE FUNCTION guard_industrial_spec_document() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.document_version_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM industrial_document_versions WHERE tenant_id=NEW.tenant_id AND id=NEW.document_version_id AND status='approved'
  ) THEN RAISE EXCEPTION 'industrial_specification_document_invalid'; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER industrial_spec_document_guard BEFORE INSERT ON characteristics
FOR EACH ROW EXECUTE FUNCTION guard_industrial_spec_document();

CREATE TABLE industrial_characteristic_influences (
  id uuid PRIMARY KEY, tenant_id uuid NOT NULL,
  process_identity_id uuid NOT NULL REFERENCES characteristic_identities(id) ON DELETE RESTRICT,
  product_identity_id uuid NOT NULL REFERENCES characteristic_identities(id) ON DELETE RESTRICT,
  reason text NOT NULL CHECK(btrim(reason)<>''), created_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(tenant_id,process_identity_id,product_identity_id)
);
CREATE FUNCTION guard_industrial_characteristic_influence() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'industrial_influence_immutable'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM characteristic_identities source JOIN characteristic_identities target
      ON target.tenant_id=source.tenant_id AND target.product_id=source.product_id
    WHERE source.tenant_id=NEW.tenant_id AND source.id=NEW.process_identity_id AND source.kind='process'
      AND target.id=NEW.product_identity_id AND target.kind='product'
  ) THEN RAISE EXCEPTION 'industrial_influence_scope'; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER industrial_characteristic_influence_guard BEFORE INSERT OR UPDATE OR DELETE ON industrial_characteristic_influences
FOR EACH ROW EXECUTE FUNCTION guard_industrial_characteristic_influence();
