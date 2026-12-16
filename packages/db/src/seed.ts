import { randomUUID } from "node:crypto";
import { hashPassword } from "@qualichain/auth";
import type { Role } from "@qualichain/domain";
import { and, asc, eq, inArray, isNull, or } from "drizzle-orm";
import { ensureApqpDemoTemplate } from "./apqp-template";
import { closeDatabase, getDatabase } from "./client";
import {
  DEFAULT_APQP_DEMO_TEMPLATE,
  DEFAULT_APQP_RISK_PROFILE,
  DEFAULT_CHARACTERISTIC_CLASSES,
  DEFAULT_FMEA_RATING_PROFILE,
  DEFAULT_WORK_ELEMENT_CATEGORIES,
  DEMO_CUSTOMER_SYMBOLS,
  DEMO_SECOND_TENANT_SLUG,
  DEMO_TENANT_SLUG,
} from "./demo";
import {
  apqpProjectTemplates,
  apqpTemplateDeliverables,
  apqpTemplatePhases,
  auditEvents,
  characteristicClasses,
  characteristicProcessLinks,
  characteristics,
  customerSymbols,
  fmeaRatingProfiles,
  memberships,
  processes,
  processSteps,
  productRevisions,
  products,
  projectDeliverables,
  projectPhases,
  projects,
  projectTeamMembers,
  riskRatingProfiles,
  sites,
  tenants,
  users,
  workElementCategories,
  workElements,
} from "./schema";

type TenantSeed = {
  slug: string;
  name: string;
  sites: Array<{ code: string; name: string }>;
};

const TENANT_SEEDS: TenantSeed[] = [
  {
    slug: DEMO_TENANT_SLUG,
    name: "RAMAQS Démo",
    sites: [{ code: "ATLAS", name: "Usine Atlas" }],
  },
  {
    slug: DEMO_SECOND_TENANT_SLUG,
    name: "Nova Aéro Démo",
    sites: [{ code: "ORION", name: "Site Orléans" }],
  },
];

const USER_SEEDS: Array<{ email: string; displayName: string }> = [
  { email: "admin@demo.qualichain.local", displayName: "Amina Admin" },
  { email: "chef@demo.qualichain.local", displayName: "Karim Chef de projet" },
  { email: "qualite@demo.qualichain.local", displayName: "Salma Qualité" },
  { email: "methodes@demo.qualichain.local", displayName: "Yassine Méthodes" },
  { email: "operateur@demo.qualichain.local", displayName: "Hind Opératrice" },
  { email: "atelier@demo.qualichain.local", displayName: "Omar Responsable atelier" },
  { email: "auditeur@demo.qualichain.local", displayName: "Nadia Auditrice" },
  { email: "consultant@demo.qualichain.local", displayName: "Consultant Démo" },
  { email: "auditeur.nova@demo.qualichain.local", displayName: "Nora Auditrice Nova" },
];

const MEMBERSHIP_SEEDS: Array<{
  email: string;
  tenantSlug: string;
  role: Role;
  siteCode: string | null;
}> = [
  {
    email: "admin@demo.qualichain.local",
    tenantSlug: DEMO_TENANT_SLUG,
    role: "admin_client",
    siteCode: null,
  },
  {
    email: "chef@demo.qualichain.local",
    tenantSlug: DEMO_TENANT_SLUG,
    role: "project_manager",
    siteCode: "ATLAS",
  },
  {
    email: "qualite@demo.qualichain.local",
    tenantSlug: DEMO_TENANT_SLUG,
    role: "quality_engineer",
    siteCode: "ATLAS",
  },
  {
    email: "methodes@demo.qualichain.local",
    tenantSlug: DEMO_TENANT_SLUG,
    role: "methods",
    siteCode: "ATLAS",
  },
  {
    email: "operateur@demo.qualichain.local",
    tenantSlug: DEMO_TENANT_SLUG,
    role: "operator",
    siteCode: "ATLAS",
  },
  {
    email: "atelier@demo.qualichain.local",
    tenantSlug: DEMO_TENANT_SLUG,
    role: "workshop_manager",
    siteCode: "ATLAS",
  },
  {
    email: "auditeur@demo.qualichain.local",
    tenantSlug: DEMO_TENANT_SLUG,
    role: "auditor",
    siteCode: "ATLAS",
  },
  {
    email: "consultant@demo.qualichain.local",
    tenantSlug: DEMO_TENANT_SLUG,
    role: "consultant",
    siteCode: null,
  },
  {
    email: "consultant@demo.qualichain.local",
    tenantSlug: DEMO_SECOND_TENANT_SLUG,
    role: "consultant",
    siteCode: null,
  },
  {
    email: "auditeur.nova@demo.qualichain.local",
    tenantSlug: DEMO_SECOND_TENANT_SLUG,
    role: "auditor",
    siteCode: "ORION",
  },
];

