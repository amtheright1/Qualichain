ALTER TABLE ppap_client_profiles ADD COLUMN requirement_id uuid, ADD COLUMN classification_ids uuid[] NOT NULL DEFAULT '{}',
 ADD FOREIGN KEY(tenant_id,requirement_id) REFERENCES industrial_customer_requirements(tenant_id,id);
ALTER TABLE control_plan_phase_profiles ADD COLUMN requirement_id uuid, ADD COLUMN classification_ids uuid[] NOT NULL DEFAULT '{}',
 ADD FOREIGN KEY(tenant_id,requirement_id) REFERENCES industrial_customer_requirements(tenant_id,id);
ALTER TABLE spc_rule_sets ADD COLUMN requirement_id uuid, ADD COLUMN classification_ids uuid[] NOT NULL DEFAULT '{}',
 ADD FOREIGN KEY(tenant_id,requirement_id) REFERENCES industrial_customer_requirements(tenant_id,id);
