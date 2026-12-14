ALTER TABLE industrial_customer_requirements ADD CONSTRAINT industrial_customer_requirement_customer_key
  UNIQUE (tenant_id, customer_id, id);

CREATE TABLE industrial_customer_classifications (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL,
  customer_id uuid NOT NULL,
  party_kind text NOT NULL DEFAULT 'customer' CHECK (party_kind = 'customer'),
  class_id uuid NOT NULL,
  requirement_id uuid,
  code text NOT NULL,
  label text NOT NULL,
  symbol text,
  version integer NOT NULL CHECK (version > 0),
  created_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, customer_id, code, version),
  FOREIGN KEY (tenant_id, customer_id, party_kind) REFERENCES industrial_parties(tenant_id, id, kind) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, class_id) REFERENCES characteristic_classes(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, customer_id, requirement_id)
    REFERENCES industrial_customer_requirements(tenant_id, customer_id, id) ON DELETE RESTRICT
);
CREATE TRIGGER industrial_customer_classifications_append_only BEFORE UPDATE OR DELETE ON industrial_customer_classifications
  FOR EACH ROW EXECUTE FUNCTION protect_industrial_reference_identity();