type ReferenceSeed = {
  tenantSlug: string;
  project: { code: string; name: string; siteCode: string | null };
  product: { code: string; name: string; description: string };
  revision: { revision: string; label: string };
  process: { code: string; name: string; siteCode: string | null };
  steps: Array<{
    sequence: number;
    code: string;
    name: string;
    description: string;
    elements: Array<{ categoryCode: string; name: string; description: string }>;
  }>;
  characteristics: Array<{
    code: string;
    name: string;
    description: string;
    unit: string;
    nominalValue: number;
    lowerLimit: number;
    upperLimit: number;
    classCode: string;
    symbolCode: string | null;
    stepCodes: string[];
  }>;
};

const REFERENCE_SEEDS: ReferenceSeed[] = [
  {
    tenantSlug: DEMO_TENANT_SLUG,
    project: { code: "PRJ-2027", name: "Projet fil rouge 2027", siteCode: "ATLAS" },
    product: {
      code: "DEMO-001",
      name: "Support usiné DEMO-001",
      description: "Produit de démonstration — aucune valeur normative.",
    },
    revision: { revision: "A", label: "Révision de démonstration" },
    process: { code: "PROC-10", name: "Usinage et contrôle", siteCode: "ATLAS" },
    steps: [
      {
        sequence: 10,
        code: "OP10",
        name: "Réception matière",
        description: "Réception et identification du lot de matière.",
        elements: [
          {
            categoryCode: "MATERIAL",
            name: "Barre aluminium DEMO",
            description: "Matière fictive de démonstration.",
          },
          {
            categoryCode: "MAN",
            name: "Magasinier DEMO",
            description: "Compétence de démonstration.",
          },
        ],
      },
      {
        sequence: 20,
        code: "OP20",
        name: "Usinage",
        description: "Usinage du diamètre extérieur.",
        elements: [
          {
            categoryCode: "MACHINE",
            name: "Centre d'usinage DEMO",
            description: "Moyen fictif de démonstration.",
          },
          {
            categoryCode: "METHOD",
            name: "Gamme d'usinage DEMO",
            description: "Instruction fictive de démonstration.",
          },
          {
            categoryCode: "MAN",
            name: "Opérateur qualifié DEMO",
            description: "Qualification fictive de démonstration.",
          },
        ],
      },
      {
        sequence: 30,
        code: "OP30",
        name: "Contrôle final",
        description: "Contrôle dimensionnel et dureté.",
        elements: [
          {
            categoryCode: "MACHINE",
            name: "Pied à coulisse DEMO",
            description: "Moyen de mesure fictif de démonstration.",
          },
          {
            categoryCode: "METHOD",
            name: "Plan de contrôle DEMO",
            description: "Méthode fictive de démonstration.",
          },
        ],
      },
      {
        sequence: 40,
        code: "OP40",
        name: "Marquage et conditionnement",
        description: "Marquage d'identification et emballage.",
        elements: [
          {
            categoryCode: "METHOD",
            name: "Instruction de marquage DEMO",
            description: "Instruction fictive de démonstration.",
          },
        ],
      },
    ],
    characteristics: [
      {
        code: "CC-001",
        name: "Diamètre extérieur",
        description: "Caractéristique critique de démonstration.",
        unit: "mm",
        nominalValue: 25,
        lowerLimit: 24.9,
        upperLimit: 25.1,
        classCode: "CC",
        symbolCode: "DEMO-SYM-1",
        stepCodes: ["OP20", "OP30"],
      },
      {
        code: "SC-001",
        name: "Dureté",
        description: "Caractéristique significative de démonstration.",
        unit: "HRC",
        nominalValue: 45,
        lowerLimit: 42,
        upperLimit: 48,
        classCode: "SC",
        symbolCode: "DEMO-SYM-2",
        stepCodes: ["OP30"],
      },
      {
        code: "KC-001",
        name: "Profondeur de marquage",
        description: "Caractéristique clé de démonstration.",
        unit: "mm",
        nominalValue: 0.2,
        lowerLimit: 0.1,
        upperLimit: 0.3,
        classCode: "KC",
        symbolCode: null,
        stepCodes: ["OP40"],
      },
    ],
  },
  {
    tenantSlug: DEMO_SECOND_TENANT_SLUG,
    project: { code: "PRJ-NOVA", name: "Projet Nova démonstration", siteCode: "ORION" },
    product: {
      code: "NOVA-001",
      name: "Bracket aéronautique NOVA-001",
      description: "Produit de démonstration du second tenant.",
    },
    revision: { revision: "A", label: "Révision de démonstration Nova" },
    process: { code: "PROC-NOVA", name: "Assemblage et contrôle", siteCode: "ORION" },
    steps: [
      {
        sequence: 10,
        code: "OP10",
        name: "Assemblage",
        description: "Assemblage de démonstration.",
        elements: [
          {
            categoryCode: "MACHINE",
            name: "Poste d'assemblage DEMO",
            description: "Moyen fictif de démonstration.",
          },
          {
            categoryCode: "MAN",
            name: "Opérateur assemblage DEMO",
            description: "Compétence fictive de démonstration.",
          },
        ],
      },
      {
        sequence: 20,
        code: "OP20",
        name: "Contrôle dimensionnel",
        description: "Contrôle de démonstration.",
        elements: [
          {
            categoryCode: "METHOD",
            name: "Instruction de contrôle DEMO",
            description: "Instruction fictive de démonstration.",
          },
        ],
      },
    ],
    characteristics: [
      {
        code: "NOVA-CC-001",
        name: "Entraxe de fixation",
        description: "Caractéristique critique de démonstration Nova.",
        unit: "mm",
        nominalValue: 40,
        lowerLimit: 39.8,
        upperLimit: 40.2,
        classCode: "CC",
        symbolCode: "DEMO-SYM-1",
        stepCodes: ["OP20"],
      },
    ],
  },
];

