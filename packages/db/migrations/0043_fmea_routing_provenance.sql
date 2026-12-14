ALTER TABLE fmeas ADD COLUMN routing_version_id uuid;
ALTER TABLE fmeas ADD CONSTRAINT fmea_routing_version_fk
  FOREIGN KEY (tenant_id, routing_version_id)
  REFERENCES industrial_routing_versions(tenant_id, id) ON DELETE RESTRICT;
ALTER TABLE fmea_structure_nodes ADD COLUMN routing_operation_id uuid
  REFERENCES industrial_routing_operations(id) ON DELETE RESTRICT;
ALTER TABLE control_plan_lines ADD COLUMN routing_operation_id uuid
  REFERENCES industrial_routing_operations(id) ON DELETE RESTRICT;

CREATE FUNCTION guard_fmea_routing_version() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.routing_version_id IS DISTINCT FROM OLD.routing_version_id THEN
    RAISE EXCEPTION 'fmea_routing_version_immutable';
  END IF;
  IF NEW.routing_version_id IS NOT NULL AND (NEW.type <> 'pfmea' OR NOT EXISTS (
    SELECT 1 FROM industrial_routing_versions r
    JOIN projects p ON p.id = NEW.project_id AND p.tenant_id = NEW.tenant_id AND p.site_id = r.site_id
    WHERE r.tenant_id = NEW.tenant_id AND r.id = NEW.routing_version_id
      AND r.product_revision_id = NEW.product_revision_id AND r.sealed_at IS NOT NULL
  )) THEN RAISE EXCEPTION 'fmea_routing_version_invalid'; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER fmea_routing_version_guard BEFORE INSERT OR UPDATE OF routing_version_id, product_revision_id, project_id, type ON fmeas
  FOR EACH ROW EXECUTE FUNCTION guard_fmea_routing_version();

CREATE FUNCTION guard_fmea_routing_operation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.routing_operation_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM fmeas f
    JOIN industrial_routing_operations op ON op.tenant_id = f.tenant_id AND op.routing_version_id = f.routing_version_id
    WHERE f.id = NEW.fmea_id AND f.tenant_id = NEW.tenant_id AND op.id = NEW.routing_operation_id
      AND op.source_step_id IS NOT DISTINCT FROM NEW.process_step_id
  ) THEN RAISE EXCEPTION 'fmea_routing_operation_invalid'; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER fmea_routing_operation_guard BEFORE INSERT OR UPDATE ON fmea_structure_nodes
  FOR EACH ROW EXECUTE FUNCTION guard_fmea_routing_operation();
CREATE UNIQUE INDEX fmea_routing_structure_operation_key
  ON fmea_structure_nodes (tenant_id, fmea_id, routing_operation_id)
  WHERE routing_operation_id IS NOT NULL;

CREATE FUNCTION guard_plan_routing_operation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.routing_operation_id IS DISTINCT FROM OLD.routing_operation_id THEN
    RAISE EXCEPTION 'control_plan_line_provenance_immutable';
  END IF;
  IF NEW.routing_operation_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM control_plan_revisions r
    JOIN fmeas f ON f.tenant_id = r.tenant_id AND f.id = r.source_fmea_id
    JOIN industrial_routing_operations op ON op.tenant_id = f.tenant_id AND op.routing_version_id = f.routing_version_id
    WHERE r.tenant_id = NEW.tenant_id AND r.id = NEW.revision_id AND op.id = NEW.routing_operation_id
  ) THEN RAISE EXCEPTION 'control_plan_routing_operation_invalid'; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER control_plan_routing_operation_guard BEFORE INSERT OR UPDATE ON control_plan_lines
  FOR EACH ROW EXECUTE FUNCTION guard_plan_routing_operation();
