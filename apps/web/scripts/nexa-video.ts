import { randomUUID } from "node:crypto";
import type { Database } from "@qualichain/db";
import {
  memberships,
  products,
  projectDeliverables,
  projectPhases,
  projects,
  projectTeamMembers,
  tenantRoles,
} from "@qualichain/db/schema";
import type { Role } from "@qualichain/domain";
import { and, asc, eq } from "drizzle-orm";
import { type PDFDocument, rgb } from "pdf-lib";
import {
  changeProjectDeliverableDependency,
  initializeProjectFromTemplate,
  recordProjectGateReview,
  setProjectPhaseStatus,
  updateProjectDeliverable,
  updateProjectPhaseSchedule,
} from "../src/server/apqp-services";
import { saveApqpTemplate } from "../src/server/apqp-template-services";
import {
  createIndustrialFamily,
  linkIndustrialArticleReference,
  saveIndustrialArticleDetails,
  saveIndustrialParty,
} from "../src/server/industrial-catalogue";
import {
  addIndustrialOperationUse,
  createIndustrialLocation,
  createIndustrialRouting,
  getIndustrialRouting,
  saveIndustrialRoutingOperation,
  sealIndustrialRouting,
} from "../src/server/industrial-routing";
import { decideIndustrialTask, saveIndustrialTask } from "../src/server/industrial-work";
import { assignScopedProjectRole, saveTenantRole } from "../src/server/organization-governance";
import {
  approveProductRevision,
  submitProductRevisionForReview,
} from "../src/server/product-revision-workflow";
import {
  createCharacteristic,
  createProcess,
  createProcessStep,
  createProduct,
  createProductRevision,
  createWorkElement,
  createWorkElementCategory,
  linkCharacteristicToStep,
} from "../src/server/reference-services";
import type { Actor, DbExecutor } from "../src/server/services";
import { createProductionRecipeChain } from "./chantier-02-08-parcours";

const date = (offset: number) =>
  new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
