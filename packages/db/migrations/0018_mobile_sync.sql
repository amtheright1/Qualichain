-- Incrément 13 : contrat mobile (paquet de travail) et synchronisation idempotente.
-- Aucune donnée normative : les paquets restent DÉMO — non publiables tant que PDS-05 n'est pas ouvert.
CREATE TABLE mobile_work_packages (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  project_id uuid NOT NULL REFERENCES projects(id),
  site_id uuid NOT NULL REFERENCES sites(id),
  plan_revision_id uuid REFERENCES control_plan_revisions(id),
  version integer NOT NULL CHECK (version > 0),
  etag text NOT NULL,
  payload jsonb NOT NULL,
  generated_by_user_id uuid NOT NULL REFERENCES users(id),
  generated_at timestamptz NOT NULL DEFAULT now(),
  valid_until timestamptz,
  UNIQUE (tenant_id, etag)
);
CREATE INDEX mobile_work_packages_project_idx
  ON mobile_work_packages(tenant_id, project_id, generated_at);

CREATE TABLE mobile_sync_mutations (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  package_id uuid REFERENCES mobile_work_packages(id),
  device_id text,
  kind text NOT NULL CHECK (kind IN ('measurement')),
  client_mutation_id text NOT NULL,
  payload_hash text NOT NULL,
  status text NOT NULL CHECK (status IN ('synced','duplicate','conflict','rejected')),
  entity_id text,
  error_code text,
  actor_user_id uuid NOT NULL REFERENCES users(id),
  received_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, client_mutation_id)
);
CREATE INDEX mobile_sync_mutations_package_idx
  ON mobile_sync_mutations(tenant_id, package_id, received_at);

-- The sync journal is a log: retries reuse the stored outcome, never rewrite history.
CREATE OR REPLACE FUNCTION mobile_sync_append_only() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'mobile_sync_append_only';
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER mobile_sync_mutations_append_only BEFORE UPDATE OR DELETE ON mobile_sync_mutations
  FOR EACH ROW EXECUTE FUNCTION mobile_sync_append_only();
