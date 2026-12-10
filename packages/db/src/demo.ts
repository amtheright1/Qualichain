export const DEMO_PASSWORD = "Demo1234!";
export const DEMO_TENANT_SLUG = "ramaqs-demo";
export const DEMO_SECOND_TENANT_SLUG = "nova-aero-demo";

/**
 * Default tenant-configurable catalogues. The labels and descriptions are
 * demonstration data and must be reviewed by the quality-domain owner before
 * any normative use.
 */
export const DEFAULT_CHARACTERISTIC_CLASSES = [
  {
    code: "CC",
    label: "Caractéristique critique (CC)",
    description: "Classe de démonstration — définition et règle à valider par le métier.",
    sortOrder: 10,
  },
  {
    code: "SC",
    label: "Caractéristique significative (SC)",
    description: "Classe de démonstration — définition et règle à valider par le métier.",
    sortOrder: 20,
  },
  {
    code: "KC",
    label: "Caractéristique clé (KC)",
    description: "Classe de démonstration — définition et règle à valider par le métier.",
    sortOrder: 30,
  },
] as const;

export const DEFAULT_WORK_ELEMENT_CATEGORIES = [
  {
    code: "MAN",
    label: "Main-d'œuvre",
    description: "Personnes, compétences et qualifications affectées à l'étape.",
    sortOrder: 10,
  },
  {
    code: "MACHINE",
    label: "Machine / moyen",
    description: "Équipements, outillages et moyens utilisés à l'étape.",
    sortOrder: 20,
  },
  {
    code: "MATERIAL",
    label: "Matière",
    description: "Matières, composants et consommables entrants.",
    sortOrder: 30,
  },
  {
    code: "METHOD",
    label: "Méthode",
    description: "Instructions, réglages et paramètres de fabrication.",
    sortOrder: 40,
  },
] as const;

export const DEFAULT_APQP_DEMO_TEMPLATE = {
  code: "DEMO-GENERIC-5",
  name: "Modèle générique 5 phases — démo non normative",
  description:
    "Structure fictive à adapter à un modèle client autorisé ; aucun contenu AIAG, AS9145 ou client n'est fourni.",
  version: 1,
  phases: [
    {
      sequence: 1,
      name: "Phase 1",
      deliverableCode: "P1-D1",
      deliverableTitle: "Livrable démo — phase 1",
    },
    {
      sequence: 2,
      name: "Phase 2",
      deliverableCode: "P2-D1",
      deliverableTitle: "Livrable démo — phase 2",
    },
    {
      sequence: 3,
      name: "Phase 3",
      deliverableCode: "P3-D1",
      deliverableTitle: "Livrable démo — phase 3",
    },
    {
      sequence: 4,
      name: "Phase 4",
      deliverableCode: "P4-D1",
      deliverableTitle: "Livrable démo — phase 4",
    },
    {
      sequence: 5,
      name: "Phase 5",
      deliverableCode: "P5-D1",
      deliverableTitle: "Livrable démo — phase 5",
    },
  ],
} as const;

export const DEFAULT_APQP_RISK_PROFILE = {
  code: "DEMO-RISK-5",
  name: "Cotation risque 1–5 — démo non normative",
  version: 1,
  scaleMin: 1,
  scaleMax: 5,
  isDemo: true,
} as const;

export const DEFAULT_FMEA_RATING_PROFILE = {
  code: "DEMO-FMEA-10",
  name: "Échelle vierge S/O/D 1–10 — DÉMO — non normative",
  version: 1,
  scaleMin: 1,
  scaleMax: 10,
  isDemo: true,
} as const;

// Aucun critère S/O/D ni table AP fourni sans validation métier.
export const DEFAULT_FMEA_RATING_SCALES: readonly [] = [];
export const DEFAULT_FMEA_AP_RULES: readonly [] = [];

/**
 * 18 generic placeholders for the PPAP checklist. The element labels and their
 * source mapping are explicit demonstration data: they are not a validated
 * customer matrix and must be replaced before any normative use. Level rules
 * are deliberately not seeded — each tenant must configure its own matrix.
 */