export async function createVideoTemplate(db: DbExecutor, admin: Actor) {
  const phases = [
    ["Cadrage", "Analyse des exigences client", "Revue de faisabilité"],
    ["Conception produit", "Plan coté du faisceau", "Nomenclature préliminaire"],
    ["Industrialisation", "AMDEC du sertissage", "Gamme et moyens de contrôle"],
    ["Validation pilote", "Étude du moyen de mesure", "Validation du lot pilote"],
    ["Lancement série", "Revue du dossier PPAP", "Bilan de montée en cadence"],
  ].map(([name, ...titles], i) => ({
    name,
    deliverables: titles.map((title, j) => ({ title, code: `L${i + 1}-${j + 1}` })),
  }));
  return (
    await saveApqpTemplate(db, admin, {
      code: "NX-APQP",
      version: 1,
      name: "Industrialisation des faisceaux",
      description: "Modèle interne fictif",
      phases,
    })
  ).id;
}
export function drawHarness(pdf: PDFDocument) {
  const page = pdf.getPage(0);
  const ink = rgb(0.06, 0.17, 0.28);
  const teal = rgb(0.02, 0.49, 0.46);
  page.drawRectangle({ x: 34, y: 42, width: 527, height: 755, borderWidth: 1, borderColor: ink });
  page.drawText("FAISCEAU DE PORTE AVANT   /   DETAIL DU SERTISSAGE", {
    x: 62,
    y: 724,
    size: 13,
    color: ink,
  });
  for (let i = 0; i < 9; i++) {
    page.drawLine({
      start: { x: 75, y: 620 + i * 4 },
      end: { x: 337, y: 620 + i * 4 },
      thickness: 2,
      color: teal,
    });
  }
  page.drawRectangle({ x: 202, y: 606, width: 160, height: 60, borderWidth: 3, borderColor: ink });
  page.drawRectangle({ x: 361, y: 625, width: 122, height: 20, borderWidth: 2, borderColor: ink });
  page.drawLine({ start: { x: 284, y: 606 }, end: { x: 325, y: 534 }, color: ink });
  page.drawText("01   H = 2,00 +/- 0,10 mm", { x: 300, y: 513, size: 13, color: ink });
  page.drawText("Coupe A-A    /    9 brins", { x: 69, y: 449, size: 12, color: ink });
  page.drawCircle({ x: 167, y: 320, size: 76, borderColor: ink, borderWidth: 3 });
  for (let i = 0; i < 9; i++)
    page.drawCircle({
      x: 127 + (i % 3) * 40,
      y: 280 + Math.floor(i / 3) * 40,
      size: 18,
      color: teal,
    });
  page.drawText("Zone de mesure", { x: 310, y: 339, size: 16, color: ink });
  page.drawText("Poste NX-ST   /   Micromètre NX-INS", { x: 310, y: 311, size: 11, color: ink });
  page.drawText(
    "NEXA   /   Document fictif   /   Hors fabrication                     NX-CAB   A   01",
    { x: 57, y: 79, size: 11, color: ink },
  );
}
export async function addProcess(
  db: DbExecutor,
  a: Actor,
  rev: string,
  siteId: string,
  dim: string,
  classId: string,
  unitId: string,
) {
  const proc = await createProcess(db, a, {
    siteId,
    productRevisionId: rev,
    code: "PR-10",
    name: "Préparation et sertissage",
  });
  const spec = await createCharacteristic(db, a, {
    productRevisionId: rev,
    classId,
    code: "DEN-04",
    name: "Longueur de dénudage",
    kind: "process",
    nominalValue: 4,
    specificationMode: "symmetric",
    upperDeviation: 0.15,
    unitId,
  });
  const cats = await Promise.all(
    ["Main-d’œuvre", "Machine", "Matière", "Méthode"].map((label, i) =>
      createWorkElementCategory(db, a, { code: `M${i + 1}`, label }),
    ),
  );
  for (const [index, name] of [
    "Dénuder le conducteur",
    "Sertir le contact",
    "Contrôler la hauteur",
  ].entries()) {
    const step = await createProcessStep(db, a, {
      processId: proc.id,
      sequence: (index + 1) * 10,
      code: `ET-${index + 1}`,
      name,
      description: name,
    });
    for (const [i, cat] of cats.entries())
      await createWorkElement(db, a, {
        processStepId: step.id,
        categoryId: cat.id,
        name:
          [
            "Opérateur habilité",
            ["Dénudeuse D-02", "Presse P-04", "Micromètre K-04"][index],
            "Fil cuivre 0,75 mm²",
            "Instruction IT-17",
          ][i] ?? name,
        description: name,
      });
    await linkCharacteristicToStep(db, a, {
      characteristicId: index ? dim : spec.id,
      processStepId: step.id,
    });
  }
}
type Scenario = {
  main: string;
  admin: Actor;
  manager: Actor;
  quality: Actor;
  methods: Actor;
  first: string;
  second: string;
  kenitra: string;
  tanger: string;
  templateId: string;
  classId: string;
  unitId: string;
  customerId: string;
  cableId: string;
  instrumentId: string;
  user: (
    key: string,
    displayName: string,
    role: Role,
    tenantId: string,
    siteId: string | null,
    team?: string,
  ) => Promise<Actor>;
};
export async function addVideoRecords(db: Database, x: Scenario) {
  const { main, admin, first, second, kenitra, tanger, templateId, classId, unitId, instrumentId } =
    x;
  const third = randomUUID();
  await db.insert(projects).values({
    id: third,
    tenantId: main,
    siteId: kenitra,
    code: "NX-APQ-03",
    name: "Faisceau électrique de coffre",
  });
  const leadB = await x.user(
    "nexa-projet-tanger",
    "Nora Idrissi",
    "project_manager",
    main,
    tanger,
    second,
  );
  const qualityB = await x.user(
    "nexa-qualite-tanger",
    "Nabil Bennani",
    "quality_engineer",
    main,
    tanger,
    second,
  );
  const methodsB = await x.user(
    "nexa-methodes-tanger",
    "Maha Alaoui",
    "methods",
    main,
    tanger,
    second,
  );
  await x.user("nexa-operateur-tanger", "Mehdi Fassi", "operator", main, tanger, second);
  await x.user("nexa-audit", "Inès Amrani", "auditor", main, null);
  async function membership(actor: Actor) {
    const [m] = await db
      .select()
      .from(memberships)
      .where(and(eq(memberships.tenantId, main), eq(memberships.userId, actor.userId)));
    if (!m) throw Error("Adhésion NEXA absente");
    return m.id;
  }
  for (const person of [x.manager, x.quality, x.methods])
    await db.insert(projectTeamMembers).values({
      id: randomUUID(),
      projectId: third,
      tenantId: main,
      membershipId: await membership(person),
      assignedByUserId: admin.userId,
    });
  const family = await createIndustrialFamily(db, admin, {
    code: "ELEC",
    name: "Distribution électrique",
  });
  const child = await createIndustrialFamily(db, admin, {
    code: "CAB",
    name: "Faisceaux basse tension",
    parentId: family,
  });
  for (const [i, name] of ["Atlas Cuivre", "Tingis Polymères"].entries()) {
    const supplier = await saveIndustrialParty(db, admin, {
      kind: "supplier",
      code: `NX-FOU-0${i + 2}`,
      name,
      country: "MA",
    });
    await linkIndustrialArticleReference(db, admin, {
      partyId: supplier.id,
      productId: x.cableId,
      reference: `MAT-40${i}`,
    });
  }
  const product = await createProduct(db, admin, {
    code: "NX-TDB",
    name: "Faisceau de tableau de bord",
    itemType: "finished",
  });
  const trunk = await createProduct(db, admin, {
    code: "NX-CFR",
    name: "Faisceau de coffre",
    itemType: "finished",
  });
  for (const id of [product.id, trunk.id, x.cableId]) {
    const [row] = await db.select().from(products).where(eq(products.id, id));
    if (!row) throw Error("Article absent");
    await saveIndustrialArticleDetails(db, admin, {
      productId: id,
      expectedUpdatedAt: row.updatedAt.toISOString(),
      familyId: child,
      sourcing: "make",
      unitCode: "pc",
    });
    if (id !== x.cableId)
      await linkIndustrialArticleReference(db, admin, {
        productId: id,
        partyId: x.customerId,
        reference: `AT-${row.code}`,
      });
  }
  await createProductRevision(db, admin, {
    productId: trunk.id,
    revision: "A",
    siteId: kenitra,
    projectId: third,
  });
  const rev = await createProductRevision(db, admin, {
    productId: product.id,
    revision: "A",
    siteId: tanger,
    projectId: second,
  });
  const spec = await createCharacteristic(db, admin, {
    productRevisionId: rev.id,
    classId,
    code: "TDB-H",
    name: "Hauteur de sertissage du contact principal",
    kind: "product",
    unitId,
    nominalValue: 2,
    specificationMode: "symmetric",
    upperDeviation: 0.1,
  });
  const station = await createIndustrialLocation(db, admin, {
    siteId: tanger,
    kind: "station",
    code: "TG-12",
    name: "Sertissage TDB",
  });
  const route = await createIndustrialRouting(db, admin, {
    siteId: tanger,
    productId: product.id,
    productRevisionId: rev.id,
    code: "GAM-TDB",
    name: "Sertissage du tableau de bord",
    reason: "Lot pilote",
  });
  await saveIndustrialRoutingOperation(db, admin, {
    routingVersionId: route,
    expectedLock: 0,
    workstationId: station,
    code: "OP-20",
    name: "Contrôler le sertissage",
    sequence: 20,
    cycleSeconds: 24,
  });
  const op = (await getIndustrialRouting(db, admin, route))?.operations[0];
  if (!op) throw Error("Opération absente");
  await addIndustrialOperationUse(db, admin, {
    routingVersionId: route,
    expectedLock: 1,
    operationId: op.id,
    type: "specification",
    targetId: spec.id,
  });
  await addIndustrialOperationUse(db, admin, {
    routingVersionId: route,
    expectedLock: 2,
    operationId: op.id,
    type: "instrument",
    targetId: instrumentId,
  });
  await sealIndustrialRouting(db, admin, { routingVersionId: route, expectedLock: 3 });
  const review = { productRevisionId: rev.id, comment: "Vérification du plan du lot pilote" };
  await submitProductRevisionForReview(db, admin, review);
  await approveProductRevision(db, qualityB, { ...review, confirmed: true });
  const pilot = await createProductionRecipeChain(
    db,
    { admin, manager: leadB, quality: qualityB },
    {
      projectId: second,
      revisionId: rev.id,
      routingId: route,
      operationId: op.id,
      specificationId: spec.id,
      instrumentId,
      workstationId: station,
      video: { line: "B", templateId },
    },
  );
  await initializeProjectFromTemplate(db, admin, {
    projectId: third,
    templateId,
    teamMembershipIds: [],
  });
  const leadName = "Pilotage du programme";
  await saveTenantRole(db, admin, {
    scope: "project",
    name: leadName,
    description:
      "Planning, équipe, AMDEC, plans de surveillance et consultation des preuves du projet",
    permissions: [
      "apqp:read",
      "apqp:manage",
      "project:team_manage",
      "fmea:read",
      "fmea:manage",
      "control_plan:read",
      "control_plan:manage",
      "msa:read",
      "ppap:read",
    ],
    status: "active",
  });
  const [leadRole] = await db
    .select({ id: tenantRoles.id })
    .from(tenantRoles)
    .where(and(eq(tenantRoles.tenantId, main), eq(tenantRoles.name, leadName)));
  if (!leadRole) throw Error("Rôle de pilotage absent");
  for (const [projectId, manager, quality, methods, done, offset] of [
    [first, x.manager, x.quality, x.methods, 10, -56],
    [second, leadB, qualityB, methodsB, 5, -36],
    [third, x.manager, x.quality, x.methods, 1, -2],
  ] as const) {
    await assignScopedProjectRole(
      db,
      admin,
      projectId,
      await membership(manager),
      leadRole.id,
      false,
      undefined,
      true,
    );
    const phases = await db
      .select()
      .from(projectPhases)
      .where(eq(projectPhases.projectId, projectId))
      .orderBy(asc(projectPhases.sequence));
    const items = await db
      .select()
      .from(projectDeliverables)
      .where(eq(projectDeliverables.projectId, projectId))
      .orderBy(asc(projectDeliverables.code));
    const comment = "Revue du planning de lancement";
    for (const [i, item] of items.entries()) {
      const prev = items[i - 1];
      if (prev)
        await changeProjectDeliverableDependency(db, manager, {
          projectId,
          predecessorId: prev.id,
          successorId: item.id,
          operation: "add",
        });
      await updateProjectDeliverable(db, manager, {
        projectId,
        phaseId: item.phaseId,
        deliverableId: item.id,
        assigneeMembershipId: await membership(i % 2 ? methods : quality),
        dueDate: date(offset + (i + 1) * 5),
        status: i < done ? "complete" : i === done ? "in_progress" : "pending",
        comment,
      });
    }
    for (const [i, phase] of phases.entries()) {
      const base = { projectId, phaseId: phase.id, comment };
      await updateProjectPhaseSchedule(db, manager, {
        ...base,
        plannedStartDate: date(offset + i * 10),
        dueDate: date(offset + i * 10 + 10),
      });
      if (i * 2 < done && phase.status === "planned")
        await setProjectPhaseStatus(db, manager, { ...base, status: "in_progress" });
      if (i * 2 + 2 <= done) {
        await setProjectPhaseStatus(db, manager, { ...base, status: "complete" });
        await recordProjectGateReview(db, manager, { ...base, confirmed: true, decision: "go" });
      }
    }
    const task = {
      projectId,
      assigneeId: methods.userId,
      approverId: quality.userId,
      priority: "high",
      deliverableId: items[Math.min(done, 9)]?.id,
    };
    const check = await saveIndustrialTask(db, manager, {
      ...task,
      title: "Vérifier le plan de raccordement",
      dueOn: date(-2),
    });
    await decideIndustrialTask(db, methods, {
      id: check.id,
      expectedRevision: 1,
      decision: "submit",
      reason: "Plan contrôlé sur le banc pilote",
    });
    if (projectId !== third)
      await decideIndustrialTask(db, quality, {
        id: check.id,
        expectedRevision: 2,
        decision: "approve",
        reason: "Vérification du plan enregistrée",
      });
    if (projectId !== first)
      await saveIndustrialTask(db, manager, {
        ...task,
        title: "Ajuster les instructions au poste",
        predecessorId: check.id,
        dueOn: date(projectId === second ? -1 : 6),
      });
  }
  return { third, pilot };
}
