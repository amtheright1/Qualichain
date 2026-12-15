CREATE UNIQUE INDEX gate_review_scope ON project_gate_reviews(tenant_id,project_id,id);
ALTER TABLE industrial_tasks
  ADD COLUMN predecessor_id uuid,
  ADD COLUMN gate_review_id uuid,
  ADD CHECK (predecessor_id <> id),
  ADD FOREIGN KEY (tenant_id,project_id,predecessor_id) REFERENCES industrial_tasks(tenant_id,project_id,id),
  ADD FOREIGN KEY (tenant_id,project_id,gate_review_id) REFERENCES project_gate_reviews(tenant_id,project_id,id);
