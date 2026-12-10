-- Incrément 12 : annotations de carte SPC-06. Aucune valeur brute n'est modifiée.
-- Une annotation référence une mesure et/ou une date ; elle est append-only et auditée.
CREATE TABLE spc_chart_annotations (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  characteristic_id uuid NOT NULL REFERENCES characteristics(id),
  instrument_id uuid REFERENCES msa_instruments(id),
  measurement_id uuid REFERENCES spc_measurements(id),
  kind text NOT NULL CHECK (kind IN ('lot','tool','adjustment','other')),
  label text NOT NULL CHECK (length(trim(label)) > 0),
  notes text,
  annotated_at timestamptz NOT NULL,
  actor_user_id uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX spc_chart_annotations_series_idx
  ON spc_chart_annotations(tenant_id, characteristic_id, annotated_at);
CREATE INDEX spc_chart_annotations_measurement_idx
  ON spc_chart_annotations(tenant_id, measurement_id);

-- Annotations are append-only: the raw measurement and the annotation history never change.
CREATE TRIGGER spc_chart_annotations_immutable BEFORE UPDATE OR DELETE ON spc_chart_annotations
  FOR EACH ROW EXECUTE FUNCTION spc_append_only();
