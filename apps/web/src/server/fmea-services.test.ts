import { randomUUID } from "node:crypto";
import { hashPassword } from "@qualichain/auth";
import { ensureApqpDemoTemplate } from "@qualichain/db/apqp-template";
import type { Database } from "@qualichain/db/client";
import {
  auditEvents,
  characteristics,
  fmeaActions,
  fmeaApRules,
  fmeaCauses,
  fmeaRatingHistory,
  fmeaRatingProfiles,
  fmeaStructureNodes,
  fmeas,
  memberships,
  processes,
  processSteps,
  productRevisions,
  products,
  sites,
  tenants,
  users,
} from "@qualichain/db/schema";
import { createTestDatabase } from "@qualichain/db/test-utils";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createProjectFromTemplate, listApqpTemplates } from "./apqp-services";
import {
  addFmeaAction,
  addFmeaActionEvidence,
  addFmeaCause,
  addFmeaFailureChain,
  addFmeaFailureMode,
  addFmeaFunction,
  addFmeaLibraryItem,
  addFmeaStructureNode,
  calculateFmeaRating,
  createFmea,
  createFmeaLibrary,
  createFmeaRatingProfile,
  listFmeaChains,
  listFmeaLibraryItems,
  listFmeaSteps,
  listFmeaStructure,
  listFmeas,
  rateFmeaCause,
  setFmeaActionStatus,
} from "./fmea-services";
import { ensureReferenceCatalog } from "./reference-services";
import type { Actor } from "./services";

let db: Database;
let close: () => Promise<void>;
let passwordHash: string;
type Fixture = {
  tenantId: string;
  siteId: string;
  projectId: string;
  revisionId: string;
  characteristicId: string;
  admin: Actor;
  quality: Actor;
  manager: Actor;
  outsider: Actor;
};

async function fixture(slug: string): Promise<Fixture> {
  const tenantId = randomUUID(),
    siteId = randomUUID(),
    adminId = randomUUID();
  const qualityId = randomUUID(),
    managerId = randomUUID(),
    outsiderId = randomUUID();
  const qualityMembership = randomUUID();
  await db.insert(tenants).values({ id: tenantId, name: slug, slug });
  await db.insert(sites).values({ id: siteId, tenantId, code: "FMEA", name: slug });
  await db.insert(users).values([
    { id: adminId, email: `${slug}.admin@example.test`, displayName: "Admin", passwordHash },
    { id: qualityId, email: `${slug}.quality@example.test`, displayName: "Quality", passwordHash },
    { id: managerId, email: `${slug}.manager@example.test`, displayName: "Manager", passwordHash },
    {
      id: outsiderId,
      email: `${slug}.outsider@example.test`,
      displayName: "Outsider",
      passwordHash,
    },
  ]);
  await db.insert(memberships).values([
    { id: randomUUID(), userId: adminId, tenantId, siteId: null, role: "admin_client" },
    { id: qualityMembership, userId: qualityId, tenantId, siteId, role: "quality_engineer" },
    { id: randomUUID(), userId: managerId, tenantId, siteId, role: "project_manager" },
    { id: randomUUID(), userId: outsiderId, tenantId, siteId, role: "methods" },
  ]);
  await ensureReferenceCatalog(db, tenantId);
  await ensureApqpDemoTemplate(db, tenantId);
  const manager: Actor = { userId: managerId, tenantId, role: "project_manager", siteId };
  const template = (await listApqpTemplates(db, manager))[0];
  if (!template) throw new Error("missing template");
  const project = await createProjectFromTemplate(db, manager, {
    code: "FMEA-001",
    name: "FMEA project",
    siteId,
    templateId: template.id,
    teamMembershipIds: [qualityMembership],
  });
  const productId = randomUUID(),
    revisionId = randomUUID(),
    characteristicId = randomUUID();
  await db.insert(products).values({ id: productId, tenantId, code: "PROD-FMEA", name: slug });
  await db.insert(productRevisions).values({
    id: revisionId,
    tenantId,
    productId,
    projectId: project.id,
    siteId,
    revision: "A",
    status: "draft",
  });
  // Class catalogue is created by ensureReferenceCatalog; use its canonical key.
  const { characteristicClasses } = await import("@qualichain/db/schema");
  const [catalogClass] = await db
    .select({ id: characteristicClasses.id })
    .from(characteristicClasses)
    .where(eq(characteristicClasses.tenantId, tenantId))
    .limit(1);
  if (!catalogClass) throw new Error("missing class");
  await db.insert(characteristics).values({
    id: characteristicId,
    tenantId,
    productRevisionId: revisionId,
    classId: catalogClass.id,
    code: "CC-FMEA",
    name: "Dimension canonique",
    unit: "mm",
  });
  return {
    tenantId,
    siteId,
    projectId: project.id,
    revisionId,
    characteristicId,
    admin: { userId: adminId, tenantId, role: "admin_client", siteId: null },
    manager,
    quality: { userId: qualityId, tenantId, role: "quality_engineer", siteId },
    outsider: { userId: outsiderId, tenantId, role: "methods", siteId },
  };
}

