-- Increment 3: product revision workflow and immutable review history.
-- Approval is an application decision event; it does not assert legal signature validity.

ALTER TABLE product_revisions
  DROP CONSTRAINT IF EXISTS product_revisions_status_check;

ALTER TABLE product_revisions
  ADD CONSTRAINT product_revisions_status_check
  CHECK (status IN ('draft', 'in_review', 'approved', 'superseded', 'withdrawn'));

CREATE TABLE product_revision_workflow_events (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
  product_revision_id uuid NOT NULL REFERENCES product_revisions (id) ON DELETE RESTRICT,
  actor_user_id uuid NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  actor_role text NOT NULL,
  action text NOT NULL CHECK (action IN ('submitted', 'changes_requested', 'approved', 'withdrawn')),
  from_status text CHECK (from_status IS NULL OR from_status IN ('draft', 'in_review', 'approved', 'superseded', 'withdrawn')),
  to_status text NOT NULL CHECK (to_status IN ('draft', 'in_review', 'approved', 'superseded', 'withdrawn')),
  comment text NOT NULL,
  signature_intent text,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  CHECK (
    (action = 'approved' AND signature_intent IS NOT NULL)
    OR (action <> 'approved' AND signature_intent IS NULL)
  )
);

CREATE INDEX product_revision_workflow_events_revision_time_idx
  ON product_revision_workflow_events (product_revision_id, occurred_at);
CREATE INDEX product_revision_workflow_events_tenant_idx
  ON product_revision_workflow_events (tenant_id);

CREATE FUNCTION guard_product_revision_workflow_update() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'product_revision_delete_forbidden';
  END IF;

  IF OLD.status IN ('approved', 'superseded', 'withdrawn') THEN
    RAISE EXCEPTION 'product_revision_immutable';
  END IF;

  IF (to_jsonb(NEW) - 'status' - 'updated_at') IS DISTINCT FROM
     (to_jsonb(OLD) - 'status' - 'updated_at') THEN
    RAISE EXCEPTION 'product_revision_content_immutable';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NOT (
      (OLD.status = 'draft' AND NEW.status IN ('in_review', 'withdrawn'))
      OR (OLD.status = 'in_review' AND NEW.status IN ('draft', 'approved', 'withdrawn'))
    ) THEN
      RAISE EXCEPTION 'product_revision_transition_invalid';
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM product_revision_workflow_events event
      WHERE event.product_revision_id = OLD.id
        AND event.tenant_id = OLD.tenant_id
        AND event.from_status = OLD.status
        AND event.to_status = NEW.status
    ) THEN
      RAISE EXCEPTION 'product_revision_transition_requires_event';
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER product_revisions_workflow_guard
BEFORE UPDATE OR DELETE ON product_revisions
FOR EACH ROW EXECUTE FUNCTION guard_product_revision_workflow_update();

CREATE FUNCTION prevent_product_revision_workflow_event_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'product_revision_workflow_event_immutable';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER product_revision_workflow_events_append_only
BEFORE UPDATE OR DELETE ON product_revision_workflow_events
FOR EACH ROW EXECUTE FUNCTION prevent_product_revision_workflow_event_mutation();

CREATE FUNCTION guard_product_revision_child_write() RETURNS trigger AS $$
DECLARE
  target_revision_id uuid;
  linked_revision_id uuid;
  target_tenant_id uuid;
  revision_status text;
  target_id uuid;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'product_revision_child_update_forbidden';
  END IF;

  IF TG_OP = 'DELETE' THEN
    target_tenant_id := OLD.tenant_id;
  ELSE
    target_tenant_id := NEW.tenant_id;
  END IF;

  IF TG_TABLE_NAME = 'processes' THEN
    IF TG_OP = 'DELETE' THEN
      target_revision_id := OLD.product_revision_id;
    ELSE
      target_revision_id := NEW.product_revision_id;
    END IF;
  ELSIF TG_TABLE_NAME = 'process_steps' THEN
    IF TG_OP = 'DELETE' THEN
      target_id := OLD.process_id;
    ELSE
      target_id := NEW.process_id;
    END IF;
    SELECT process.product_revision_id INTO target_revision_id
    FROM processes AS process
    WHERE process.id = target_id AND process.tenant_id = target_tenant_id;
  ELSIF TG_TABLE_NAME = 'work_elements' THEN
    IF TG_OP = 'DELETE' THEN
      target_id := OLD.process_step_id;
    ELSE
      target_id := NEW.process_step_id;
    END IF;
    SELECT process.product_revision_id INTO target_revision_id
    FROM process_steps AS step
    INNER JOIN processes AS process ON process.id = step.process_id
    WHERE step.id = target_id
      AND step.tenant_id = target_tenant_id
      AND process.tenant_id = target_tenant_id;
  ELSIF TG_TABLE_NAME = 'characteristics' THEN
    IF TG_OP = 'DELETE' THEN
      target_revision_id := OLD.product_revision_id;
    ELSE
      target_revision_id := NEW.product_revision_id;
    END IF;
  ELSIF TG_TABLE_NAME = 'characteristic_process_links' THEN
    IF TG_OP = 'DELETE' THEN
      target_id := OLD.characteristic_id;
    ELSE
      target_id := NEW.characteristic_id;
    END IF;
    SELECT characteristic.product_revision_id INTO target_revision_id
    FROM characteristics AS characteristic
    WHERE characteristic.id = target_id
      AND characteristic.tenant_id = target_tenant_id;

    IF TG_OP = 'DELETE' THEN
      target_id := OLD.process_step_id;
    ELSE
      target_id := NEW.process_step_id;
    END IF;
    SELECT process.product_revision_id INTO linked_revision_id
    FROM process_steps AS step
    INNER JOIN processes AS process ON process.id = step.process_id
    WHERE step.id = target_id
      AND step.tenant_id = target_tenant_id
      AND process.tenant_id = target_tenant_id;

    IF target_revision_id IS NULL OR linked_revision_id IS NULL
       OR target_revision_id <> linked_revision_id THEN
      RAISE EXCEPTION 'characteristic_step_revision_mismatch';
    END IF;
  ELSE
    RAISE EXCEPTION 'unsupported_product_revision_child_table';
  END IF;

  SELECT revision.status INTO revision_status
  FROM product_revisions AS revision
  WHERE revision.id = target_revision_id
    AND revision.tenant_id = target_tenant_id;

  IF revision_status IS DISTINCT FROM 'draft' THEN
    RAISE EXCEPTION 'product_revision_children_locked';
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER processes_revision_guard
BEFORE INSERT OR UPDATE OR DELETE ON processes
FOR EACH ROW EXECUTE FUNCTION guard_product_revision_child_write();

CREATE TRIGGER process_steps_revision_guard
BEFORE INSERT OR UPDATE OR DELETE ON process_steps
FOR EACH ROW EXECUTE FUNCTION guard_product_revision_child_write();

CREATE TRIGGER work_elements_revision_guard
BEFORE INSERT OR UPDATE OR DELETE ON work_elements
FOR EACH ROW EXECUTE FUNCTION guard_product_revision_child_write();

CREATE TRIGGER characteristics_revision_guard
BEFORE INSERT OR UPDATE OR DELETE ON characteristics
FOR EACH ROW EXECUTE FUNCTION guard_product_revision_child_write();

CREATE TRIGGER characteristic_process_links_revision_guard
BEFORE INSERT OR UPDATE OR DELETE ON characteristic_process_links
FOR EACH ROW EXECUTE FUNCTION guard_product_revision_child_write();
