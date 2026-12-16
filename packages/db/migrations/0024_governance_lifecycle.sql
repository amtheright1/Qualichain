ALTER TABLE tenants DROP CONSTRAINT tenants_status_check;
ALTER TABLE tenants ADD CONSTRAINT tenants_status_check
  CHECK (status IN ('pending', 'active', 'rejected', 'suspended', 'archived'));

ALTER TABLE tenants ADD COLUMN archived_from text
  CHECK (archived_from IS NULL OR archived_from IN ('pending', 'rejected', 'suspended'));

-- The latest archive event records the prior status for existing archives.
UPDATE tenants
SET archived_from = e.previous_status
FROM (
  SELECT DISTINCT ON (tenant_id) tenant_id, metadata->>'from' AS previous_status
  FROM audit_events
  WHERE action = 'platform.tenant.archive'
  ORDER BY tenant_id, occurred_at DESC, id DESC
) e
WHERE tenants.id = e.tenant_id AND tenants.status = 'archived'
  AND e.previous_status IN ('pending', 'rejected', 'suspended');
