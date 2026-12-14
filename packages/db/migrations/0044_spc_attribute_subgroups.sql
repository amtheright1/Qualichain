ALTER TABLE spc_rule_sets DROP CONSTRAINT spc_rule_sets_chart_kind_check;
ALTER TABLE spc_rule_sets ADD CONSTRAINT spc_rule_sets_chart_kind_check
  CHECK (chart_kind IN ('xbar_r', 'xbar_s', 'individuals', 'p', 'np', 'c', 'u'));
ALTER TABLE spc_evaluations DROP CONSTRAINT spc_evaluations_chart_kind_check;
ALTER TABLE spc_evaluations ADD CONSTRAINT spc_evaluations_chart_kind_check
  CHECK (chart_kind IN ('xbar_r', 'xbar_s', 'individuals', 'p', 'np', 'c', 'u'));
ALTER TABLE characteristics ADD CONSTRAINT spc_characteristics_tenant_id_key UNIQUE (tenant_id, id);

CREATE TABLE spc_attribute_subgroups (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  site_id uuid NOT NULL,
  project_id uuid NOT NULL,
  characteristic_id uuid NOT NULL,
  instrument_id uuid NOT NULL,
  count_kind text NOT NULL CHECK (count_kind IN ('nonconforming', 'nonconformities')),
  count integer NOT NULL CHECK (count >= 0),
  sample_size integer NOT NULL CHECK (sample_size > 0),
  lot text NOT NULL CHECK (length(btrim(lot)) BETWEEN 1 AND 120),
  client_mutation_id text NOT NULL CHECK (length(btrim(client_mutation_id)) BETWEEN 1 AND 120),
  measured_at timestamptz NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  recorded_by_user_id uuid NOT NULL REFERENCES users(id),
  CHECK (count_kind <> 'nonconforming' OR count <= sample_size),
  UNIQUE (tenant_id, client_mutation_id),
  FOREIGN KEY (tenant_id, site_id) REFERENCES sites(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, site_id, project_id) REFERENCES projects(tenant_id, site_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, characteristic_id) REFERENCES characteristics(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, site_id, instrument_id) REFERENCES msa_instruments(tenant_id, site_id, id) ON DELETE RESTRICT
);
CREATE INDEX spc_attribute_series_idx ON spc_attribute_subgroups
  (tenant_id, characteristic_id, instrument_id, count_kind, measured_at, id);
CREATE TRIGGER spc_attribute_subgroups_immutable BEFORE UPDATE OR DELETE ON spc_attribute_subgroups
  FOR EACH ROW EXECUTE FUNCTION spc_append_only();