try {
  process.loadEnvFile?.();
} catch {
  // .env is optional for local development.
}

if (
  process.env.NODE_ENV === "production" ||
  process.env.QUALICHAIN_DB === "postgres" ||
  process.env.DATABASE_URL
) {
  throw new Error("The demonstration seed is restricted to local development.");
}

const { db } = await getDatabase();
const demoPassword = process.env.DEMO_PASSWORD;
const existingDemoUsers = await db
  .select({ email: users.email })
  .from(users)
  .where(
    inArray(
      users.email,
      USER_SEEDS.map(({ email }) => email),
    ),
  );
const needsDemoPassword = existingDemoUsers.length < USER_SEEDS.length;
if (
  needsDemoPassword &&
  (!demoPassword || demoPassword.length < 8 || Buffer.byteLength(demoPassword, "utf8") > 72)
) {
  await closeDatabase();
  throw new Error(
    "Set DEMO_PASSWORD (at least 8 characters and at most 72 UTF-8 bytes) before creating demo accounts.",
  );
}
const passwordHash = needsDemoPassword && demoPassword ? await hashPassword(demoPassword) : null;
let created = 0;

const tenantIds = new Map<string, string>();
const siteIds = new Map<string, string>();
const userIds = new Map<string, string>();

async function ensureRiskRatingProfile(tenantId: string): Promise<void> {
  const [existing] = await db
    .select({ id: riskRatingProfiles.id })
    .from(riskRatingProfiles)
    .where(
      and(
        eq(riskRatingProfiles.tenantId, tenantId),
        eq(riskRatingProfiles.code, DEFAULT_APQP_RISK_PROFILE.code),
        eq(riskRatingProfiles.version, DEFAULT_APQP_RISK_PROFILE.version),
      ),
    )
    .limit(1);
  if (existing) {
    return;
  }
  await db.insert(riskRatingProfiles).values({
    id: randomUUID(),
    tenantId,
    code: DEFAULT_APQP_RISK_PROFILE.code,
    name: DEFAULT_APQP_RISK_PROFILE.name,
    version: DEFAULT_APQP_RISK_PROFILE.version,
    scaleMin: DEFAULT_APQP_RISK_PROFILE.scaleMin,
    scaleMax: DEFAULT_APQP_RISK_PROFILE.scaleMax,
    isDefault: true,
    isDemo: DEFAULT_APQP_RISK_PROFILE.isDemo,
  });
  created += 1;
}

