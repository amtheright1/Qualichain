ALTER TABLE project_deliverables ADD CONSTRAINT project_deliverable_dependency_owner_key
  UNIQUE (tenant_id, project_id, id);
CREATE TABLE apqp_deliverable_dependencies (
  tenant_id uuid NOT NULL,
  project_id uuid NOT NULL,
  predecessor_id uuid NOT NULL,
  successor_id uuid NOT NULL,
  PRIMARY KEY (tenant_id, project_id, predecessor_id, successor_id),
  CHECK (predecessor_id <> successor_id),
  FOREIGN KEY (tenant_id, project_id, predecessor_id)
    REFERENCES project_deliverables(tenant_id, project_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, project_id, successor_id)
    REFERENCES project_deliverables(tenant_id, project_id, id) ON DELETE RESTRICT
);

CREATE FUNCTION guard_apqp_deliverable_dependency() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN RAISE EXCEPTION 'apqp_dependency_immutable'; END IF;
  PERFORM id FROM projects WHERE id = NEW.project_id AND tenant_id = NEW.tenant_id
    AND status = 'active' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'apqp_dependency_project'; END IF;
  IF NEW.predecessor_id = NEW.successor_id OR EXISTS (
    WITH RECURSIVE downstream(successor_id) AS (
      SELECT d.successor_id FROM apqp_deliverable_dependencies d
        WHERE d.tenant_id = NEW.tenant_id AND d.project_id = NEW.project_id
          AND d.predecessor_id = NEW.successor_id
      UNION
      SELECT d.successor_id FROM apqp_deliverable_dependencies d
        JOIN downstream x ON x.successor_id = d.predecessor_id
        WHERE d.tenant_id = NEW.tenant_id AND d.project_id = NEW.project_id
    )
    SELECT 1 FROM downstream WHERE successor_id = NEW.predecessor_id
  ) THEN RAISE EXCEPTION 'apqp_dependency_cycle'; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER apqp_deliverable_dependency_guard BEFORE INSERT OR UPDATE ON apqp_deliverable_dependencies
  FOR EACH ROW EXECUTE FUNCTION guard_apqp_deliverable_dependency();
