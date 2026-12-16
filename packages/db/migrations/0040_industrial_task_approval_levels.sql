ALTER TABLE industrial_tasks ADD COLUMN preliminary_approvers uuid[] NOT NULL DEFAULT '{}';
ALTER TABLE industrial_tasks ADD COLUMN approval_index integer NOT NULL DEFAULT 0;
ALTER TABLE industrial_tasks ADD CONSTRAINT industrial_task_approval_levels_check CHECK (
  cardinality(preliminary_approvers) <= 2 AND approval_index BETWEEN 0 AND cardinality(preliminary_approvers)
  AND array_position(preliminary_approvers, NULL::uuid) IS NULL
  AND NOT (assignee_id = ANY(preliminary_approvers)) AND NOT (approver_id = ANY(preliminary_approvers))
  AND (verifier_id IS NULL OR NOT (verifier_id = ANY(preliminary_approvers)))
  AND (cardinality(preliminary_approvers) < 2 OR preliminary_approvers[1] <> preliminary_approvers[2])
);
