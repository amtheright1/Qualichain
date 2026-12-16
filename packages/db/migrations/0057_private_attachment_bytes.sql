-- Hosted storage. Attachment metadata remains the access-control boundary.
-- Bytes are staged before the metadata transaction, with cleanup on rollback.
CREATE TABLE private_attachment_bytes (
  tenant_id uuid NOT NULL,
  storage_key text NOT NULL,
  content_base64 text NOT NULL CHECK (length(content_base64) BETWEEN 4 AND 13981016),
  PRIMARY KEY (tenant_id, storage_key),
  CHECK (storage_key LIKE tenant_id::text || '/%')
);
