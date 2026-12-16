import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";
import { migrate } from "./migrate";

const baseline = "0025_scoped_governance_roles.sql";
const migration = "0026_industrial_reference.sql";
const uuid = (number: number) => `902b0000-0000-4000-8000-${number.toString(16).padStart(12, "0")}`;
const [
  org,
  other,
  site,
  site2,
  foreignSite,
  project,
  user,
  reviewer,
  product,
  foreignProduct,
  rev,
  otherRev,
  wrongScope,
  spec,
  otherSpec,
  cls,
  otherCls,
  process,
  step,
  stepLink,
  phase,
  gate,
  fmea,
  fn,
  chain,
  mode,
  cause,
  phaseProfile,
  phaseRule,
  plan,
  planRev,
  planLine,
  instrument,
  msaRule,
  study,
  measurement,
  profile,
  level,
  requirement,
  ppap,
  evidence,
  psw,
  fai,
  inspection,
  packet,
  submit,
  approve,
  fmeaSubmit,
  fmeaApprove,
] = Array.from({ length: 49 }, (_, index) => uuid(index + 1));

// These rows are written against the actual 879c244 schema, before the new columns exist.
const legacy = `
  INSERT INTO tenants(id, name, slug) VALUES
    ('${org}', 'MEGA INDUSTRIES', 'mega'), ('${other}', 'ALT INDUSTRIES', 'alt');
  INSERT INTO sites (id, tenant_id, code, name) VALUES
    ('${site}', '${org}', 'KN-1', 'Kénitra 1'), ('${site2}', '${org}', 'KN-2', 'Kénitra 2'),
    ('${foreignSite}', '${other}', 'KN-1', 'Kénitra 1');
  INSERT INTO users (id, email, display_name, password_hash) VALUES
    ('${user}', 'author@example.test', 'Auteur', 'fixture-only'),
    ('${reviewer}', 'quality@example.test', 'Qualité', 'fixture-only');
  INSERT INTO projects (id, tenant_id, site_id, code, name)
    VALUES ('${project}', '${org}', '${site}', 'PRJ-1', 'Faisceau');
  INSERT INTO products (id, tenant_id, code, name) VALUES
    ('${product}', '${org}', 'CAB-001', 'Faisceau électrique'),
    ('${foreignProduct}', '${other}', 'CAB-001', 'Faisceau électrique');
  INSERT INTO product_revisions (id, tenant_id, product_id, project_id, site_id, revision) VALUES
    ('${rev}', '${org}', '${product}', '${project}', '${site}', 'A'),
    ('${otherRev}', '${other}', '${foreignProduct}', NULL, '${foreignSite}', 'A'),
    ('${wrongScope}', '${org}', '${product}', '${project}', '${site2}', 'B');
  INSERT INTO characteristic_classes (id, tenant_id, code, label) VALUES
    ('${cls}', '${org}', 'CC', 'Critique'), ('${otherCls}', '${other}', 'CC', 'Critique');
  INSERT INTO characteristics (id, tenant_id, product_revision_id, class_id, code, name, unit,
    nominal_value, lower_limit, upper_limit) VALUES
    ('${spec}', '${org}', '${rev}', '${cls}', 'CAR-001', 'Hauteur de sertissage', 'mm', 1.80, 1.75, 1.85),
    ('${otherSpec}', '${other}', '${otherRev}', '${otherCls}', 'CAR-001', 'Hauteur de sertissage', 'mm', 1.8, 1.7, 1.9);
  INSERT INTO processes (id, tenant_id, product_revision_id, site_id, code, name)
    VALUES ('${process}', '${org}', '${rev}', '${site}', 'PROC-1', 'Sertissage');
  INSERT INTO process_steps (id, tenant_id, process_id, sequence, code, name)
    VALUES ('${step}', '${org}', '${process}', 10, 'OP-10', 'Sertir');
  INSERT INTO characteristic_process_links (id, tenant_id, characteristic_id, process_step_id)
    VALUES ('${stepLink}', '${org}', '${spec}', '${step}');
  INSERT INTO product_revision_workflow_events (id, tenant_id, product_revision_id, actor_user_id, actor_role,
    action, from_status, to_status, comment)
    VALUES ('${submit}', '${org}', '${rev}', '${user}', 'methods', 'submitted', 'draft', 'in_review', 'Soumission');
  UPDATE product_revisions SET status='in_review' WHERE id='${rev}';
  INSERT INTO product_revision_workflow_events (id, tenant_id, product_revision_id, actor_user_id, actor_role,
    action, from_status, to_status, comment, signature_intent)
    VALUES ('${approve}', '${org}', '${rev}', '${reviewer}', 'quality_engineer',
      'approved', 'in_review', 'approved', 'Validée', 'Approbation applicative');
  UPDATE product_revisions SET status='approved' WHERE id='${rev}';
  INSERT INTO project_phases (id, tenant_id, project_id, sequence, name)
    VALUES ('${phase}', '${org}', '${project}', 1, 'Préparation');
  INSERT INTO project_gate_reviews (id, tenant_id, project_id, phase_id, decision, comment,
    checklist_snapshot, actor_user_id, actor_role, signature_intent)
    VALUES ('${gate}', '${org}', '${project}', '${phase}', 'go', 'Recette',
      '[]', '${user}', 'project_manager', 'Revue applicative');
  INSERT INTO fmeas (id, tenant_id, project_id, product_revision_id, code, name, created_by_user_id)
    VALUES ('${fmea}', '${org}', '${project}', '${rev}', 'PFMEA-001', 'Sertissage', '${user}');
  INSERT INTO fmea_functions (id, tenant_id, fmea_id, function_text, sequence)
    VALUES ('${fn}', '${org}', '${fmea}', 'Sertir', 1);
  INSERT INTO fmea_failure_chains (id, tenant_id, fmea_id, function_id, effect, severity)
    VALUES ('${chain}', '${org}', '${fmea}', '${fn}', 'Contact intermittent', 5);
  INSERT INTO fmea_failure_modes (id, tenant_id, fmea_id, failure_chain_id, mode_text, sequence)
    VALUES ('${mode}', '${org}', '${fmea}', '${chain}', 'Hauteur haute', 1);
  INSERT INTO fmea_causes (id, tenant_id, fmea_id, failure_mode_id, characteristic_id, process_step_id,
    cause_text, detection_control, occurrence, detection, sequence)
    VALUES ('${cause}', '${org}', '${fmea}', '${mode}', '${spec}', '${step}', 'Réglage', 'Mesure de hauteur', 2, 3, 1);
  INSERT INTO fmea_workflow_events (id, tenant_id, fmea_id, actor_user_id, action, from_status, to_status, comment) VALUES
    ('${fmeaSubmit}', '${org}', '${fmea}', '${user}', 'submitted', 'draft', 'in_review', 'Soumission'),
    ('${fmeaApprove}', '${org}', '${fmea}', '${reviewer}', 'approved', 'in_review', 'approved', 'Validée');
  UPDATE fmeas SET status='approved' WHERE id='${fmea}';
  INSERT INTO control_plan_phase_profiles (id, tenant_id, version, name, created_by_user_id)
    VALUES ('${phaseProfile}', '${org}', 1, 'Profil de recette', '${user}');
  INSERT INTO control_plan_phase_rules (id, tenant_id, profile_id, phase_code, sequence)
    VALUES ('${phaseRule}', '${org}', '${phaseProfile}', 'prototype', 1);
  INSERT INTO control_plans (id, tenant_id, project_id, code, name, created_by_user_id)
    VALUES ('${plan}', '${org}', '${project}', 'PDS-001', 'Contrôle sertissage', '${user}');
  INSERT INTO control_plan_revisions (id, tenant_id, plan_id, source_fmea_id, phase_rule_id, version, created_by_user_id)
    VALUES ('${planRev}', '${org}', '${plan}', '${fmea}', '${phaseRule}', 1, '${user}');
  INSERT INTO control_plan_lines (id, tenant_id, revision_id, source_kind, source_entity_id, control_kind,
    source_control_text, characteristic_id, process_step_id)
    VALUES ('${planLine}', '${org}', '${planRev}', 'cause', '${cause}', 'detection',
      'Mesure de hauteur', '${spec}', '${step}');
  INSERT INTO msa_instruments (id, tenant_id, site_id, code, name, resolution, unit, created_by_user_id)
    VALUES ('${instrument}', '${org}', '${site}', 'INS-001', 'Comparateur', 0.01, 'mm', '${user}');
  INSERT INTO msa_rule_sets (id, tenant_id, code, version, provenance, ndc_factor, created_by_user_id)
    VALUES ('${msaRule}', '${org}', 'MSA-001', 1, 'Recette non normative', 1, '${user}');
  INSERT INTO msa_studies (id, tenant_id, instrument_id, characteristic_id, rule_set_id, kind,
    inputs, result, created_by_user_id)
    VALUES ('${study}', '${org}', '${instrument}', '${spec}', '${msaRule}', 'anova',
      '{"fixture":1}', '{"percentRR":8}', '${user}');
  INSERT INTO spc_measurements (id, tenant_id, site_id, project_id, characteristic_id, instrument_id,
    control_plan_revision_id, control_plan_line_id, lot, value, unit, precision, source, client_mutation_id,
    measured_at, recorded_by_user_id)
    VALUES ('${measurement}', '${org}', '${site}', '${project}', '${spec}', '${instrument}',
      '${planRev}', '${planLine}', 'LOT-001', 1.81, 'mm', 0.01, 'manual', 'MIGRATION-SPC', '2026-12-12T08:00Z', '${user}');
  INSERT INTO ppap_client_profiles (id, tenant_id, code, name, version, provenance, created_by_user_id)
    VALUES ('${profile}', '${org}', 'CLIENT-01', 'Profil recette', 1, 'Recette non normative', '${user}');
  INSERT INTO ppap_level_rules (id, tenant_id, profile_id, level, label, provenance, created_by_user_id)
    VALUES ('${level}', '${org}', '${profile}', 3, 'Niveau 3', 'Recette non normative', '${user}');
  INSERT INTO ppap_element_requirements (id, tenant_id, profile_id, code, label, sequence, source_kind)
    VALUES ('${requirement}', '${org}', '${profile}', '01', 'Révision produit', 1, 'product_revision');
  INSERT INTO ppap_submissions (id, tenant_id, project_id, product_revision_id, profile_id, level_rule_id,
    code, level, created_by_user_id)
    VALUES ('${ppap}', '${org}', '${project}', '${rev}', '${profile}', '${level}', 'PPAP-001', 3, '${user}');
  INSERT INTO ppap_submission_items (id, tenant_id, submission_id, requirement_id, status,
    source_kind, source_entity_id, source_version)
    VALUES ('${evidence}', '${org}', '${ppap}', '${requirement}', 'available', 'product_revision', '${rev}', 'A');
  INSERT INTO ppap_psw (id, tenant_id, submission_id, product_revision_id, level, statement,
    signature_intent, signed_by_user_id, signed_by_role)
    VALUES ('${psw}', '${org}', '${ppap}', '${rev}', 3, 'Recette', 'Signature applicative',
      '${reviewer}', 'quality_engineer');
  UPDATE ppap_submissions SET status='psw_signed' WHERE id='${ppap}';
  INSERT INTO fai_records (id, tenant_id, submission_id, product_revision_id, created_by_user_id)
    VALUES ('${fai}', '${org}', '${ppap}', '${rev}', '${user}');
  INSERT INTO fai_characteristics (id, tenant_id, record_id, characteristic_id, observed_value,
    recorded_by_user_id, recorded_at)
    VALUES ('${inspection}', '${org}', '${fai}', '${spec}', '1.81 mm', '${user}', '2026-12-12T08:00Z');
  INSERT INTO mobile_work_packages (id, tenant_id, project_id, site_id, plan_revision_id, version,
    etag, payload, generated_by_user_id)
    VALUES ('${packet}', '${org}', '${project}', '${site}', '${planRev}', 1, 'fixture-etag',
      '{"characteristicId":"${spec}","revisionId":"${rev}"}', '${user}');
`;

