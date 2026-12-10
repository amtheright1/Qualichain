-- Ensure pre-existing tenants receive the generic, non-normative APQP template.
INSERT INTO apqp_project_templates (
  id, tenant_id, code, name, description, version, is_demo, is_active
)
SELECT
  md5(tenant.id::text || ':DEMO-GENERIC-5:1')::uuid,
  tenant.id,
  'DEMO-GENERIC-5',
  'Modèle générique 5 phases — démo non normative',
  'Structure fictive à adapter à un modèle client autorisé ; aucun contenu AIAG, AS9145 ou client n''est fourni.',
  1,
  true,
  true
FROM tenants AS tenant
ON CONFLICT (tenant_id, code, version) DO NOTHING;

INSERT INTO apqp_template_phases (id, tenant_id, template_id, sequence, name)
SELECT
  md5(template.id::text || ':phase:' || phase.sequence::text)::uuid,
  template.tenant_id,
  template.id,
  phase.sequence,
  phase.name
FROM apqp_project_templates AS template
CROSS JOIN (VALUES
  (1, 'Phase 1'),
  (2, 'Phase 2'),
  (3, 'Phase 3'),
  (4, 'Phase 4'),
  (5, 'Phase 5')
) AS phase(sequence, name)
WHERE template.code = 'DEMO-GENERIC-5' AND template.version = 1
ON CONFLICT (template_id, sequence) DO NOTHING;

INSERT INTO apqp_template_deliverables (
  id, tenant_id, template_phase_id, code, title, description
)
SELECT
  md5(phase.id::text || ':demo-deliverable')::uuid,
  phase.tenant_id,
  phase.id,
  'P' || phase.sequence::text || '-D1',
  'Livrable démo — phase ' || phase.sequence::text,
  'DÉMO — à remplacer par le livrable défini par le projet.'
FROM apqp_template_phases AS phase
INNER JOIN apqp_project_templates AS template ON template.id = phase.template_id
WHERE template.code = 'DEMO-GENERIC-5' AND template.version = 1
ON CONFLICT (template_phase_id, code) DO NOTHING;
