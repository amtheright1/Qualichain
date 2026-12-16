ALTER TABLE projects ADD CONSTRAINT industrial_work_project_tenant_key UNIQUE (tenant_id,id);

CREATE TABLE industrial_tasks (
  id uuid PRIMARY KEY, tenant_id uuid NOT NULL,
  project_id uuid NOT NULL, title text NOT NULL CHECK (btrim(title)<>''),
  description text NOT NULL DEFAULT '', preparation text NOT NULL DEFAULT '', due_on date,
  priority text NOT NULL CHECK (priority IN ('normal','high','urgent')),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','verification','approval','closed','obsolete')),
  revision integer NOT NULL DEFAULT 1 CHECK (revision>0),
  creator_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  assignee_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  verifier_id uuid REFERENCES users(id) ON DELETE RESTRICT,
  approver_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  CHECK (assignee_id<>approver_id AND verifier_id IS DISTINCT FROM assignee_id AND verifier_id IS DISTINCT FROM approver_id),
  FOREIGN KEY (tenant_id,project_id) REFERENCES projects(tenant_id,id) ON DELETE RESTRICT,
  UNIQUE (tenant_id,id), UNIQUE (tenant_id,project_id,id)
);
CREATE INDEX industrial_tasks_project_idx ON industrial_tasks(tenant_id,project_id,due_on);
CREATE TABLE industrial_task_events (
  id uuid PRIMARY KEY, tenant_id uuid NOT NULL, task_id uuid NOT NULL,
  actor_user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  revision integer NOT NULL CHECK (revision>0),
  decision text NOT NULL, reason text NOT NULL DEFAULT '',
  content_hash text NOT NULL CHECK (content_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id,task_id) REFERENCES industrial_tasks(tenant_id,id) ON DELETE RESTRICT,
  UNIQUE (tenant_id,task_id,revision)
);
CREATE TRIGGER industrial_task_events_immutable BEFORE UPDATE OR DELETE ON industrial_task_events
FOR EACH ROW EXECUTE FUNCTION protect_industrial_reference_identity();