async function legacyEvidence(client: PGlite) {
  return (
    await client.query<Record<string, unknown>>(`
    SELECT
      (SELECT jsonb_agg(to_jsonb(e) ORDER BY e.id) FROM product_revision_workflow_events e) AS approvals,
      (SELECT to_jsonb(g) FROM project_gate_reviews g WHERE g.id='${gate}') AS apqp,
      (SELECT to_jsonb(link) FROM characteristic_process_links link WHERE link.id='${stepLink}') AS apqp_reference,
      (SELECT to_jsonb(f) FROM fmea_causes f WHERE f.id='${cause}') AS fmea,
      (SELECT to_jsonb(f) FROM fmeas f WHERE f.id='${fmea}') AS fmea_document,
      (SELECT to_jsonb(l) FROM control_plan_lines l WHERE l.id='${planLine}') AS pds,
      (SELECT to_jsonb(s) FROM msa_studies s WHERE s.id='${study}') AS msa,
      (SELECT to_jsonb(m) FROM spc_measurements m WHERE m.id='${measurement}') AS spc,
      (SELECT to_jsonb(p) FROM ppap_submission_items p WHERE p.id='${evidence}') AS ppap,
      (SELECT to_jsonb(p) FROM ppap_psw p WHERE p.id='${psw}') AS psw,
      (SELECT to_jsonb(f) FROM fai_characteristics f WHERE f.id='${inspection}') AS fai,
      (SELECT to_jsonb(p) FROM mobile_work_packages p WHERE p.id='${packet}') AS mobile
  `)
  ).rows[0];
}

