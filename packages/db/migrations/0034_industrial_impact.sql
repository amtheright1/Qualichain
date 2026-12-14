CREATE TABLE industrial_impact_decisions (
  id uuid PRIMARY KEY, tenant_id uuid NOT NULL, project_id uuid NOT NULL,
  identity_id uuid NOT NULL, previous_id uuid NOT NULL, successor_id uuid NOT NULL,
  decision text NOT NULL CHECK (decision IN ('dismissed','assigned')),
  reason text NOT NULL CHECK (btrim(reason)<>''), task_id uuid,
  decided_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  decided_at timestamptz NOT NULL DEFAULT now(),
  CHECK (previous_id<>successor_id), CHECK ((decision='assigned')=(task_id IS NOT NULL)),
  FOREIGN KEY (tenant_id,identity_id,previous_id) REFERENCES characteristics(tenant_id,identity_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,identity_id,successor_id) REFERENCES characteristics(tenant_id,identity_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,project_id) REFERENCES projects(tenant_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,project_id,task_id) REFERENCES industrial_tasks(tenant_id,project_id,id) ON DELETE RESTRICT,
  UNIQUE (tenant_id,successor_id,project_id)
);
CREATE TRIGGER industrial_impact_decisions_immutable BEFORE UPDATE OR DELETE ON industrial_impact_decisions
FOR EACH ROW EXECUTE FUNCTION protect_industrial_reference_identity();
