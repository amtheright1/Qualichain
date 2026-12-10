-- Incrément 9. No normative reference data, thresholds, or approved fixtures are bundled.
CREATE TABLE msa_instruments (
  id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES tenants(id),
  site_id uuid NOT NULL REFERENCES sites(id), code text NOT NULL, name text NOT NULL,
  resolution double precision NOT NULL CHECK (resolution > 0),
  unit text NOT NULL, status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active','withdrawn')),
  created_by_user_id uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, code)
);
CREATE INDEX msa_instruments_site_idx ON msa_instruments(tenant_id, site_id);
CREATE TABLE msa_calibrations (
  id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES tenants(id),
  instrument_id uuid NOT NULL REFERENCES msa_instruments(id),
  performed_at date NOT NULL, due_at date NOT NULL CHECK (due_at > performed_at),
  passed boolean NOT NULL, certificate text NOT NULL,
  recorded_by_user_id uuid NOT NULL REFERENCES users(id),
  recorded_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX msa_calibrations_instrument_idx ON msa_calibrations(tenant_id, instrument_id, performed_at);
CREATE TABLE msa_rule_sets (
  id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES tenants(id),
  code text NOT NULL, version integer NOT NULL CHECK (version > 0),
  provenance text NOT NULL, validated boolean NOT NULL DEFAULT false,
  ndc_factor double precision NOT NULL CHECK (ndc_factor > 0),
  max_percent_rr double precision CHECK (max_percent_rr >= 0 AND max_percent_rr <= 100),
  min_kappa double precision CHECK (min_kappa >= -1 AND min_kappa <= 1),
  allow_derogation boolean NOT NULL DEFAULT false,
  created_by_user_id uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, code, version),
  CHECK (NOT validated OR (max_percent_rr IS NOT NULL AND min_kappa IS NOT NULL))
);
CREATE TABLE msa_studies (
  id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES tenants(id),
  instrument_id uuid NOT NULL REFERENCES msa_instruments(id),
  characteristic_id uuid REFERENCES characteristics(id),
  rule_set_id uuid NOT NULL REFERENCES msa_rule_sets(id),
  kind text NOT NULL CHECK (kind IN ('anova','average_range','attribute')),
  inputs jsonb NOT NULL, result jsonb NOT NULL,
  acceptable boolean,
  created_by_user_id uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX msa_studies_instrument_idx ON msa_studies(tenant_id, instrument_id, created_at);
CREATE TABLE msa_derogations (
  id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES tenants(id),
  instrument_id uuid NOT NULL REFERENCES msa_instruments(id),
  rule_set_id uuid NOT NULL REFERENCES msa_rule_sets(id),
  reason text NOT NULL CHECK (length(trim(reason)) > 0),
  expires_at timestamptz NOT NULL,
  granted_by_user_id uuid NOT NULL REFERENCES users(id),
  granted_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX msa_derogations_instrument_idx ON msa_derogations(tenant_id, instrument_id, expires_at);
-- Facts and configuration are append-only. Status can be withdrawn, never silently reactivated.
CREATE OR REPLACE FUNCTION msa_append_only() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'msa_append_only';
END; $$ LANGUAGE plpgsql;
CREATE TRIGGER msa_calibrations_immutable BEFORE UPDATE OR DELETE ON msa_calibrations
  FOR EACH ROW EXECUTE FUNCTION msa_append_only();
CREATE TRIGGER msa_rule_sets_immutable BEFORE UPDATE OR DELETE ON msa_rule_sets
  FOR EACH ROW EXECUTE FUNCTION msa_append_only();
CREATE TRIGGER msa_studies_immutable BEFORE UPDATE OR DELETE ON msa_studies
  FOR EACH ROW EXECUTE FUNCTION msa_append_only();
CREATE TRIGGER msa_derogations_immutable BEFORE UPDATE OR DELETE ON msa_derogations
  FOR EACH ROW EXECUTE FUNCTION msa_append_only();