describe("industrial reference upgrade from the 879c244 schema", () => {
  it("restores a legacy backup and preserves all exact proof identities and document snapshots", async () => {
    const original = new PGlite();
    let restored: PGlite | undefined;
    try {
      await migrate(original, { through: baseline });
      await original.exec(legacy);
      const snapshot = await legacyEvidence(original);
      if (!snapshot) throw new Error("Missing legacy evidence");
      expect(Object.values(snapshot).every(Boolean)).toBe(true);
      const backup = await original.dumpDataDir();
      restored = new PGlite({ loadDataDir: backup });
      expect(await legacyEvidence(restored)).toEqual(snapshot);
      await migrate(restored);
      await migrate(restored);
      expect(
        (
          await restored.query(
            "SELECT name FROM schema_migrations WHERE name IN ('0054_customer_rules.sql','0055_project_evidence.sql','0056_reference_directory.sql','0057_private_attachment_bytes.sql')",
          )
        ).rows,
      ).toHaveLength(4);
      expect(await legacyEvidence(restored)).toEqual({
        ...snapshot,
        fmea_document: {
          ...(snapshot.fmea_document as object),
          routing_version_id: null,
          process_family: null,
        },
        msa: { ...(snapshot.msa as object), project_id: null },
        pds: { ...(snapshot.pds as object), routing_operation_id: null },
      });
      expect(
        (
          await restored.query(`
        SELECT spec.id, spec.identity_id, spec.product_revision_id, spec.lower_limit, spec.upper_limit,
          spec.specification_version, product.item_type
        FROM characteristics spec JOIN products product ON product.id = spec.product_id
        ORDER BY spec.id
      `)
        ).rows,
      ).toEqual([
        {
          id: spec,
          identity_id: spec,
          product_revision_id: rev,
          lower_limit: 1.75,
          upper_limit: 1.85,
          specification_version: 1,
          item_type: "unclassified",
        },
        {
          id: otherSpec,
          identity_id: otherSpec,
          product_revision_id: otherRev,
          lower_limit: 1.7,
          upper_limit: 1.9,
          specification_version: 1,
          item_type: "unclassified",
        },
      ]);
      expect(
        (
          await restored.query(
            "SELECT id, project_id, origin FROM product_revision_contexts ORDER BY id",
          )
        ).rows,
      ).toEqual([
        { id: rev, project_id: project, origin: "legacy" },
        { id: otherRev, project_id: null, origin: "legacy" },
      ]);
      expect(
        (
          await restored.query("SELECT id, site_id FROM product_revisions WHERE id=$1", [
            wrongScope,
          ])
        ).rows,
      ).toEqual([{ id: wrongScope, site_id: site2 }]);
      expect(
        (await restored.query("SELECT id FROM product_revision_applicabilities")).rows,
      ).toEqual([]);
      expect(
        (await restored.query("SELECT name FROM schema_migrations WHERE name=$1", [migration]))
          .rows,
      ).toEqual([{ name: migration }]);
      await expect(
        restored.exec(`UPDATE characteristics SET upper_limit=1.82 WHERE id='${spec}'`),
      ).rejects.toThrow("product_revision_child_update_forbidden");
      await expect(
        restored.exec(`DELETE FROM spc_measurements WHERE id='${measurement}'`),
      ).rejects.toThrow();
      await expect(restored.exec(`DELETE FROM ppap_psw WHERE id='${psw}'`)).rejects.toThrow();
    } finally {
      await restored?.close();
      await original.close();
    }
  });

  it("rolls back atomically and reports legacy owner mismatches for human review", async () => {
    const db = new PGlite();
    try {
      await migrate(db, { through: baseline });
      await db.exec(legacy);
      const inconsistent = uuid(900);
      await db.exec(`INSERT INTO product_revisions (id, tenant_id, product_id, revision)
        VALUES ('${inconsistent}', '${other}', '${product}', 'X')`);
      await expect(migrate(db)).rejects.toThrow(
        `industrial_revision_owner_mismatch: ${inconsistent}`,
      );
      expect(
        (await db.query("SELECT to_regclass('characteristic_identities') AS added")).rows,
      ).toEqual([{ added: null }]);
      expect(
        (await db.query("SELECT product_id FROM product_revisions WHERE id=$1", [inconsistent]))
          .rows,
      ).toEqual([{ product_id: product }]);
    } finally {
      await db.close();
    }
  });
});