beforeAll(async () => {
  const testDb = await createTestDatabase();
  db = testDb.db;
  close = () => testDb.client.close();
  passwordHash = await hashPassword("Demo1234!");
}, 30_000);
afterAll(async () => {
  await close();
});

describe("AMDEC cœur — AMD-01 à AMD-05", () => {
  it("ne fabrique ni seuil ni priorité : règles client explicites et recouvrement refusé", async () => {
    const f = await fixture("fmea-rules");
    await db.insert(fmeaRatingProfiles).values({
      id: randomUUID(),
      tenantId: f.tenantId,
      code: "DEMO-FMEA-10",
      name: "DÉMO — non normative",
      isDemo: true,
    });
    const demo = (
      await db.select().from(fmeaRatingProfiles).where(eq(fmeaRatingProfiles.tenantId, f.tenantId))
    )[0];
    expect(
      calculateFmeaRating(
        { severity: 9, occurrence: 8, detection: 7 },
        { scaleMin: 1, scaleMax: 10, rules: [] },
      ),
    ).toEqual({ rpn: 504, actionPriority: null });
    expect(demo?.isDemo).toBe(true);
    const custom = await createFmeaRatingProfile(db, f.admin, {
      code: "CLIENT-1",
      name: "Grille client",
      version: 1,
      scaleMin: 1,
      scaleMax: 5,
      scales: [{ parameter: "severity", level: 4, label: "Critère fourni", criteria: null }],
      apRules: [
        {
          severityMin: 4,
          severityMax: 4,
          occurrenceMin: 2,
          occurrenceMax: 2,
          detectionMin: 3,
          detectionMax: 3,
          actionPriority: "high",
        },
      ],
    });
    expect(custom.id).toBeDefined();
    const rules = await db.select().from(fmeaApRules).where(eq(fmeaApRules.profileId, custom.id));
    expect(
      calculateFmeaRating(
        { severity: 4, occurrence: 2, detection: 3 },
        { scaleMin: 1, scaleMax: 5, rules },
      ).actionPriority,
    ).toBe("high");
    expect(
      calculateFmeaRating(
        { severity: 1, occurrence: 2, detection: 3 },
        { scaleMin: 1, scaleMax: 5, rules },
      ).actionPriority,
    ).toBeNull();
    await expect(
      createFmeaRatingProfile(db, f.admin, {
        code: "OVERLAP",
        name: "Invalid",
        version: 1,
        scaleMin: 1,
        scaleMax: 5,
        scales: [],
        apRules: [
          {
            severityMin: 1,
            severityMax: 3,
            occurrenceMin: 1,
            occurrenceMax: 5,
            detectionMin: 1,
            detectionMax: 5,
            actionPriority: "low",
          },
          {
            severityMin: 3,
            severityMax: 5,
            occurrenceMin: 1,
            occurrenceMax: 5,
            detectionMin: 1,
            detectionMax: 5,
            actionPriority: "high",
          },
        ],
      }),
    ).rejects.toThrow("fmea_ap_rule_overlap");
    await expect(
      createFmeaRatingProfile(db, f.quality, {
        code: "NO",
        name: "Denied",
        version: 1,
        scaleMin: 1,
        scaleMax: 5,
        scales: [],
        apRules: [],
      }),
    ).rejects.toThrow("forbidden");
  });

  it.each(["dfmea", "pfmea"] as const)(
    "lie la caractéristique canonique, trace la chaîne et conserve les recotations %s",
    async (type) => {
      const f = await fixture(`fmea-chain-${type}`);
      const profile = await createFmeaRatingProfile(db, f.admin, {
        code: "CLIENT-2",
        name: "Client",
        version: 1,
        scaleMin: 1,
        scaleMax: 5,
        scales: [],
        apRules: [],
      });
      const document = await createFmea(db, f.quality, {
        projectId: f.projectId,
        productRevisionId: f.revisionId,
        type,
        code: "PF-01",
        name: "AMDEC fictive",
        description: null,
        ratingProfileId: profile.id,
      });
      const otherSite = randomUUID();
      await db
        .insert(sites)
        .values({ id: otherSite, tenantId: f.tenantId, code: "OTHER", name: "Autre site" });
      for (const [index, siteId] of [f.siteId, otherSite].entries()) {
        const processId = randomUUID();
        await db.insert(processes).values({
          id: processId,
          tenantId: f.tenantId,
          productRevisionId: f.revisionId,
          siteId,
          code: `P${index}`,
          name: `Processus ${index}`,
        });
        await db.insert(processSteps).values({
          id: randomUUID(),
          tenantId: f.tenantId,
          processId,
          sequence: 1,
          code: `O${index}`,
          name: `Opération ${index}`,
        });
      }
      const availableSteps = await listFmeaSteps(db, f.quality, document.id);
      expect(availableSteps.map((operation) => operation.code)).toEqual(["O0"]);
      await expect(listFmeaSteps(db, f.outsider, document.id)).rejects.toMatchObject({
        status: 403,
      });
      const node = await addFmeaStructureNode(db, f.quality, {
        fmeaId: document.id,
        name: "Processus",
      });
      const fn = await addFmeaFunction(db, f.quality, {
        fmeaId: document.id,
        structureNodeId: node.id,
        functionText: "Fonction fictive",
      });
      const chain = await addFmeaFailureChain(db, f.quality, {
        fmeaId: document.id,
        functionId: fn.id,
        effect: "Effet fictif",
        severity: 4,
      });
      const mode = await addFmeaFailureMode(db, f.quality, {
        fmeaId: document.id,
        chainId: chain.id,
        text: "Mode fictif",
      });
      const cause = await addFmeaCause(db, f.quality, {
        fmeaId: document.id,
        modeId: mode.id,
        text: "Cause fictive",
        characteristicId: f.characteristicId,
        occurrence: 2,
        detection: 3,
      });
      expect(cause).toMatchObject({ rpn: 24, actionPriority: null });
      const [stored] = await db.select().from(fmeaCauses).where(eq(fmeaCauses.id, cause.id));
      expect(stored?.characteristicId).toBe(f.characteristicId);
      const action = await addFmeaAction(db, f.quality, {
        fmeaId: document.id,
        causeId: cause.id,
        description: "Action fictive",
        ownerUserId: f.quality.userId,
        dueDate: "2027-04-01",
        actionType: "prevention",
      });
      await setFmeaActionStatus(db, f.quality, {
        fmeaId: document.id,
        actionId: action.id,
        status: "completed",
      });
      await rateFmeaCause(db, f.quality, {
        fmeaId: document.id,
        causeId: cause.id,
        occurrence: 1,
        detection: 2,
        actionId: action.id,
        comment: "Recotation fictive",
      });
      const history = await db
        .select()
        .from(fmeaRatingHistory)
        .where(eq(fmeaRatingHistory.causeId, cause.id));
      expect(history.map((h) => h.rpn)).toEqual([24, 8]);
      const [result] = await listFmeaChains(db, f.quality, document.id);
      expect(result?.modes[0]?.causes[0]?.characteristicId).toBe(f.characteristicId);
      expect((await listFmeaStructure(db, f.quality, document.id))[0]?.id).toBe(node.id);
      const audit = await db
        .select()
        .from(auditEvents)
        .where(and(eq(auditEvents.tenantId, f.tenantId), eq(auditEvents.entityId, cause.id)));
      expect(audit.map((a) => a.action)).toEqual(["fmea.cause.created", "fmea.cause.rated"]);
      await db.update(fmeas).set({ status: "approved" }).where(eq(fmeas.id, document.id));
      await expect(
        addFmeaStructureNode(db, f.quality, {
          fmeaId: document.id,
          name: "Modification interdite",
        }),
      ).rejects.toThrow("fmea_immutable");
      await expect(
        db.insert(fmeaStructureNodes).values({
          id: randomUUID(),
          tenantId: f.tenantId,
          fmeaId: document.id,
          name: "Contournement interdit",
          sequence: 2,
        }),
      ).rejects.toThrow();
    },
  );

  it("isole tenant/projet, refuse les références étrangères et réutilise la bibliothèque par ID", async () => {
    const f = await fixture("fmea-access-a");
    const other = await fixture("fmea-access-b");
    const profile = await createFmeaRatingProfile(db, f.admin, {
      code: "CLIENT-3",
      name: "Client",
      version: 1,
      scaleMin: 1,
      scaleMax: 5,
      scales: [],
      apRules: [],
    });
    const lib = await createFmeaLibrary(db, f.admin, {
      code: "LIB-1",
      name: "Famille fictive",
      processFamily: "Usinage",
    });
    const item = await addFmeaLibraryItem(db, f.admin, {
      libraryId: lib.id,
      itemType: "failure_mode",
      text: "Mode réutilisable fictif",
    });
    expect((await listFmeaLibraryItems(db, f.admin, lib.id))[0]?.id).toBe(item.id);
    const document = await createFmea(db, f.quality, {
      projectId: f.projectId,
      productRevisionId: f.revisionId,
      type: "pfmea",
      code: "PF-02",
      processFamily: "Usinage",
      name: "AMDEC fictive",
      description: null,
      ratingProfileId: profile.id,
    });
    await expect(listFmeas(db, f.outsider, f.projectId)).rejects.toThrow("project_access_denied");
    await expect(listFmeas(db, other.quality, f.projectId)).rejects.toThrow("invalid_project");
    await expect(
      createFmea(db, f.quality, {
        projectId: f.projectId,
        productRevisionId: other.revisionId,
        type: "pfmea",
        code: "PF-BAD",
        name: "Invalid",
        description: null,
        ratingProfileId: profile.id,
      }),
    ).rejects.toThrow("invalid_product_revision");
    const node = await addFmeaStructureNode(db, f.quality, { fmeaId: document.id, name: "Nœud" });
    const fn = await addFmeaFunction(db, f.quality, {
      fmeaId: document.id,
      structureNodeId: node.id,
      functionText: "Fonction",
    });
    const chain = await addFmeaFailureChain(db, f.quality, {
      fmeaId: document.id,
      functionId: fn.id,
      effect: "Effet",
      severity: 2,
    });
    const wrong = await createFmeaLibrary(db, f.admin, {
      code: "LIB-2",
      name: "Autre famille",
      processFamily: "Montage",
    });
    const otherItem = await addFmeaLibraryItem(db, f.admin, {
      libraryId: wrong.id,
      itemType: "failure_mode",
      text: "Autre mode",
    });
    await expect(
      addFmeaFailureMode(db, f.quality, {
        fmeaId: document.id,
        chainId: chain.id,
        libraryItemId: otherItem.id,
      }),
    ).rejects.toThrow("invalid_fmea_library_item");
    const mode = await addFmeaFailureMode(db, f.quality, {
      fmeaId: document.id,
      chainId: chain.id,
      libraryItemId: item.id,
    });
    await expect(
      addFmeaCause(db, f.quality, {
        fmeaId: document.id,
        modeId: mode.id,
        text: "Cause",
        characteristicId: other.characteristicId,
        occurrence: 2,
        detection: 2,
      }),
    ).rejects.toThrow("invalid_characteristic");
    await expect(
      addFmeaAction(db, f.quality, {
        fmeaId: document.id,
        causeId: randomUUID(),
        description: "Invalid",
        ownerUserId: other.quality.userId,
        dueDate: "2027-04-01",
        actionType: "both",
      }),
    ).rejects.toThrow("invalid_fmea_reference");
    const [stored] = await db.select().from(fmeaActions).where(eq(fmeaActions.fmeaId, document.id));
    expect(stored).toBeUndefined();
    await expect(
      addFmeaActionEvidence(db, f.quality, {
        fmeaId: document.id,
        actionId: randomUUID(),
        attachmentId: randomUUID(),
      }),
    ).rejects.toThrow("invalid_fmea_reference");
  });
});
