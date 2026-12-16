-- NULL preserves the original project of historical evidence.
ALTER TABLE msa_studies ADD COLUMN project_id uuid,
 ADD FOREIGN KEY (tenant_id,project_id) REFERENCES projects(tenant_id,id);
ALTER TABLE spc_capability_studies ADD COLUMN project_id uuid,
 ADD FOREIGN KEY (tenant_id,project_id) REFERENCES projects(tenant_id,id);
CREATE INDEX msa_scope_lookup ON msa_studies(tenant_id,project_id,characteristic_id,instrument_id);
CREATE INDEX capability_scope_lookup ON spc_capability_studies(tenant_id,project_id,characteristic_id,instrument_id);