async function ensureFmeaRatingProfile(tenantId: string): Promise<void> {
  const [existing] = await db
    .select({ id: fmeaRatingProfiles.id })
    .from(fmeaRatingProfiles)
    .where(
      and(
        eq(fmeaRatingProfiles.tenantId, tenantId),
        eq(fmeaRatingProfiles.code, DEFAULT_FMEA_RATING_PROFILE.code),
        eq(fmeaRatingProfiles.version, DEFAULT_FMEA_RATING_PROFILE.version),
      ),
    )
    .limit(1);
  if (existing) {
    return;
  }
  const profileId = randomUUID();
  await db.insert(fmeaRatingProfiles).values({
    id: profileId,
    tenantId,
    code: DEFAULT_FMEA_RATING_PROFILE.code,
    name: DEFAULT_FMEA_RATING_PROFILE.name,
    version: DEFAULT_FMEA_RATING_PROFILE.version,
    scaleMin: DEFAULT_FMEA_RATING_PROFILE.scaleMin,
    scaleMax: DEFAULT_FMEA_RATING_PROFILE.scaleMax,
    isDefault: true,
    isDemo: DEFAULT_FMEA_RATING_PROFILE.isDemo,
  });
  created += 1;
}

async function ensureReferenceCatalog(tenantId: string): Promise<void> {
  for (const item of DEFAULT_CHARACTERISTIC_CLASSES) {
    const existing = (
      await db
        .select({ id: characteristicClasses.id })
        .from(characteristicClasses)
        .where(
          and(
            eq(characteristicClasses.tenantId, tenantId),
            eq(characteristicClasses.code, item.code),
          ),
        )
        .limit(1)
    )[0];
    if (existing) {
      continue;
    }
    await db.insert(characteristicClasses).values({
      id: randomUUID(),
      tenantId,
      code: item.code,
      label: item.label,
      description: item.description,
      sortOrder: item.sortOrder,
    });
    created += 1;
  }

  for (const item of DEFAULT_WORK_ELEMENT_CATEGORIES) {
    const existing = (
      await db
        .select({ id: workElementCategories.id })
        .from(workElementCategories)
        .where(
          and(
            eq(workElementCategories.tenantId, tenantId),
            eq(workElementCategories.code, item.code),
          ),
        )
        .limit(1)
    )[0];
    if (existing) {
      continue;
    }
    await db.insert(workElementCategories).values({
      id: randomUUID(),
      tenantId,
      code: item.code,
      label: item.label,
      description: item.description,
      sortOrder: item.sortOrder,
    });
    created += 1;
  }

  for (const item of DEMO_CUSTOMER_SYMBOLS) {
    const existing = (
      await db
        .select({ id: customerSymbols.id })
        .from(customerSymbols)
        .where(and(eq(customerSymbols.tenantId, tenantId), eq(customerSymbols.code, item.code)))
        .limit(1)
    )[0];
    if (existing) {
      continue;
    }
    await db.insert(customerSymbols).values({
      id: randomUUID(),
      tenantId,
      code: item.code,
      label: item.label,
      description: item.description,
      sortOrder: item.sortOrder,
    });
    created += 1;
  }
  created += await ensureApqpDemoTemplate(db, tenantId);
}

async function ensureProject(
  tenantId: string,
  siteId: string | null,
  seed: ReferenceSeed["project"],
): Promise<string> {
  const existing = (
    await db
      .select({ id: projects.id })
      .from(projects)
      .where(and(eq(projects.tenantId, tenantId), eq(projects.code, seed.code)))
      .limit(1)
  )[0];
  if (existing) {
    return existing.id;
  }
  const inserted = await db
    .insert(projects)
    .values({
      id: randomUUID(),
      tenantId,
      siteId,
      code: seed.code,
      name: seed.name,
    })
    .returning({ id: projects.id });
  created += 1;
  const project = inserted[0];
  if (!project) {
    throw new Error(`Unable to create demo project ${seed.code}`);
  }
  return project.id;
}

async function ensureProduct(tenantId: string, seed: ReferenceSeed["product"]): Promise<string> {
  const existing = (
    await db
      .select({ id: products.id })
      .from(products)
      .where(and(eq(products.tenantId, tenantId), eq(products.code, seed.code)))
      .limit(1)
  )[0];
  if (existing) {
    return existing.id;
  }
  const inserted = await db
    .insert(products)
    .values({
      id: randomUUID(),
      tenantId,
      code: seed.code,
      name: seed.name,
      description: seed.description,
    })
    .returning({ id: products.id });
  created += 1;
  const product = inserted[0];
  if (!product) {
    throw new Error(`Unable to create demo product ${seed.code}`);
  }
  return product.id;
}

