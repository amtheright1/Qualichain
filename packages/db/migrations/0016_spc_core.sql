-- Incrément 11: SPC core (SPC-01 à SPC-05). No normative constants or reference data bundled.
-- Raw measurements are append-only; chart rule sets are immutable and tenant-versioned.
CREATE TABLE spc_rule_sets (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  code text NOT NULL,
  version integer NOT NULL CHECK (version > 0),
  chart_kind text NOT NULL CHECK (chart_kind IN ('xbar_r','individuals')),
  provenance text NOT NULL,
  validated boolean NOT NULL DEFAULT false,
  constants jsonb NOT NULL,
  rules jsonb NOT NULL CHECK (jsonb_typeof(rules) = 'array'),
  created_by_user_id uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, code, version)
);
CREATE INDEX spc_rule_sets_tenant_chart_idx ON spc_rule_sets(tenant_id, chart_kind);

CREATE TABLE spc_measurements (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  site_id uuid NOT NULL REFERENCES sites(id),
  project_id uuid REFERENCES projects(id),
  characteristic_id uuid NOT NULL REFERENCES characteristics(id),
  instrument_id uuid NOT NULL REFERENCES msa_instruments(id),
  control_plan_revision_id uuid REFERENCES control_plan_revisions(id),
  control_plan_line_id uuid REFERENCES control_plan_lines(id),
  lot text NOT NULL CHECK (length(trim(lot)) > 0),
  value double precision NOT NULL CHECK (value <> 'Infinity'::double precision AND value <> '-Infinity'::double precision),
  unit text NOT NULL,
  precision double precision NOT NULL CHECK (precision > 0),
  source text NOT NULL CHECK (source IN ('manual','offline_sync','mobile','api')),
  device_id text,
  client_mutation_id text NOT NULL CHECK (length(trim(client_mutation_id)) > 0),
  measured_at timestamptz NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  recorded_by_user_id uuid NOT NULL REFERENCES users(id),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  UNIQUE (tenant_id, client_mutation_id)
);
CREATE INDEX spc_measurements_series_idx
  ON spc_measurements(tenant_id, characteristic_id, instrument_id, measured_at);
CREATE INDEX spc_measurements_instrument_idx ON spc_measurements(tenant_id, instrument_id);

CREATE TABLE spc_evaluations (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  characteristic_id uuid NOT NULL REFERENCES characteristics(id),
  instrument_id uuid NOT NULL REFERENCES msa_instruments(id),
  rule_set_id uuid NOT NULL REFERENCES spc_rule_sets(id),
  chart_kind text NOT NULL CHECK (chart_kind IN ('xbar_r','individuals')),
  inputs jsonb NOT NULL,
  result jsonb NOT NULL,
  rule_validated boolean NOT NULL,
  created_by_user_id uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX spc_evaluations_series_idx
  ON spc_evaluations(tenant_id, characteristic_id, instrument_id, created_at);

CREATE TABLE spc_alerts (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  evaluation_id uuid NOT NULL REFERENCES spc_evaluations(id),
  characteristic_id uuid NOT NULL REFERENCES characteristics(id),
  instrument_id uuid NOT NULL REFERENCES msa_instruments(id),
  rule_set_id uuid NOT NULL REFERENCES spc_rule_sets(id),
  rule_id text NOT NULL,
  rule_kind text NOT NULL,
  signal_key text NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
  opened_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz,
  closed_by_user_id uuid REFERENCES users(id),
  UNIQUE (tenant_id, characteristic_id, instrument_id, rule_set_id, signal_key)
);
CREATE INDEX spc_alerts_open_idx ON spc_alerts(tenant_id, status, opened_at);

CREATE TABLE spc_reaction_steps (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  alert_id uuid NOT NULL REFERENCES spc_alerts(id),
  kind text NOT NULL CHECK (kind IN ('containment','investigation','corrective','verification','closure')),
  notes text NOT NULL CHECK (length(trim(notes)) > 0),
  actor_user_id uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX spc_reaction_steps_alert_idx ON spc_reaction_steps(tenant_id, alert_id, created_at);

CREATE TABLE spc_notification_outbox (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  alert_id uuid NOT NULL REFERENCES spc_alerts(id),
  channel text NOT NULL DEFAULT 'in_app' CHECK (channel IN ('in_app')),
  payload jsonb NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','delivered','failed')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX spc_notification_outbox_status_idx
  ON spc_notification_outbox(tenant_id, status, created_at);

CREATE TABLE spc_capability_studies (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  characteristic_id uuid NOT NULL REFERENCES characteristics(id),
  instrument_id uuid NOT NULL REFERENCES msa_instruments(id),
  rule_set_id uuid REFERENCES spc_rule_sets(id),
  inputs jsonb NOT NULL,
  result jsonb NOT NULL,
  created_by_user_id uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX spc_capability_studies_series_idx
  ON spc_capability_studies(tenant_id, characteristic_id, instrument_id, created_at);

-- Raw facts and rule configurations are append-only. Alerts may be closed but never deleted.
CREATE OR REPLACE FUNCTION spc_append_only() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'spc_append_only';
END; $$ LANGUAGE plpgsql;
CREATE TRIGGER spc_rule_sets_immutable BEFORE UPDATE OR DELETE ON spc_rule_sets
  FOR EACH ROW EXECUTE FUNCTION spc_append_only();
CREATE TRIGGER spc_measurements_immutable BEFORE UPDATE OR DELETE ON spc_measurements
  FOR EACH ROW EXECUTE FUNCTION spc_append_only();
CREATE TRIGGER spc_evaluations_immutable BEFORE UPDATE OR DELETE ON spc_evaluations
  FOR EACH ROW EXECUTE FUNCTION spc_append_only();
CREATE TRIGGER spc_reaction_steps_immutable BEFORE UPDATE OR DELETE ON spc_reaction_steps
  FOR EACH ROW EXECUTE FUNCTION spc_append_only();
CREATE TRIGGER spc_capability_studies_immutable BEFORE UPDATE OR DELETE ON spc_capability_studies
  FOR EACH ROW EXECUTE FUNCTION spc_append_only();
CREATE TRIGGER spc_alerts_no_delete BEFORE DELETE ON spc_alerts
  FOR EACH ROW EXECUTE FUNCTION spc_append_only();
CREATE TRIGGER spc_notification_outbox_no_delete BEFORE DELETE ON spc_notification_outbox
  FOR EACH ROW EXECUTE FUNCTION spc_append_only();