export const DEFAULT_PPAP_DEMO_PROFILE = {
  code: "DEMO-PPAP-18",
  name: "Dossier PPAP 18 éléments — DÉMO non normative",
  version: 1,
  provenance:
    "DÉMO — éléments, sources et matrice non normatifs ; référentiel PPAP/client à fournir et valider.",
  elements: [
    {
      code: "design_records",
      label: "Dossiers de conception (démo)",
      sequence: 1,
      sourceKind: "product_revision",
    },
    {
      code: "engineering_change_documents",
      label: "Documents de modification (démo)",
      sequence: 2,
      sourceKind: "attachment",
      sourceSelector: "engineering_change",
    },
    {
      code: "customer_engineering_approval",
      label: "Approbation client (démo)",
      sequence: 3,
      sourceKind: "apqp_gate_review",
      sourceSelector: "1",
    },
    {
      code: "design_fmea",
      label: "DFMEA (démo)",
      sequence: 4,
      sourceKind: "fmea_dfmea",
    },
    {
      code: "process_flow_diagram",
      label: "Flux process (démo)",
      sequence: 5,
      sourceKind: "apqp_deliverable",
      sourceSelector: "P1-D1",
    },
    {
      code: "pfmea",
      label: "PFMEA (démo)",
      sequence: 6,
      sourceKind: "fmea_pfmea",
    },
    {
      code: "control_plan",
      label: "Plan de surveillance (démo)",
      sequence: 7,
      sourceKind: "control_plan",
    },
    {
      code: "msa_studies",
      label: "Études MSA (démo)",
      sequence: 8,
      sourceKind: "msa_study",
    },
    {
      code: "dimensional_results",
      label: "Résultats dimensionnels (démo)",
      sequence: 9,
      sourceKind: "attachment",
      sourceSelector: "dimensional_results",
    },
    {
      code: "material_performance_test_records",
      label: "Essais matière/performance (démo)",
      sequence: 10,
      sourceKind: "attachment",
      sourceSelector: "material_performance",
    },
    {
      code: "initial_process_studies",
      label: "Études process initiales (démo)",
      sequence: 11,
      sourceKind: "spc_capability",
    },
    {
      code: "qualified_laboratory_documentation",
      label: "Documentation laboratoire (démo)",
      sequence: 12,
      sourceKind: "attachment",
      sourceSelector: "laboratory",
    },
    {
      code: "sample_production_parts",
      label: "Pièces de production (démo)",
      sequence: 13,
      sourceKind: "attachment",
      sourceSelector: "sample_parts",
    },
    {
      code: "master_sample",
      label: "Échantillon maître (démo)",
      sequence: 14,
      sourceKind: "attachment",
      sourceSelector: "master_sample",
    },
    {
      code: "checking_aids",
      label: "Moyens de contrôle (démo)",
      sequence: 15,
      sourceKind: "attachment",
      sourceSelector: "checking_aids",
    },
    {
      code: "customer_specific_requirements",
      label: "Exigences client spécifiques (démo)",
      sequence: 16,
      sourceKind: "attachment",
      sourceSelector: "customer_requirements",
    },
    {
      code: "psw",
      label: "PSW applicatif (démo)",
      sequence: 17,
      sourceKind: "psw",
    },
    {
      code: "appearance_approval_report",
      label: "Approbation aspect (démo)",
      sequence: 18,
      sourceKind: "attachment",
      sourceSelector: "appearance_approval",
    },
  ],
} as const;

export const DEMO_CUSTOMER_SYMBOLS = [
  {
    code: "DEMO-SYM-1",
    label: "Symbole client démo 1",
    description: "Symbole fictif de démonstration — remplacer par le référentiel client validé.",
    sortOrder: 10,
  },
  {
    code: "DEMO-SYM-2",
    label: "Symbole client démo 2",
    description: "Symbole fictif de démonstration — remplacer par le référentiel client validé.",
    sortOrder: 20,
  },
] as const;