async function ensureRevision(
  tenantId: string,
  productId: string,
  projectId: string,
  siteId: string | null,
  seed: ReferenceSeed["revision"],
): Promise<string> {
  const existing = (
    await db
      .select({ id: productRevisions.id })
      .from(productRevisions)
      .where(
        and(
          eq(productRevisions.productId, productId),
          eq(productRevisions.revision, seed.revision),
        ),
      )
      .limit(1)
  )[0];
  if (existing) {
    return existing.id;
  }
  const inserted = await db
    .insert(productRevisions)
    .values({
      id: randomUUID(),
      tenantId,
      productId,
      projectId,
      siteId,
      revision: seed.revision,
      label: seed.label,
      status: "draft",
    })
    .returning({ id: productRevisions.id });
  created += 1;
  const revision = inserted[0];
  if (!revision) {
    throw new Error(`Unable to create demo revision ${seed.revision}`);
  }
  return revision.id;
}

async function ensureProcess(
  tenantId: string,
  revisionId: string,
  siteId: string | null,
  seed: ReferenceSeed["process"],
): Promise<string> {
  const existing = (
    await db
      .select({ id: processes.id })
      .from(processes)
      .where(and(eq(processes.productRevisionId, revisionId), eq(processes.code, seed.code)))
      .limit(1)
  )[0];
  if (existing) {
    return existing.id;
  }
  const inserted = await db
    .insert(processes)
    .values({
      id: randomUUID(),
      tenantId,
      productRevisionId: revisionId,
      siteId,
      code: seed.code,
      name: seed.name,
    })
    .returning({ id: processes.id });
  created += 1;
  const process = inserted[0];
  if (!process) {
    throw new Error(`Unable to create demo process ${seed.code}`);
  }
  return process.id;
}

async function ensureStep(
  tenantId: string,
  processId: string,
  seed: ReferenceSeed["steps"][number],
): Promise<string> {
  const existing = (
    await db
      .select({ id: processSteps.id })
      .from(processSteps)
      .where(and(eq(processSteps.processId, processId), eq(processSteps.code, seed.code)))
      .limit(1)
  )[0];
  if (existing) {
    return existing.id;
  }
  const inserted = await db
    .insert(processSteps)
    .values({
      id: randomUUID(),
      tenantId,
      processId,
      sequence: seed.sequence,
      code: seed.code,
      name: seed.name,
      description: seed.description,
    })
    .returning({ id: processSteps.id });
  created += 1;
  const step = inserted[0];
  if (!step) {
    throw new Error(`Unable to create demo step ${seed.code}`);
  }
  return step.id;
}

async function ensureElement(
  tenantId: string,
  stepId: string,
  categoryId: string,
  seed: ReferenceSeed["steps"][number]["elements"][number],
): Promise<void> {
  const existing = (
    await db
      .select({ id: workElements.id })
      .from(workElements)
      .where(
        and(
          eq(workElements.processStepId, stepId),
          eq(workElements.categoryId, categoryId),
          eq(workElements.name, seed.name),
        ),
      )
      .limit(1)
  )[0];
  if (existing) {
    return;
  }
  await db.insert(workElements).values({
    id: randomUUID(),
    tenantId,
    processStepId: stepId,
    categoryId,
    name: seed.name,
    description: seed.description,
  });
  created += 1;
}

async function ensureCharacteristic(
  tenantId: string,
  revisionId: string,
  classId: string,
  symbolId: string | null,
  seed: ReferenceSeed["characteristics"][number],
): Promise<string> {
  const existing = (
    await db
      .select({ id: characteristics.id })
      .from(characteristics)
      .where(and(eq(characteristics.tenantId, tenantId), eq(characteristics.code, seed.code)))
      .limit(1)
  )[0];
  if (existing) {
    return existing.id;
  }
  const inserted = await db
    .insert(characteristics)
    .values({
      id: randomUUID(),
      tenantId,
      productRevisionId: revisionId,
      classId,
      customerSymbolId: symbolId,
      code: seed.code,
      name: seed.name,
      description: seed.description,
      unit: seed.unit,
      nominalValue: seed.nominalValue,
      lowerLimit: seed.lowerLimit,
      upperLimit: seed.upperLimit,
    })
    .returning({ id: characteristics.id });
  created += 1;
  const characteristic = inserted[0];
  if (!characteristic) {
    throw new Error(`Unable to create demo characteristic ${seed.code}`);
  }
  return characteristic.id;
}

