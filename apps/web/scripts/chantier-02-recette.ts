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
import { addProcess, addVideoRecords, createVideoTemplate, drawHarness } from "./nexa-video";

const name = process.argv[2] ?? "mega-02-recette";
const hosted = process.argv[3] === "--nexa-postgres";
if (hosted) {
  let dedicated = false;
  try {
    dedicated = new URL(process.env.DATABASE_URL ?? "").pathname === "/qualichain_nexa";
  } catch {
    /* Never output connection details. */
  }
  if (!dedicated || process.env.QUALICHAIN_DB !== "postgres")
    throw Error("Une base PostgreSQL de démonstration dédiée qualichain_nexa est obligatoire.");
}
const video = hosted || process.argv[3] === "--nexa-video";
const productionFixture = video || process.argv[3] === "--production-fixture";
if (video && !/^nexa-video-[0-9a-f]{12}$/.test(name)) throw Error("Utilisez le lanceur NEXA.");
const tag = video ? "NX" : "MEGA";
if (!video && !/^mega-02-[a-z0-9-]{2,36}$/.test(name))
  throw new Error("Utilisez un nom de recette commençant par mega-02-.");
if (!video && productionFixture && !name.startsWith("mega-02-prod-"))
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
  "reference:read",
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
  if (!hosted) process.env.QUALICHAIN_DB = "pglite";
  process.env.PGLITE_DATA_DIR = path.join(local, "pglite");
  process.env.ATTACHMENT_STORAGE_DIR = path.join(local, "fichiers");
  process.env.MAIL_PROVIDER = "local";
  process.env.MAIL_LOCAL_DIR = path.join(local, "mail");
  if (productionFixture && !hosted) {
    await writeFile(
      path.join(local, "recette.env"),
      [
        `AUTH_SECRET=${randomBytes(48).toString("base64url")}`,
        `PGLITE_DATA_DIR=.data/${name}/pglite`,
        `ATTACHMENT_STORAGE_DIR=.data/${name}/fichiers`,
        `MAIL_LOCAL_DIR=.data/${name}/mail`,
        "MAIL_PROVIDER=local",
        video ? "APP_PUBLIC_URL=http://localhost:3130" : "APP_PUBLIC_URL=http://localhost:3122",
        "NEXT_ISOLATED_BUILD=1",
        "",
      ].join("\n"),
      { flag: "wx", mode: 0o600 },
    );
  }
  const { db } = await getDatabase();
  if (
    hosted &&
    ((await db.select({ id: tenants.id }).from(tenants).limit(1)).length ||
      (await db.select({ id: users.id }).from(users).limit(1)).length)
  ) {
    throw new ServiceError("demo_requires_empty_database", 409);
  }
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
      {
        id: main,
        name: video ? "NEXA Cable Systems" : "MEGA INDUSTRIES",
        slug: video ? "nexa-cable-systems" : "mega-industries",
      },
      { id: other, name: "ATLAS INDUSTRIES FICTIF", slug: "atlas-fictif" },
    ]);
    await tx.insert(sites).values([
      { id: kenitra, tenantId: main, code: `${tag}-KEN`, name: "Kénitra" },
      { id: tanger, tenantId: main, code: `${tag}-TNG`, name: "Tanger" },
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
        code: `${tag}-APQ-01`,
        name: video ? "Faisceau électrique de porte avant" : "Assemblage faisceau",
      },
      {
        id: second,
        tenantId: main,
        siteId: tanger,
        code: `${tag}-APQ-02`,
        name: video ? "Faisceau électrique de tableau de bord" : "Pilote intersite",
      },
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
      if (video) key = key.replace(/^mega-/, "nexa-");
      const email = `${key}@qualichain.example.test`;
      const password = randomBytes(18).toString("base64url");
      passwords[email] = password;
      await tx.insert(users).values({
        id: userId,
        email,
        displayName,
        passwordHash: await hashPassword(password),
        isDemo: !productionFixture,
        profile: {
          jobTitle: video
            ? ((
                {
                  "nexa-admin": "Directrice qualité",
                  "nexa-projet": "Chef de projet",
                  "nexa-qualite": "Ingénieure qualité",
                  "nexa-methodes": "Ingénieur méthodes",
                  "nexa-metrologie": "Technicienne métrologie",
                  "nexa-operateur": "Opérateur de sertissage",
                  "nexa-projet-tanger": "Cheffe de projet",
                  "nexa-qualite-tanger": "Ingénieur qualité",
                  "nexa-methodes-tanger": "Ingénieure méthodes",
                  "nexa-operateur-tanger": "Opérateur de sertissage",
                  "nexa-audit": "Auditrice interne",
                } as Record<string, string>
              )[key] ?? displayName)
            : displayName,
        },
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
    const admin = await user(
      "mega-admin",
      video ? "Salma Arif" : "Administration MEGA",
      "admin_client",
      main,
      null,
    );
    if (productionFixture) {
      const email = video
        ? "nexa-plateforme@qualichain.example.test"
        : "mega-plateforme@qualichain.example.test";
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
      video ? "Younes Azmi" : "Chef de projet Kénitra",
      "project_manager",
      main,
      kenitra,
      first,
    );
    const quality = await user(
      "mega-qualite",
      video ? "Lina Rami" : "Ingénierie qualité",
      "quality_engineer",
      main,
      null,
      first,
    );
    const methods = await user(
      "mega-methodes",
      video ? "Adam Tazi" : "Méthodes de fabrication",
      "methods",
      main,
      kenitra,
      first,
    );
    await user(
      "mega-metrologie",
      video ? "Imane Belkadi" : "Métrologie Tanger",
      "methods",
      main,
      tanger,
      second,
    );
    await user(
      "mega-operateur",
      video ? "Rayan Taha" : "Opérateur Kénitra",
      "operator",
      main,
      kenitra,
      first,
    );
    const isolated = await user("atlas-admin", "Administration Atlas", "admin_client", other, null);
    const classId = randomUUID();
    await tx
      .insert(characteristicClasses)
      .values({ id: classId, tenantId: main, code: "CC", label: "Critique de recette" });
    const customer = await saveIndustrialParty(tx, admin, {
      kind: "customer",
      code: `${tag}-CLI-01`,
      name: "Atlas Mobilité (fictif)",
    });
    await saveIndustrialParty(tx, admin, {
      kind: "customer",
      code: `${tag}-CLI-02`,
      name: "Rif Équipements (fictif)",
    });
    const supplier = await saveIndustrialParty(tx, admin, {
      kind: "supplier",
      code: `${tag}-FOU-01`,
      name: "Nord Connectique (fictif)",
    });
    const cable = await createProduct(tx, admin, {
      code: `${tag}-CAB`,
      name: video ? "Faisceau de porte avant gauche" : "Faisceau de recette",
      itemType: "finished",
    });
    const subset = await createProduct(tx, admin, {
      code: `${tag}-ASS`,
      name: "Connecteur assemblé",
      itemType: "assembly",
    });
    const leaf = await createProduct(tx, admin, {
      code: `${tag}-CMP`,
      name: "Cosse à sertir",
      itemType: "component",
    });
    await createProduct(tx, isolated, {
      code: `${tag}-CAB`,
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
      code: `${tag}-DIM`,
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
          code: `${tag}-EXG-01`,
          module: video ? "general" : "apqp",
          title: "Traçabilité du sertissage",
          content: video
            ? "Tracer la hauteur sur le lot pilote, conserver la preuve dimensionnelle."
            : "Exigence fictive interne à la recette.",
        })
      : null;
    const customerSymbol = productionFixture
      ? await createCustomerSymbol(tx, admin, {
          code: video ? "SYM-NX" : "SYM-MEGA",
          label: video ? "Marquage fictif NEXA" : "Symbole fictif MEGA",
        })
      : null;
    if (customerRequirement)
      await versionIndustrialCustomerClassification(tx, admin, {
        customerId: customer.id,
        expectedVersion: 0,
        code: `${tag}-CLASSE`,
        classId,
        label: "Sertissage critique fictif",
        symbol: video ? "S-NX" : "S-MEGA",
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
      code: `${tag}-VIS`,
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
    if (video) await addProcess(tx, admin, a.id, kenitra, dimension.id, classId, unitId);
    const pdf = await PDFDocument.create();
    pdf
      .addPage([595, 842])
      .drawText(
        video
          ? "NEXA Cable Systems     /     NX-CAB     /     REV A"
          : "MEGA INDUSTRIES - Plan de recette fictif",
        { x: 76, y: 780 },
      );
    if (video) drawHarness(pdf);
    const rotatedPage = pdf.addPage([595, 842]);
    rotatedPage.setCropBox(25, 32, 540, 780);
    rotatedPage.setRotation(degrees(90));
    rotatedPage.drawText(`${tag} - Vue complementaire`, { x: 80, y: 750 });
    const drawingFile = {
      name: video ? "NX-CAB-plan.pdf" : "mega-plan.pdf",
      mimeType: "application/pdf",
      bytes: Buffer.from(await pdf.save()),
    };
    const documentId = await storeIndustrialDocument(
      tx,
      admin,
      {
        code: `${tag}-PLAN`,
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
      code: `${tag}-AT`,
      name: "Atelier de câblage",
    });
    const station = await createIndustrialLocation(tx, admin, {
      siteId: kenitra,
      kind: "station",
      code: `${tag}-ST`,
      name: "Poste de sertissage",
      parentId: workshop,
    });
    const machine = await createIndustrialResource(tx, admin, {
      siteId: kenitra,
      locationId: station,
      kind: "machine",
      code: `${tag}-MAC`,
      name: "Sertisseuse",
    });
    const tool = await createIndustrialResource(tx, admin, {
      siteId: kenitra,
      locationId: station,
      kind: "tool",
      code: `${tag}-OUT`,
      name: "Matrice de sertissage",
    });
    const instrument = await createInstrument(tx, admin, {
      siteId: kenitra,
      code: `${tag}-INS`,
      name: video ? "Micromètre numérique K-04" : "Micromètre de recette",
      unit: "mm",
      resolution: 0.01,
    });
    const instrumentB = await createInstrument(tx, admin, {
      siteId: tanger,
      code: `${tag}-INS-TNG`,
      name: "Micromètre de Tanger",
      unit: "mm",
      resolution: 0.01,
    });
    const routingVersionId = await createIndustrialRouting(tx, admin, {
      siteId: kenitra,
      productId: cable.id,
      productRevisionId: a.id,
      code: `${tag}-GAM`,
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
    const changed = await createCharacteristic(tx, admin, {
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
      const templateId = video ? await createVideoTemplate(tx, admin) : undefined;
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
          video: templateId
            ? { templateId, line: "A", requirementId: customerRequirement?.id }
            : undefined,
        },
      );
      const extras = templateId
        ? await addVideoRecords(tx, {
            main,
            admin,
            manager,
            quality,
            methods,
            user,
            first,
            second,
            kenitra,
            tanger,
            templateId,
            classId,
            unitId,
            customerId: customer.id,
            cableId: cable.id,
            instrumentId: instrumentB.id,
          })
        : {};
      const routingDraftId = await createIndustrialRouting(tx, admin, {
        routingId: (await getIndustrialRouting(tx, admin, routingVersionId))?.version.routingId,
        expectedVersion: 1,
        reason: "Préparation de l’import de recette",
      });
      await writeFile(
        path.join(local, "parcours.local.json"),
        JSON.stringify(
          {
            ...extras,
            ...parcours,
            changedId: changed.id,
            routingDraftId,
            successorRevisionId: b.id,
            restrictedProjectId: second,
          },
          null,
          2,
        ),
        { flag: "wx" },
      );
      await writeFile(
        path.join(local, "specifications-recette.csv"),
        "articleCode;revision;code;name;classCode;kind;specificationMode;unitCode;lowerLimit;upperLimit\nMEGA-CAB;B;MEGA-EPAIS;Épaisseur du sertissage;CC;process;interval;MM;1.8;2.2\nMEGA-CAB;A;MEGA-VERROU;Révision déjà approuvée;CC;process;interval;MM;1.8;2.2\n".replaceAll(
          "MEGA",
          tag,
        ),
        { flag: "wx" },
      );
      await writeFile(
        path.join(local, "gamme-recette.csv"),
        [
          "articleCode;siteCode;routingCode;routingVersion;rowType;operationCode;name;sequence;workstationCode;cycleSeconds;fromCode;toCode;edgeKind",
          "MEGA-CAB;MEGA-KEN;MEGA-GAM;2;operation;OP-30;Vérifier le lot;30;MEGA-ST;27",
          "MEGA-CAB;MEGA-KEN;MEGA-GAM;2;edge;;;;;;OP-20;OP-30;sequence",
        ]
          .join("\n")
          .replaceAll("MEGA", tag),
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
  console.log(`Jeu ${tag} créé dans .data/${name}. Accès fictifs dans acces-fixtures.local.json.`);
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
