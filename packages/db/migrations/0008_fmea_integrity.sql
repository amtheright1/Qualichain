-- Corrections after 0007: stable canonical characteristic and explicit severity on causes.
ALTER TABLE fmea_causes
  ADD COLUMN characteristic_id uuid REFERENCES characteristics(id) ON DELETE RESTRICT,
  ADD COLUMN severity integer CHECK (severity > 0);
CREATE INDEX fmea_causes_characteristic_idx ON fmea_causes(characteristic_id);
ALTER TABLE fmea_failure_modes ALTER COLUMN occurrence DROP NOT NULL;
ALTER TABLE fmea_failure_modes ALTER COLUMN detection DROP NOT NULL;
ALTER TABLE fmea_failure_modes ADD COLUMN library_item_id uuid;
ALTER TABLE fmea_causes ADD COLUMN library_item_id uuid;

-- Earlier local demo seeds carried unvalidated S/O/D descriptions and AP bands.
-- Remove only the illustrative profile's rows, never tenant-owned custom profiles.
DELETE FROM fmea_ap_rules WHERE profile_id IN
  (SELECT id FROM fmea_rating_profiles WHERE code = 'DEMO-FMEA-10' AND is_demo = true);
DELETE FROM fmea_rating_scales WHERE profile_id IN
  (SELECT id FROM fmea_rating_profiles WHERE code = 'DEMO-FMEA-10' AND is_demo = true);
UPDATE fmea_rating_profiles
SET name = 'Échelle vierge S/O/D 1–10 — DÉMO — non normative'
WHERE code = 'DEMO-FMEA-10' AND is_demo = true;

ALTER TABLE fmea_failure_modes ADD CONSTRAINT fmea_mode_library_item_fk
  FOREIGN KEY (library_item_id) REFERENCES fmea_library_items(id) ON DELETE RESTRICT;
ALTER TABLE fmea_causes ADD CONSTRAINT fmea_cause_library_item_fk
  FOREIGN KEY (library_item_id) REFERENCES fmea_library_items(id) ON DELETE RESTRICT;

-- Ratings are append-only; an approved FMEA cannot gain or change child rows.
CREATE FUNCTION guard_fmea_child() RETURNS trigger AS $$
DECLARE parent_status text;
BEGIN
  SELECT status INTO parent_status FROM fmeas
  WHERE id = COALESCE(NEW.fmea_id, OLD.fmea_id) FOR UPDATE;
  IF parent_status = 'approved' THEN
    RAISE EXCEPTION 'fmea_approved_immutable';
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER fmea_structure_guard BEFORE INSERT OR UPDATE OR DELETE ON fmea_structure_nodes
FOR EACH ROW EXECUTE FUNCTION guard_fmea_child();
CREATE TRIGGER fmea_functions_guard BEFORE INSERT OR UPDATE OR DELETE ON fmea_functions
FOR EACH ROW EXECUTE FUNCTION guard_fmea_child();
CREATE TRIGGER fmea_chains_guard BEFORE INSERT OR UPDATE OR DELETE ON fmea_failure_chains
FOR EACH ROW EXECUTE FUNCTION guard_fmea_child();
CREATE TRIGGER fmea_modes_guard BEFORE INSERT OR UPDATE OR DELETE ON fmea_failure_modes
FOR EACH ROW EXECUTE FUNCTION guard_fmea_child();
CREATE TRIGGER fmea_causes_guard BEFORE INSERT OR UPDATE OR DELETE ON fmea_causes
FOR EACH ROW EXECUTE FUNCTION guard_fmea_child();
CREATE TRIGGER fmea_actions_guard BEFORE INSERT OR UPDATE OR DELETE ON fmea_actions
FOR EACH ROW EXECUTE FUNCTION guard_fmea_child();
CREATE TRIGGER fmea_rating_history_guard BEFORE UPDATE OR DELETE ON fmea_rating_history
FOR EACH ROW EXECUTE FUNCTION prevent_fmea_mutation();