async function ensureCharacteristicLink(
  tenantId: string,
  characteristicId: string,
  stepId: string,
): Promise<void> {
  const existing = (
    await db
      .select({ id: characteristicProcessLinks.id })
      .from(characteristicProcessLinks)
      .where(
        and(
          eq(characteristicProcessLinks.characteristicId, characteristicId),
          eq(characteristicProcessLinks.processStepId, stepId),
        ),
      )
      .limit(1)
  )[0];
  if (existing) {
    return;
  }
  await db.insert(characteristicProcessLinks).values({
    id: randomUUID(),
    tenantId,
    characteristicId,
    processStepId: stepId,
  });
  created += 1;
}

async function ensureApqpDemoProject(
  tenantId: string,
  projectId: string,
  siteId: string | null,
): Promise<void> {
  const [project] = await db
    .select({
      id: projects.id,
      apqpTemplateId: projects.apqpTemplateId,
      ownerUserId: projects.ownerUserId,
    })
    .from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.tenantId, tenantId)))
    .limit(1);
  if (!project) {
    throw new Error(`Missing APQP demo project ${projectId}`);
  }
  if (project.apqpTemplateId) {
    return;
  }

  const [template] = await db
    .select({ id: apqpProjectTemplates.id })
    .from(apqpProjectTemplates)
    .where(
      and(
        eq(apqpProjectTemplates.tenantId, tenantId),
        eq(apqpProjectTemplates.code, DEFAULT_APQP_DEMO_TEMPLATE.code),
        eq(apqpProjectTemplates.version, DEFAULT_APQP_DEMO_TEMPLATE.version),
      ),
    )
    .limit(1);
  if (!template) {
    return;
  }

  const team = await db
    .select({ id: memberships.id, userId: memberships.userId, role: memberships.role })
    .from(memberships)
    .where(
      and(
        eq(memberships.tenantId, tenantId),
        or(
          isNull(memberships.siteId),
          siteId ? eq(memberships.siteId, siteId) : isNull(memberships.siteId),
        ),
        inArray(memberships.role, [
          "admin_client",
          "project_manager",
          "quality_engineer",
          "methods",
        ]),
      ),
    );
  const owner = team.find((member) => member.role === "project_manager");
  await db
    .update(projects)
    .set({ apqpTemplateId: template.id, ownerUserId: project.ownerUserId ?? owner?.userId ?? null })
    .where(eq(projects.id, project.id));

  for (const member of team) {
    const [existingMember] = await db
      .select({ id: projectTeamMembers.id })
      .from(projectTeamMembers)
      .where(
        and(
          eq(projectTeamMembers.tenantId, tenantId),
          eq(projectTeamMembers.projectId, project.id),
          eq(projectTeamMembers.membershipId, member.id),
        ),
      )
      .limit(1);
    if (!existingMember) {
      await db.insert(projectTeamMembers).values({
        id: randomUUID(),
        tenantId,
        projectId: project.id,
        membershipId: member.id,
      });
      created += 1;
    }
  }

  const templatePhases = await db
    .select({
      id: apqpTemplatePhases.id,
      sequence: apqpTemplatePhases.sequence,
      name: apqpTemplatePhases.name,
    })
    .from(apqpTemplatePhases)
    .where(
      and(
        eq(apqpTemplatePhases.tenantId, tenantId),
        eq(apqpTemplatePhases.templateId, template.id),
      ),
    )
    .orderBy(asc(apqpTemplatePhases.sequence));
  for (const templatePhase of templatePhases) {
    const [existingPhase] = await db
      .select({ id: projectPhases.id })
      .from(projectPhases)
      .where(
        and(
          eq(projectPhases.tenantId, tenantId),
          eq(projectPhases.projectId, project.id),
          eq(projectPhases.sequence, templatePhase.sequence),
        ),
      )
      .limit(1);
    let phaseId = existingPhase?.id;
    if (!phaseId) {
      phaseId = randomUUID();
      await db.insert(projectPhases).values({
        id: phaseId,
        tenantId,
        projectId: project.id,
        templatePhaseId: templatePhase.id,
        sequence: templatePhase.sequence,
        name: templatePhase.name,
        status: templatePhase.sequence === 1 ? "in_progress" : "planned",
      });
      created += 1;
    }

    const templateDeliverables = await db
      .select({
        id: apqpTemplateDeliverables.id,
        code: apqpTemplateDeliverables.code,
        title: apqpTemplateDeliverables.title,
        description: apqpTemplateDeliverables.description,
      })
      .from(apqpTemplateDeliverables)
      .where(
        and(
          eq(apqpTemplateDeliverables.tenantId, tenantId),
          eq(apqpTemplateDeliverables.templatePhaseId, templatePhase.id),
        ),
      );
    for (const deliverable of templateDeliverables) {
      const [existingDeliverable] = await db
        .select({ id: projectDeliverables.id })
        .from(projectDeliverables)
        .where(
          and(
            eq(projectDeliverables.tenantId, tenantId),
            eq(projectDeliverables.projectId, project.id),
            eq(projectDeliverables.code, deliverable.code),
          ),
        )
        .limit(1);
      if (!existingDeliverable) {
        await db.insert(projectDeliverables).values({
          id: randomUUID(),
          tenantId,
          projectId: project.id,
          phaseId,
          templateDeliverableId: deliverable.id,
          code: deliverable.code,
          title: deliverable.title,
          description: deliverable.description,
        });
        created += 1;
      }
    }
  }
}

