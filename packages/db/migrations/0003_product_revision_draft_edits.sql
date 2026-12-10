-- Increment 3: allow explicitly audited edits while a product revision is a draft.

ALTER TABLE product_revision_workflow_events
  DROP CONSTRAINT IF EXISTS product_revision_workflow_events_action_check;

ALTER TABLE product_revision_workflow_events
  ADD CONSTRAINT product_revision_workflow_events_action_check
  CHECK (action IN ('draft_updated', 'submitted', 'changes_requested', 'approved', 'withdrawn'));

CREATE OR REPLACE FUNCTION guard_product_revision_workflow_update() RETURNS trigger AS $$
DECLARE
  content_changed boolean;
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'product_revision_delete_forbidden';
  END IF;

  IF OLD.status IN ('approved', 'superseded', 'withdrawn') THEN
    RAISE EXCEPTION 'product_revision_immutable';
  END IF;

  content_changed := (to_jsonb(NEW) - 'status' - 'updated_at') IS DISTINCT FROM
                     (to_jsonb(OLD) - 'status' - 'updated_at');

  IF content_changed THEN
    IF OLD.status <> 'draft' OR NEW.status <> 'draft' THEN
      RAISE EXCEPTION 'product_revision_content_immutable';
    END IF;
    IF (to_jsonb(NEW) - 'status' - 'updated_at' - 'label') IS DISTINCT FROM
       (to_jsonb(OLD) - 'status' - 'updated_at' - 'label') THEN
      RAISE EXCEPTION 'product_revision_content_immutable';
    END IF;
    IF NOT EXISTS (
      SELECT 1
      FROM product_revision_workflow_events event
      WHERE event.product_revision_id = OLD.id
        AND event.tenant_id = OLD.tenant_id
        AND event.action = 'draft_updated'
        AND event.from_status = 'draft'
        AND event.to_status = 'draft'
    ) THEN
      RAISE EXCEPTION 'product_revision_draft_edit_requires_event';
    END IF;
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
        AND event.action <> 'draft_updated'
    ) THEN
      RAISE EXCEPTION 'product_revision_transition_requires_event';
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
