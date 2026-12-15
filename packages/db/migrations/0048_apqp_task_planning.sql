ALTER TABLE industrial_tasks
  ADD COLUMN deliverable_id uuid,
  ADD CONSTRAINT industrial_task_deliverable_in_project
    FOREIGN KEY (tenant_id, project_id, deliverable_id)
    REFERENCES project_deliverables (tenant_id, project_id, id) ON DELETE RESTRICT;

CREATE INDEX industrial_tasks_deliverable_idx
  ON industrial_tasks (tenant_id, project_id, deliverable_id)
  WHERE deliverable_id IS NOT NULL;