async function seedReference(seed: ReferenceSeed): Promise<void> {
  const tenantId = tenantIds.get(seed.tenantSlug);
  if (!tenantId) {
    throw new Error(`Missing demo tenant ${seed.tenantSlug}`);
  }
  const siteId = seed.project.siteCode
    ? siteIds.get(`${seed.tenantSlug}:${seed.project.siteCode}`)
    : null;
  if (seed.project.siteCode && !siteId) {
    throw new Error(`Missing demo site ${seed.project.siteCode}`);
  }

  await ensureReferenceCatalog(tenantId);
  await ensureRiskRatingProfile(tenantId);
  await ensureFmeaRatingProfile(tenantId);
  const projectId = await ensureProject(tenantId, siteId ?? null, seed.project);
  await ensureApqpDemoProject(tenantId, projectId, siteId ?? null);
  const productId = await ensureProduct(tenantId, seed.product);
  const revisionId = await ensureRevision(
    tenantId,
    productId,
    projectId,
    siteId ?? null,
    seed.revision,
  );
  const revisionSiteId = seed.process.siteCode
    ? siteIds.get(`${seed.tenantSlug}:${seed.process.siteCode}`)
    : siteId;
  if (seed.process.siteCode && !revisionSiteId) {
    throw new Error(`Missing demo site ${seed.process.siteCode}`);
  }
  const processId = await ensureProcess(tenantId, revisionId, revisionSiteId ?? null, seed.process);

  const categoryRows = await db
    .select({ id: workElementCategories.id, code: workElementCategories.code })
    .from(workElementCategories)
    .where(eq(workElementCategories.tenantId, tenantId));
  const categoryIds = new Map(categoryRows.map((row) => [row.code, row.id]));
  const classRows = await db
    .select({ id: characteristicClasses.id, code: characteristicClasses.code })
    .from(characteristicClasses)
    .where(eq(characteristicClasses.tenantId, tenantId));
  const classIds = new Map(classRows.map((row) => [row.code, row.id]));
  const symbolRows = await db
    .select({ id: customerSymbols.id, code: customerSymbols.code })
    .from(customerSymbols)
    .where(eq(customerSymbols.tenantId, tenantId));
  const symbolIds = new Map(symbolRows.map((row) => [row.code, row.id]));

  const stepIds = new Map<string, string>();
  for (const stepSeed of seed.steps) {
    const stepId = await ensureStep(tenantId, processId, stepSeed);
    stepIds.set(stepSeed.code, stepId);
    for (const elementSeed of stepSeed.elements) {
      const categoryId = categoryIds.get(elementSeed.categoryCode);
      if (!categoryId) {
        throw new Error(`Missing demo work element category ${elementSeed.categoryCode}`);
      }
      await ensureElement(tenantId, stepId, categoryId, elementSeed);
    }
  }

  for (const characteristicSeed of seed.characteristics) {
    const classId = classIds.get(characteristicSeed.classCode);
    if (!classId) {
      throw new Error(`Missing demo characteristic class ${characteristicSeed.classCode}`);
    }
    const symbolId = characteristicSeed.symbolCode
      ? symbolIds.get(characteristicSeed.symbolCode)
      : null;
    if (characteristicSeed.symbolCode && !symbolId) {
      throw new Error(`Missing demo customer symbol ${characteristicSeed.symbolCode}`);
    }
    const characteristicId = await ensureCharacteristic(
      tenantId,
      revisionId,
      classId,
      symbolId ?? null,
      characteristicSeed,
    );
    for (const stepCode of characteristicSeed.stepCodes) {
      const stepId = stepIds.get(stepCode);
      if (!stepId) {
        throw new Error(`Missing demo process step ${stepCode}`);
      }
      await ensureCharacteristicLink(tenantId, characteristicId, stepId);
    }
  }
}

