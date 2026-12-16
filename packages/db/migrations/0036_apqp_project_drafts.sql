ALTER TABLE apqp_project_templates ADD CONSTRAINT apqp_templates_tenant_id_unique UNIQUE (tenant_id, id);

CREATE TABLE apqp_project_drafts (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  owner_user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  site_id uuid,
  template_id uuid,
  code text,
  name text NOT NULL CHECK (btrim(name) <> ''),
  notes text NOT NULL DEFAULT '',
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  activated_project_id uuid UNIQUE,
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, site_id) REFERENCES sites(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, template_id) REFERENCES apqp_project_templates(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, activated_project_id) REFERENCES projects(tenant_id, id) ON DELETE RESTRICT,
  CHECK (activated_project_id IS NULL OR (site_id IS NOT NULL AND template_id IS NOT NULL AND code IS NOT NULL))
);
CREATE INDEX apqp_project_drafts_owner_idx ON apqp_project_drafts (tenant_id, owner_user_id, updated_at DESC)
  WHERE activated_project_id IS NULL;

CREATE FUNCTION protect_activated_apqp_draft() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.activated_project_id IS NOT NULL THEN RAISE EXCEPTION 'apqp_activated_draft_immutable'; END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;
CREATE TRIGGER apqp_draft_activated_guard BEFORE UPDATE OR DELETE ON apqp_project_drafts
  FOR EACH ROW EXECUTE FUNCTION protect_activated_apqp_draft();
