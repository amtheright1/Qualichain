-- Structure nodes point to the canonical process step, never a copied step.
ALTER TABLE fmea_structure_nodes
ADD COLUMN process_step_id uuid REFERENCES process_steps(id) ON DELETE RESTRICT;
CREATE INDEX fmea_structure_process_step_idx ON fmea_structure_nodes(process_step_id);
