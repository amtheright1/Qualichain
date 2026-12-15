ALTER TABLE spc_alerts ADD COLUMN owner_id uuid REFERENCES users(id);
ALTER TABLE spc_notification_outbox ADD COLUMN recipient_id uuid REFERENCES users(id),
  ADD COLUMN lease uuid, ADD COLUMN lease_until timestamptz;
CREATE UNIQUE INDEX spc_outbox_alert_once ON spc_notification_outbox(tenant_id,alert_id);
