import { randomBytes, randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { hashPassword } from "@qualichain/auth";
import { closeDatabase, getDatabase } from "@qualichain/db";
import {
  characteristicClasses,
  memberships,
  projects,
  projectTeamMembers,
  sites,
  tenantRoles,
  tenants,
  users,
} from "@qualichain/db/schema";
import type { Permission, Role } from "@qualichain/domain";
import { degrees, PDFDocument } from "pdf-lib";
import {
  createIndustrialBom,
  saveIndustrialBomLine,
  sealIndustrialBom,
} from "../src/server/industrial-bom";
import {
  linkIndustrialArticleReference,
  saveIndustrialParty,
  versionIndustrialCustomerClassification,
  versionIndustrialCustomerRequirement,
} from "../src/server/industrial-catalogue";
import {
  decideIndustrialDocument,
  getIndustrialDocument,
  linkIndustrialDocument,
  saveIndustrialDocumentMarker,
  storeIndustrialDocument,
} from "../src/server/industrial-documents";
import { exportIndustrialCatalogue } from "../src/server/industrial-import";
import { attachIndustrialRevision } from "../src/server/industrial-reference";
import {
  addIndustrialOperationUse,
  createIndustrialLocation,
  createIndustrialResource,
  createIndustrialRouting,
  getIndustrialRouting,
  linkIndustrialRoutingEdge,
  saveIndustrialRoutingOperation,
  sealIndustrialRouting,
} from "../src/server/industrial-routing";
import { createIndustrialUnit } from "../src/server/industrial-specification";
import { saveIndustrialTask } from "../src/server/industrial-work";
import { createInstrument } from "../src/server/msa-services";
import {
  approveProductRevision,
  submitProductRevisionForReview,
} from "../src/server/product-revision-workflow";
import {
  createCharacteristic,
  createCustomerSymbol,
  createProduct,
  createProductRevision,
} from "../src/server/reference-services";
import { type Actor, ServiceError } from "../src/server/services";
import { createProductionRecipeChain } from "./chantier-02-08-parcours";

const name = process.argv[2] ?? "mega-02-recette";
const productionFixture = process.argv[3] === "--production-fixture";
if (!/^mega-02-[a-z0-9-]{2,36}$/.test(name))
  throw new Error("Utilisez un nom de recette commençant par mega-02-.");
if (productionFixture && !name.startsWith("mega-02-prod-"))
  throw new Error("La recette du build requiert un nom commençant par mega-02-prod-.");
const root = process.cwd();
if (
  !existsSync(path.join(root, "pnpm-workspace.yaml")) ||
  !existsSync(path.join(root, "apps/web/scripts/chantier-02-recette.ts"))
) {
  throw new Error("Exécutez la commande depuis la racine QualiChain.");
}
const local = path.join(root, ".data", name);
const scopes: Permission[] = [
  "reference:define",
  "reference:history",
  "reference:context_read",
  "reference:reuse",
  "reference:apply",
  "reference:archive",
];

async function recipe() {
  await mkdir(path.join(root, ".data"), { recursive: true });
  // Creation is exclusive. Neither the working database nor a previous recipe can be overwritten.
  await mkdir(local);
  process.env.PGLITE_DATA_DIR = path.join(local, "pglite");
  process.env.ATTACHMENT_STORAGE_DIR = path.join(local, "fichiers");
  process.env.MAIL_PROVIDER = "local";
  process.env.MAIL_LOCAL_DIR = path.join(local, "mail");
  if (productionFixture) {
    await writeFile(
      path.join(local, "recette.env"),
      [
        `AUTH_SECRET=${randomBytes(48).toString("base64url")}`,
        `PGLITE_DATA_DIR=.data/${name}/pglite`,
        `ATTACHMENT_STORAGE_DIR=.data/${name}/fichiers`,
        `MAIL_LOCAL_DIR=.data/${name}/mail`,
        "MAIL_PROVIDER=local",
        "APP_PUBLIC_URL=http://localhost:3122",
        "NEXT_ISOLATED_BUILD=1",
        "",
      ].join("\n"),
      { flag: "wx", mode: 0o600 },
    );
  }
  const { db } = await getDatabase();
  const main = randomUUID(),
    other = randomUUID(),
    kenitra = randomUUID(),
    tanger = randomUUID(),
    rival = randomUUID(),
    first = randomUUID(),
    second = randomUUID(),
    foreign = randomUUID(),
    referenceRole = randomUUID();
  const passwords: Record<string, string> = {};
  await db.transaction(async (tx) => {
    await tx.insert(tenants).values([
      { id: main, name: "MEGA INDUSTRIES", slug: "mega-industries" },
      { id: other, name: "ATLAS INDUSTRIES FICTIF", slug: "atlas-fictif" },
    ]);
    await tx.insert(sites).values([
      { id: kenitra, tenantId: main, code: "MEGA-KEN", name: "Kénitra" },
      { id: tanger, tenantId: main, code: "MEGA-TNG", name: "Tanger" },
      { id: rival, tenantId: other, code: "ATLAS-01", name: "Site Atlas" },
    ]);
    await tx.insert(tenantRoles).values({
      id: referenceRole,
      tenantId: main,
      scope: "organization",
      name: "Responsable du référentiel de recette",
      permissions: scopes,
      status: "active",
    });
    await tx.insert(projects).values([
      {
        id: first,
        tenantId: main,
        siteId: kenitra,
        code: "MEGA-APQ-01",
        name: "Assemblage faisceau",
      },
      { id: second, tenantId: main, siteId: tanger, code: "MEGA-APQ-02", name: "Pilote intersite" },
      { id: foreign, tenantId: other, siteId: rival, code: "ATLAS-APQ-01", name: "Projet isolé" },
    ]);
    async function user(
      key: string,
      displayName: string,
      role: Role,
      tenantId: string,
      siteId: string | null,
      team?: string,
    ): Promise<Actor> {
      const userId = randomUUID(),
        membershipId = randomUUID();
      const email = `${key}@qualichain.example.test`;
      const password = randomBytes(18).toString("base64url");
      passwords[email] = password;
      await tx.insert(users).values({
        id: userId,
        email,
        displayName,
        passwordHash: await hashPassword(password),
        isDemo: !productionFixture,
        profile: { jobTitle: displayName },
      });
      const permission = tenantId === main && role === "admin_client";
      await tx.insert(memberships).values({
        id: membershipId,
        userId,
        tenantId,
        role,
        siteId,
        organizationRoleId: permission ? referenceRole : null,
      });
      if (team)
        await tx
          .insert(projectTeamMembers)
          .values({ id: randomUUID(), tenantId, projectId: team, membershipId });
      return { userId, tenantId, siteId, role, organizationPermissions: permission ? scopes : [] };
    }
    const admin = await user("mega-admin", "Administration MEGA", "admin_client", main, null);
    if (productionFixture) {
      const email = "mega-plateforme@qualichain.example.test";
      const password = randomBytes(18).toString("base64url");
      passwords[email] = password;
      await tx.insert(users).values({
        id: randomUUID(),
        email,
        passwordHash: await hashPassword(password),
        displayName: "Administration plateforme de recette",
        platformAdmin: true,
        isDemo: false,
        emailVerified: true,
      });
    }
    const manager = await user(
      "mega-projet",
      "Chef de projet Kénitra",
      "project_manager",
      main,
      kenitra,
      first,
    );
    const quality = await user(
      "mega-qualite",
      "Ingénierie qualité",
      "quality_engineer",
      main,
      null,
      first,
    );
    const methods = await user(
      "mega-methodes",
      "Méthodes de fabrication",
      "methods",
      main,
      kenitra,
      first,
    );
    await user("mega-metrologie", "Métrologie Tanger", "methods", main, tanger, second);
    await user("mega-operateur", "Opérateur Kénitra", "operator", main, kenitra, first);
    const isolated = await user("atlas-admin", "Administration Atlas", "admin_client", other, null);
    const classId = randomUUID();
    await tx
      .insert(characteristicClasses)
      .values({ id: classId, tenantId: main, code: "CC", label: "Critique de recette" });
    const customer = await saveIndustrialParty(tx, admin, {
      kind: "customer",
      code: "MEGA-CLI-01",
      name: "Atlas Mobilité (fictif)",
    });
    await saveIndustrialParty(tx, admin, {
      kind: "customer",
      code: "MEGA-CLI-02",
      name: "Rif Équipements (fictif)",
    });
    const supplier = await saveIndustrialParty(tx, admin, {
      kind: "supplier",
      code: "MEGA-FOU-01",
      name: "Nord Connectique (fictif)",
    });
    const cable = await createProduct(tx, admin, {
      code: "MEGA-CAB",
      name: "Faisceau de recette",
      itemType: "finished",
    });
    const subset = await createProduct(tx, admin, {
      code: "MEGA-ASS",
      name: "Connecteur assemblé",
      itemType: "assembly",
    });
    const leaf = await createProduct(tx, admin, {
      code: "MEGA-CMP",
      name: "Cosse à sertir",
      itemType: "component",
    });
    await createProduct(tx, isolated, {
      code: "MEGA-CAB",
      name: "Article témoin Atlas",
    });
    await linkIndustrialArticleReference(tx, admin, {
      productId: cable.id,
      partyId: customer.id,
      reference: "CLI-HRN-01",
    });
    await linkIndustrialArticleReference(tx, admin, {
      productId: leaf.id,
      partyId: supplier.id,
      reference: "FOU-TERM-01",
    });
    const a = await createProductRevision(tx, admin, {
      productId: cable.id,
      revision: "A",
      projectId: first,
      siteId: kenitra,
    });
    const assembly = await createProductRevision(tx, admin, {
      productId: subset.id,
      revision: "A",
    });
    const unitId = await createIndustrialUnit(tx, admin, {
      code: "MM",
      symbol: "mm",
      dimension: "LENGTH",
      scaleToBase: "0.001",
    });
    await createIndustrialUnit(tx, admin, {
      code: "CM",
      symbol: "cm",
      dimension: "LENGTH",
      scaleToBase: "0.01",
    });
    const specification = {
      productRevisionId: a.id,
      classId,
      code: "MEGA-DIM",
      name: "Hauteur de sertissage",
      nominalValue: 2,
      specificationMode: "symmetric" as const,
      upperDeviation: 0.1,
      unitId,
    };
    const customerRequirement = productionFixture
      ? await versionIndustrialCustomerRequirement(tx, admin, {
          customerId: customer.id,
          expectedVersion: 0,
          code: "MEGA-EXG-01",
          module: "apqp",
          title: "Traçabilité du sertissage",
          content: "Exigence fictive interne à la recette.",
        })
      : null;
    const customerSymbol = productionFixture
      ? await createCustomerSymbol(tx, admin, { code: "SYM-MEGA", label: "Symbole fictif MEGA" })
      : null;
    if (customerRequirement)
      await versionIndustrialCustomerClassification(tx, admin, {
        customerId: customer.id,
        expectedVersion: 0,
        code: "MEGA-CLASSE",
        classId,
        label: "Sertissage critique fictif",
        symbol: "S-MEGA",
        requirementId: customerRequirement.id,
      });
    const dimension = await createCharacteristic(tx, admin, {
      ...specification,
      kind: "product",
      customerRequirementId: customerRequirement?.id,
      customerSymbolId: customerSymbol?.id,
    });
    const visual = await createCharacteristic(tx, admin, {
      productRevisionId: a.id,
      classId,
      code: "MEGA-VIS",
      name: "Aspect du sertissage",
      kind: "process",
      specificationMode: "qualitative",
      acceptanceCriterion: "Aucun brin apparent sur la zone sertie",
    });
    const childBom = await createIndustrialBom(tx, admin, {
      revisionId: assembly.id,
      reason: "Sous-ensemble de recette",
    });
    const componentLine = { position: 10, quantity: "2", unit: "pc", expectedVersion: 0 };
    await saveIndustrialBomLine(tx, admin, {
      ...componentLine,
      bomId: childBom,
      componentId: leaf.id,
    });
    await sealIndustrialBom(tx, admin, { bomId: childBom, expectedVersion: 1 });
    const bom = await createIndustrialBom(tx, admin, {
      revisionId: a.id,
      reason: "Produit fini de recette",
    });
    await saveIndustrialBomLine(tx, admin, {
      ...componentLine,
      bomId: bom,
      componentId: subset.id,
      childBomVersionId: childBom,
    });
    await sealIndustrialBom(tx, admin, { bomId: bom, expectedVersion: 1 });
    const pdf = await PDFDocument.create();
    pdf.addPage([595, 842]).drawText("MEGA INDUSTRIES - Plan de recette fictif", { x: 76, y: 780 });
    const rotatedPage = pdf.addPage([595, 842]);
    rotatedPage.setCropBox(25, 32, 540, 780);
    rotatedPage.setRotation(degrees(90));
    rotatedPage.drawText("MEGA - Vue complementaire", { x: 80, y: 750 });
    const drawingFile = {
      name: "mega-plan.pdf",
      mimeType: "application/pdf",
      bytes: Buffer.from(await pdf.save()),
    };
    const documentId = await storeIndustrialDocument(
      tx,
      admin,
      {
        code: "MEGA-PLAN",
        title: "Plan de recette",
        category: "drawing",
        reason: "Fichier fictif",
      },
      drawingFile,
    );
    const version = (await getIndustrialDocument(tx, admin, documentId))?.versions[0];
    if (!version) throw new Error("Version du document manquante");
    await linkIndustrialDocument(tx, admin, {
      versionId: version.id,
      targetId: cable.id,
      type: "product",
    });
    await linkIndustrialDocument(tx, admin, {
      versionId: version.id,
      targetId: first,
      type: "project",
    });
    await saveIndustrialDocumentMarker(tx, admin, {
      versionId: version.id,
      specificationId: dimension.id,
      page: 1,
      number: 1,
      x: 38,
      y: 24,
    });
    await decideIndustrialDocument(tx, admin, {
      versionId: version.id,
      decision: "submit",
      reason: "Vérification du plan fictif",
    });
    await decideIndustrialDocument(tx, quality, {
      versionId: version.id,
      decision: "approve",
      reason: "Plan de démonstration",
    });
    if (productionFixture) {
      await storeIndustrialDocument(
        tx,
        admin,
        {
          documentId,
          expectedVersion: version.version,
          reason: "Brouillon pour la recette des repères",
        },
        drawingFile,
      );
      const draft = (await getIndustrialDocument(tx, admin, documentId))?.versions[0];
      if (!draft || draft.id === version.id) throw new Error("Brouillon du plan manquant");
      await linkIndustrialDocument(tx, admin, {
        versionId: draft.id,
        targetId: a.id,
        type: "revision",
      });
    }
    const workshop = await createIndustrialLocation(tx, admin, {
      siteId: kenitra,
      kind: "workshop",
      code: "MEGA-AT",
      name: "Atelier de câblage",
    });
    const station = await createIndustrialLocation(tx, admin, {
      siteId: kenitra,
      kind: "station",
      code: "MEGA-ST",
      name: "Poste de sertissage",
      parentId: workshop,
    });
    const machine = await createIndustrialResource(tx, admin, {
      siteId: kenitra,
      locationId: station,
      kind: "machine",
      code: "MEGA-MAC",
      name: "Sertisseuse",
    });
    const tool = await createIndustrialResource(tx, admin, {
      siteId: kenitra,
      locationId: station,
      kind: "tool",
      code: "MEGA-OUT",
      name: "Matrice de sertissage",
    });
    const instrument = await createInstrument(tx, admin, {
      siteId: kenitra,
      code: "MEGA-INS",
      name: "Micromètre de recette",
      unit: "mm",
      resolution: 0.01,
    });
    await createInstrument(tx, admin, {
      siteId: tanger,
      code: "MEGA-INS-TNG",
      name: "Micromètre de Tanger",
      unit: "mm",
      resolution: 0.01,
    });
    const routingVersionId = await createIndustrialRouting(tx, admin, {
      siteId: kenitra,
      productId: cable.id,
      productRevisionId: a.id,
      code: "MEGA-GAM",
      name: "Gamme de câblage",
      reason: "Démonstration",
    });
    await saveIndustrialRoutingOperation(tx, admin, {
      routingVersionId,
      expectedLock: 0,
      workstationId: station,
      code: "OP-10",
      name: "Sertir",
      sequence: 10,
      cycleSeconds: 25,
    });
    await saveIndustrialRoutingOperation(tx, admin, {
      routingVersionId,
      expectedLock: 1,
      workstationId: station,
      code: "OP-20",
      name: "Contrôler",
      sequence: 20,
      cycleSeconds: 30,
    });
    const [press, check] =
      (await getIndustrialRouting(tx, admin, routingVersionId))?.operations ?? [];
    if (!press || !check) throw new Error("Opérations de recette manquantes");
    await linkIndustrialRoutingEdge(tx, admin, {
      routingVersionId,
      expectedLock: 2,
      kind: "sequence",
      fromId: press.id,
      toId: check.id,
    });
    const uses = [
      { operationId: press.id, type: "resource", targetId: machine },
      { operationId: press.id, type: "resource", targetId: tool },
      { operationId: check.id, type: "instrument", targetId: instrument.id },
      { operationId: check.id, type: "specification", targetId: dimension.id },
      { operationId: check.id, type: "specification", targetId: visual.id },
      { operationId: check.id, type: "document", targetId: version.id },
    ];
    for (const [index, use] of uses.entries())
      await addIndustrialOperationUse(tx, admin, {
        routingVersionId,
        expectedLock: 3 + index,
        ...use,
      });
    await sealIndustrialRouting(tx, admin, { routingVersionId, expectedLock: 3 + uses.length });
    const review = { productRevisionId: a.id, comment: "Révision du jeu de recette" };
    await submitProductRevisionForReview(tx, admin, review);
    await approveProductRevision(tx, quality, { ...review, confirmed: true });
    if (productionFixture) {
      await attachIndustrialRevision(tx, admin, {
        revisionId: a.id,
        siteId: kenitra,
        projectId: first,
      });
    }
    await attachIndustrialRevision(tx, admin, {
      revisionId: a.id,
      siteId: tanger,
      projectId: second,
    });
    const b = await createProductRevision(tx, admin, {
      productId: cable.id,
      revision: "B",
      previousRevisionId: a.id,
      changeReason: "Nouvelle tolérance",
    });
    await createCharacteristic(tx, admin, {
      ...specification,
      productRevisionId: b.id,
      previousSpecificationId: dimension.id,
      changeReason: "Tolérance révisée",
      upperDeviation: 0.2,
    });
    await saveIndustrialTask(tx, admin, {
      projectId: first,
      title: "Comparer la tolérance de sertissage",
      description: "Vérifier les opérations touchées par la version B",
      assigneeId: methods.userId,
      approverId: quality.userId,
    });
    if (productionFixture) {
      const parcours = await createProductionRecipeChain(
        tx,
        { admin, manager, quality },
        {
          projectId: first,
          revisionId: a.id,
          routingId: routingVersionId,
          operationId: check.id,
          specificationId: dimension.id,
          instrumentId: instrument.id,
          workstationId: station,
        },
      );
      const routingDraftId = await createIndustrialRouting(tx, admin, {
        routingId: (await getIndustrialRouting(tx, admin, routingVersionId))?.version.routingId,
        expectedVersion: 1,
        reason: "Préparation de l’import de recette",
      });
      await writeFile(
        path.join(local, "parcours.local.json"),
        JSON.stringify(
          { ...parcours, routingDraftId, successorRevisionId: b.id, restrictedProjectId: second },
          null,
          2,
        ),
        { flag: "wx" },
      );
      await writeFile(
        path.join(local, "specifications-recette.csv"),
        "articleCode;revision;code;name;classCode;kind;specificationMode;unitCode;lowerLimit;upperLimit\nMEGA-CAB;B;MEGA-EPAIS;Épaisseur du sertissage;CC;process;interval;MM;1.8;2.2\nMEGA-CAB;A;MEGA-VERROU;Révision déjà approuvée;CC;process;interval;MM;1.8;2.2\n",
        { flag: "wx" },
      );
      await writeFile(
        path.join(local, "gamme-recette.csv"),
        [
          "articleCode;siteCode;routingCode;routingVersion;rowType;operationCode;name;sequence;workstationCode;cycleSeconds;fromCode;toCode;edgeKind",
          "MEGA-CAB;MEGA-KEN;MEGA-GAM;2;operation;OP-30;Vérifier le lot;30;MEGA-ST;27",
          "MEGA-CAB;MEGA-KEN;MEGA-GAM;2;edge;;;;;;OP-20;OP-30;sequence",
        ].join("\n"),
        { flag: "wx" },
      );
    }
    for (const kind of ["article", "customer", "supplier"] as const) {
      await writeFile(
        path.join(local, `exemple-${kind}.xlsx`),
        await exportIndustrialCatalogue(tx, admin, kind, "sample"),
        { flag: "wx" },
      );
    }
  });
  await writeFile(
    path.join(local, "acces-fixtures.local.json"),
    JSON.stringify(passwords, null, 2),
    { flag: "wx", mode: 0o600 },
  );
  console.log(`Jeu MEGA créé dans .data/${name}. Accès fictifs dans acces-fixtures.local.json.`);
}

async function main() {
  try {
    await recipe();
  } finally {
    await closeDatabase();
  }
}

main().catch((error: unknown) => {
  const code =
    error instanceof ServiceError
      ? error.code
      : error instanceof Error
        ? error.name
        : "UnknownError";
  console.error(
    `Échec de création du jeu de recette (${code}). Consultez le dossier local dédié avant d’utiliser un autre nom.`,
  );
  process.exitCode = 1;
});