for (const seed of TENANT_SEEDS) {
  let tenant = (await db.select().from(tenants).where(eq(tenants.slug, seed.slug)).limit(1))[0];

  if (!tenant) {
    tenant = (
      await db
        .insert(tenants)
        .values({ id: randomUUID(), name: seed.name, slug: seed.slug })
        .returning()
    )[0];
    created += 1;
  }

  if (!tenant) {
    throw new Error(`Unable to create demo tenant ${seed.slug}`);
  }
  tenantIds.set(seed.slug, tenant.id);

  for (const siteSeed of seed.sites) {
    let site = (await db.select().from(sites).where(eq(sites.tenantId, tenant.id)).limit(50)).find(
      (candidate) => candidate.code === siteSeed.code,
    );

    if (!site) {
      site = (
        await db
          .insert(sites)
          .values({
            id: randomUUID(),
            tenantId: tenant.id,
            code: siteSeed.code,
            name: siteSeed.name,
          })
          .returning()
      )[0];
      created += 1;
    }

    if (!site) {
      throw new Error(`Unable to create demo site ${siteSeed.code}`);
    }
    siteIds.set(`${seed.slug}:${siteSeed.code}`, site.id);
  }
}

for (const seed of USER_SEEDS) {
  let user = (await db.select().from(users).where(eq(users.email, seed.email)).limit(1))[0];

  if (!user) {
    if (!passwordHash)
      throw new Error("The demo users changed during seeding. Run the seed again.");
    user = (
      await db
        .insert(users)
        .values({
          id: randomUUID(),
          email: seed.email,
          displayName: seed.displayName,
          passwordHash,
          isDemo: true,
          locale: "fr",
        })
        .returning()
    )[0];
    created += 1;
  }

  if (!user) {
    throw new Error(`Unable to create demo user ${seed.email}`);
  }
  userIds.set(seed.email, user.id);
}

for (const seed of MEMBERSHIP_SEEDS) {
  const userId = userIds.get(seed.email);
  const tenantId = tenantIds.get(seed.tenantSlug);
  if (!userId || !tenantId) {
    throw new Error(`Missing demo reference for ${seed.email}`);
  }

  const siteId = seed.siteCode ? siteIds.get(`${seed.tenantSlug}:${seed.siteCode}`) : null;
  if (seed.siteCode && !siteId) {
    throw new Error(`Missing demo site ${seed.siteCode}`);
  }

  const inserted = await db
    .insert(memberships)
    .values({
      id: randomUUID(),
      userId,
      tenantId,
      siteId: siteId ?? null,
      role: seed.role,
    })
    .onConflictDoNothing()
    .returning({ id: memberships.id });

  created += inserted.length;
}

for (const seed of REFERENCE_SEEDS) {
  await seedReference(seed);
}

if (created > 0) {
  for (const [slug, tenantId] of tenantIds) {
    await db.insert(auditEvents).values({
      id: randomUUID(),
      tenantId,
      actorUserId: null,
      action: "demo.seed",
      entityType: "tenant",
      entityId: tenantId,
      metadata: {
        slug,
        users: USER_SEEDS.length,
        memberships: MEMBERSHIP_SEEDS.filter((item) => item.tenantSlug === slug).length,
      },
    });
  }
}

console.log(`Demo tenants: ${TENANT_SEEDS.map((tenant) => tenant.name).join(", ")}`);
console.log(`Demo users: ${USER_SEEDS.length}`);
console.log(`Created records this run: ${created}`);

await closeDatabase();
