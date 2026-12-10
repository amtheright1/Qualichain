-- A profile used for recorded ratings must remain version-stable.
CREATE FUNCTION prevent_fmea_configuration_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'fmea_configuration_immutable';
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER fmea_profile_immutable BEFORE UPDATE OR DELETE ON fmea_rating_profiles
FOR EACH ROW EXECUTE FUNCTION prevent_fmea_configuration_mutation();
CREATE TRIGGER fmea_scale_immutable BEFORE UPDATE OR DELETE ON fmea_rating_scales
FOR EACH ROW EXECUTE FUNCTION prevent_fmea_configuration_mutation();
CREATE TRIGGER fmea_ap_immutable BEFORE UPDATE OR DELETE ON fmea_ap_rules
FOR EACH ROW EXECUTE FUNCTION prevent_fmea_configuration_mutation();
CREATE TRIGGER fmea_library_item_immutable BEFORE UPDATE OR DELETE ON fmea_library_items
FOR EACH ROW EXECUTE FUNCTION prevent_fmea_configuration_mutation();

-- Both old and new parent must be writable during reassignment.
CREATE OR REPLACE FUNCTION guard_fmea_child() RETURNS trigger AS $$
DECLARE old_status text;
DECLARE new_status text;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    SELECT status INTO old_status FROM fmeas WHERE id = OLD.fmea_id FOR UPDATE;
    IF old_status = 'approved' THEN RAISE EXCEPTION 'fmea_approved_immutable'; END IF;
  END IF;
  IF TG_OP <> 'DELETE' THEN
    SELECT status INTO new_status FROM fmeas WHERE id = NEW.fmea_id FOR UPDATE;
    IF new_status = 'approved' THEN RAISE EXCEPTION 'fmea_approved_immutable'; END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE FUNCTION guard_fmea_evidence() RETURNS trigger AS $$
DECLARE parent_status text;
BEGIN
  SELECT f.status INTO parent_status FROM fmeas f
  JOIN fmea_actions a ON a.fmea_id = f.id
  WHERE a.id = COALESCE(NEW.action_id, OLD.action_id) FOR UPDATE OF f;
  IF parent_status = 'approved' THEN RAISE EXCEPTION 'fmea_approved_immutable'; END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER fmea_evidence_guard BEFORE INSERT OR UPDATE OR DELETE ON fmea_action_evidence
FOR EACH ROW EXECUTE FUNCTION guard_fmea_evidence();
CREATE TRIGGER fmea_rating_history_insert_guard BEFORE INSERT ON fmea_rating_history
FOR EACH ROW EXECUTE FUNCTION guard_fmea_child();
