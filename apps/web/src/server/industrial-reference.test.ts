import { randomUUID } from "node:crypto";
import {
  auditEvents,
  characteristicClasses,
  characteristics,
  industrialCustomerClassifications,
  industrialImpactDecisions,
  industrialProcessSpecificationVersions,
  memberships,
  mobileWorkPackages,
  ppapClientProfiles,
  productRevisionApplicabilities,
  productRevisionContexts,
  productRevisions,
  products,
  projects,
  projectTeamMembers,
  sites,
  tenantRoles,
  tenants,
  users,
} from "@qualichain/db/schema";
import { createTestDatabase } from "@qualichain/db/test-utils";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { industrialAction } from "../actions/industrial-reference";
import { getCoreToolReference, listCoreToolProjectReferences } from "./core-tool-reference";
import { checkRule, pinRule } from "./customer-rules";
import { applicableRevision } from "./evidence-project";
import { createFmea } from "./fmea-services";
import {
  linkIndustrialArticleReference,
  saveIndustrialParty,
  versionIndustrialCustomerClassification,
  versionIndustrialCustomerRequirement,
} from "./industrial-catalogue";
import { analyzeIndustrialSpecification, decideIndustrialImpact } from "./industrial-impact";
import {
  listIndustrialProcessSpecificationVersions,
  versionIndustrialProcessSpecification,
} from "./industrial-process-specification";
import {
  archiveIndustrialArticle,
  attachIndustrialRevision,
  closeIndustrialApplicability,
  getIndustrialRevisionContext,
  listIndustrialRevisionsInScope,
  listIndustrialScopes,
  listIndustrialSpecificationHistory,
  listReusableIndustrialRevisions,
  listVisibleRevisionContexts,
  resolveIndustrialApplicability,
  scheduleIndustrialApplicability,
} from "./industrial-reference";
import {
  addIndustrialInfluence,
  convertIndustrialUnit,
  createIndustrialUnit,
  listIndustrialInfluences,
} from "./industrial-specification";
import {
  bulkUpdateIndustrialArticleType,
  deleteIndustrialView,
  listIndustrialSavedViews,
  saveIndustrialView,
} from "./industrial-table-actions";
import {
  addCalibration,
  assessInstrumentForSpc,
  createInstrument,
  createMsaRuleSet,
  recordMsaStudy,
} from "./msa-services";
import { assignScopedProjectRole, saveTenantRole } from "./organization-governance";
import { createPpapProfile } from "./ppap-services";
import {
  approveProductRevision,
  submitProductRevisionForReview,
} from "./product-revision-workflow";
import {
  createCharacteristic,
  createCustomerSymbol,
  createProduct,
  createProductRevision,
} from "./reference-services";
import type { Actor } from "./services";
import { requireRequestContext } from "./session";
import { ingestMeasurement, listMeasurements, recordCapabilityStudy } from "./spc-services";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("./session", () => ({ requireRequestContext: vi.fn() }));

const referencePermissions = [
  "reference:define",
  "reference:context_read",
  "reference:reuse",
  "reference:apply",
  "reference:history",
  "reference:archive",
] as const;

let database: Awaited<ReturnType<typeof createTestDatabase>>;

async function organization(slug: string) {
  const { db } = database;
  const tenantId = randomUUID();
  const userId = randomUUID();
  const qualityId = randomUUID();
  const projectUserId = randomUUID();
  const projectMemberId = randomUUID();
  const site1 = randomUUID();
  const site2 = randomUUID();
  const p1 = randomUUID();
  const p2 = randomUUID();
  const p3 = randomUUID();
  const classId = randomUUID();
  await db.insert(tenants).values({
    id: tenantId,
    slug,
    name: slug === "mega" ? "MEGA INDUSTRIES" : "ALT INDUSTRIES",
  });
  await db.insert(sites).values([
    { id: site1, tenantId, code: "KN-1", name: "Kénitra 1" },
    { id: site2, tenantId, code: "KN-2", name: "Kénitra 2" },
  ]);
  await db.insert(projects).values([
    { id: p1, tenantId, siteId: site1, code: "PRJ-1", name: "Faisceau ligne 1" },
    { id: p2, tenantId, siteId: site2, code: "PRJ-2", name: "Faisceau ligne 2" },
    { id: p3, tenantId, siteId: site1, code: "PRJ-3", name: "Faisceau pilote" },
  ]);
  await db.insert(users).values(
    [userId, qualityId, projectUserId].map((id, index) => ({
      id,
      email: `${slug}-${index}@example.test`,
      displayName: `${slug}-${index}`,
      passwordHash: "fixture-only",
    })),
  );
  await db.insert(memberships).values([
    { id: randomUUID(), userId, tenantId, role: "admin_client" },
    { id: randomUUID(), userId: qualityId, tenantId, role: "quality_engineer" },
    { id: projectMemberId, userId: projectUserId, tenantId, role: "operator", siteId: site1 },
  ]);
  await db
    .insert(characteristicClasses)
    .values({ id: classId, tenantId, code: "CC", label: "Critique" });
  const admin: Actor = {
    userId,
    tenantId,
    siteId: null,
    role: "admin_client",
    organizationPermissions: referencePermissions,
  };
  const quality: Actor = { userId: qualityId, tenantId, siteId: null, role: "quality_engineer" };
  const member: Actor = { userId: projectUserId, tenantId, siteId: site1, role: "operator" };
  await expect(
    saveTenantRole(db, admin, {
      name: "Invalid",
      description: "",
      status: "active",
      permissions: ["reference:apply"],
    }),
  ).rejects.toMatchObject({ code: "invalid_input" });
  await expect(
    saveTenantRole(db, admin, {
      name: "Invalid global delegation",
      description: "",
      status: "active",
      permissions: ["reference:define"],
    }),
  ).rejects.toMatchObject({ code: "invalid_input" });
  await saveTenantRole(db, admin, {
    name: "Référentiel projet",
    description: "",
    status: "active",
    permissions: ["apqp:read", "reference:context_read", "reference:reuse", "reference:apply"],
  });
  const [role] = await db.select().from(tenantRoles).where(eq(tenantRoles.tenantId, tenantId));
  if (!role) throw new Error("Missing project role");
  await assignScopedProjectRole(db, admin, p1, projectMemberId, role.id, false);
  const product = await createProduct(db, admin, {
    code: "CAB-001",
    name: "Faisceau électrique",
    itemType: "finished",
  });
  return { admin, quality, member, product, tenantId, classId, site1, site2, p1, p2, p3 };
}

async function approve(org: Awaited<ReturnType<typeof organization>>, revisionId: string) {
  const input = { productRevisionId: revisionId, comment: "Validation de recette" };
  await submitProductRevisionForReview(database.db, org.admin, input);
  await approveProductRevision(database.db, org.quality, { ...input, confirmed: true });
}

describe("industrial reference foundations on a fresh database", () => {
  it("keeps table views personal and changes an article selection atomically", async () => {
    const { db } = database;
    const first = await organization("views-first"),
      second = await organization("views-second");
    const query = {
      tableKind: "articles",
      name: "Composants",
      query: "filter=component&sort=desc&columns=1&column=name&scope=ignored",
    };
    await saveIndustrialView(db, first.admin, query);
    const [saved] = await listIndustrialSavedViews(db, first.admin, "articles");
    expect(saved?.filters).toEqual({
      filter: "component",
      sort: "desc",
      columns: true,
      column: ["name"],
      q: "",
      size: "10",
      status: "",
    });
    if (!saved) throw new Error("Saved view missing");
    expect(
      await listIndustrialSavedViews(
        db,
        { ...first.admin, userId: first.quality.userId },
        "articles",
      ),
    ).toEqual([]);
    await deleteIndustrialView(db, second.admin, { tableKind: "articles", id: saved.id });
    expect(await listIndustrialSavedViews(db, first.admin, "articles")).toHaveLength(1);
    const [own] = await db.select().from(products).where(eq(products.id, first.product.id));
    const [foreign] = await db.select().from(products).where(eq(products.id, second.product.id));
    if (!own || !foreign) throw new Error("Missing fixture article");
    const valid = { id: own.id, revision: own.updatedAt.toISOString() };
    const change = { itemType: "component", reason: "Reclassement test", articles: [valid] };
    await expect(
      bulkUpdateIndustrialArticleType(db, first.admin, {
        ...change,
        articles: [valid, { id: foreign.id, revision: foreign.updatedAt.toISOString() }],
      }),
    ).rejects.toMatchObject({ code: "industrial_article_conflict" });
    expect((await db.select().from(products).where(eq(products.id, own.id)))[0]?.itemType).toBe(
      own.itemType,
    );
    expect(await bulkUpdateIndustrialArticleType(db, first.admin, change)).toBe(1);
    await expect(bulkUpdateIndustrialArticleType(db, first.admin, change)).rejects.toMatchObject({
      code: "industrial_article_conflict",
    });
  });
  it("versions a process independently without rewriting the source revision or published references", async () => {
    const { db } = database;
    const org = await organization("detached-process"),
      other = await organization("detached-other");
    const revision = await createProductRevision(db, org.admin, {
      productId: org.product.id,
      revision: "A",
      projectId: org.p1,
      siteId: org.site1,
    });
    const process = await createCharacteristic(db, org.admin, {
      productRevisionId: revision.id,
      classId: org.classId,
      code: "TEMP-10",
      name: "Température de formage",
      kind: "process",
      nominalValue: 20,
      unit: "°C",
    });
    const product = await createCharacteristic(db, org.admin, {
      productRevisionId: revision.id,
      classId: org.classId,
      code: "PROD-20",
      name: "Produit",
      kind: "product",
    });
    const context = await attachIndustrialRevision(db, org.admin, {
      siteId: org.site1,
      projectId: org.p1,
      revisionId: revision.id,
    });
    await approve(org, revision.id);
    const input = {
      sourceSpecificationId: process.id,
      expectedVersion: 0,
      changeReason: "Essai méthode",
      name: "Température de formage",
      unit: "°C",
      specificationMode: "symmetric",
      nominalValue: 22,
      upperDeviation: 2,
    };
    await expect(
      versionIndustrialProcessSpecification(db, org.admin, {
        ...input,
        sourceSpecificationId: product.id,
      }),
    ).rejects.toMatchObject({ code: "industrial_process_identity_required" });
    await expect(
      versionIndustrialProcessSpecification(db, other.admin, input),
    ).rejects.toMatchObject({ status: 404 });
    const first = await versionIndustrialProcessSpecification(db, org.admin, input);
    const second = await versionIndustrialProcessSpecification(db, org.admin, {
      ...input,
      expectedVersion: 1,
      nominalValue: 23,
    });
    expect(first.definition).toMatchObject({ lowerLimit: 20, upperLimit: 24 });
    expect(second.definition).toMatchObject({ lowerLimit: 21, upperLimit: 25 });
    await expect(versionIndustrialProcessSpecification(db, org.admin, input)).rejects.toMatchObject(
      { code: "industrial_catalogue_conflict" },
    );
    await expect(
      db
        .update(industrialProcessSpecificationVersions)
        .set({ name: "Tentative" })
        .where(eq(industrialProcessSpecificationVersions.id, first.id)),
    ).rejects.toThrow();
    expect(
      (await listIndustrialProcessSpecificationVersions(db, org.admin, process.id))?.versions.map(
        (row) => row.id,
      ),
    ).toEqual([second.id, first.id]);
    const current = await getCoreToolReference(db, org.admin, {
      projectId: org.p1,
      contextId: context.id,
      module: "apqp",
    });
    expect(current.specifications.find((row) => row.id === process.id)?.nominalValue).toBe(20);
    expect(current.processWorkingVersions[0]).toMatchObject({
      id: second.id,
      sourceSpecificationId: process.id,
      version: 2,
    });
  });
  it("pins a project specification and exposes customer classifications to authorized Core Tools", async () => {
    const { db } = database;
    const org = await organization("tool-reference");
    const other = await organization("tool-foreign");
    const draft = await createProductRevision(db, org.admin, {
      productId: org.product.id,
      revision: "A",
      projectId: org.p1,
      siteId: org.site1,
    });
    const context = await attachIndustrialRevision(db, org.admin, {
      siteId: org.site1,
      projectId: org.p1,
      revisionId: draft.id,
    });
    const client = await saveIndustrialParty(db, org.admin, {
      kind: "customer",
      code: "CLIENT-01",
      name: "Client autorisé",
    });
    const unrelated = await saveIndustrialParty(db, org.admin, {
      kind: "customer",
      code: "CLIENT-02",
      name: "Autre client",
    });
    await linkIndustrialArticleReference(db, org.admin, {
      productId: org.product.id,
      partyId: client.id,
      reference: "ARTICLE-01",
    });
    const requirement = await versionIndustrialCustomerRequirement(db, org.admin, {
      customerId: client.id,
      expectedVersion: 0,
      code: "PC-01",
      module: "spc",
      title: "Suivi coté",
      content: "Exigence de démonstration",
    });
    const symbol = await createCustomerSymbol(db, org.admin, {
      code: "SIG",
      label: "Symbole fictif",
    });
    const characteristic = await createCharacteristic(db, org.admin, {
      productRevisionId: draft.id,
      classId: org.classId,
      code: "SPEC-01",
      name: "Largeur",
      unit: "mm",
      customerSymbolId: symbol.id,
      customerRequirementId: requirement.id,
    });
    const classification = {
      customerId: client.id,
      expectedVersion: 0,
      code: "SPECIAL-01",
      classId: org.classId,
      label: "Sécurité client",
      symbol: "S",
      requirementId: requirement.id,
    };
    const first = await versionIndustrialCustomerClassification(db, org.admin, classification);
    const second = await versionIndustrialCustomerClassification(db, org.admin, {
      ...classification,
      expectedVersion: 1,
      symbol: "S2",
    });
    await expect(
      versionIndustrialCustomerClassification(db, org.admin, classification),
    ).rejects.toMatchObject({ code: "industrial_catalogue_conflict" });
    await expect(
      versionIndustrialCustomerClassification(db, org.admin, {
        ...classification,
        customerId: unrelated.id,
      }),
    ).rejects.toMatchObject({ code: "industrial_catalogue_reference" });
    await expect(
      db
        .update(industrialCustomerClassifications)
        .set({ symbol: "D" })
        .where(eq(industrialCustomerClassifications.id, first.id)),
    ).rejects.toThrow();
    const customerInput = {
      customerId: client.id,
      code: "PPAP-REQ",
      module: "ppap",
      title: "Client PPAP",
      content: "Fixture matrix",
    };
    const original = await versionIndustrialCustomerRequirement(db, org.admin, {
      ...customerInput,
      expectedVersion: 0,
    });
    const profile = await createPpapProfile(db, org.admin, {
      requirementId: original.id,
      code: "BIND",
      name: "Test matrix",
      version: 1,
      elements: [{ code: "manual", label: "Manual", sourceKind: "manual", sequence: 1 }],
      levels: [{ level: 1, label: "Test", requiredElementCodes: ["manual"] }],
    });
    const updated = await versionIndustrialCustomerRequirement(db, org.admin, {
      ...customerInput,
      expectedVersion: 1,
      content: "New matrix",
    });
    const [pinned] = await db
      .select()
      .from(ppapClientProfiles)
      .where(eq(ppapClientProfiles.id, profile.profileId));
    expect(pinned?.requirementId).toBe(original.id);
    await expect(
      db
        .update(ppapClientProfiles)
        .set({ requirementId: updated.id })
        .where(eq(ppapClientProfiles.id, profile.profileId)),
    ).rejects.toThrow();
    const binding = await pinRule(db, org.admin, "spc", requirement.id);
    expect(binding).toEqual({ requirementId: requirement.id, classificationIds: [second.id] });
    await expect(
      pinRule(db, { ...org.admin, siteId: org.site1 }, "spc", requirement.id),
    ).rejects.toThrow("customer_rule_invalid");
    await expect(pinRule(db, other.admin, "spc", requirement.id)).rejects.toThrow(
      "customer_rule_invalid",
    );
    await expect(pinRule(db, org.admin, "control_plan", requirement.id)).rejects.toThrow(
      "customer_rule_invalid",
    );
    await expect(checkRule(db, org.admin, requirement.id, draft.id)).resolves.toBeUndefined();
    await expect(checkRule(db, other.admin, requirement.id, draft.id)).rejects.toThrow(
      "customer_rule_invalid",
    );
    const input = { projectId: org.p1, contextId: context.id, customerId: client.id };
    await expect(
      listCoreToolProjectReferences(db, org.admin, org.p1, "apqp"),
    ).resolves.toMatchObject([
      { contextId: context.id, revisionId: draft.id, code: org.product.code },
    ]);
    await expect(listCoreToolProjectReferences(db, org.admin, org.p2, "apqp")).resolves.toEqual([]);
    await expect(
      listCoreToolProjectReferences(db, other.admin, org.p1, "apqp"),
    ).rejects.toMatchObject({ status: 404 });
    for (const module of ["apqp", "fmea", "control_plan", "msa", "ppap"] as const) {
      const snapshot = await getCoreToolReference(db, org.admin, { ...input, module });
      expect(snapshot.specifications.map((row) => row.id)).toEqual([characteristic.id]);
      expect(snapshot.specifications[0]).toMatchObject({
        customerSymbol: "SIG",
        classId: org.classId,
        requirementId: requirement.id,
        requirementCode: "PC-01",
        requirementVersion: 1,
      });
      expect(snapshot.availableCustomers).toEqual([{ id: client.id, name: client.name }]);
      expect(snapshot.classifications).toMatchObject([
        { id: second.id, version: 2, symbol: "S2", requirementId: requirement.id },
      ]);
      expect(snapshot.requirements).toHaveLength(module === "ppap" ? 1 : 0);
    }
    const [qualityMembership] = await db
      .select({ id: memberships.id })
      .from(memberships)
      .where(eq(memberships.userId, org.quality.userId));
    if (!qualityMembership) throw new Error("Missing quality membership");
    await db.insert(projectTeamMembers).values({
      id: randomUUID(),
      tenantId: org.tenantId,
      projectId: org.p1,
      membershipId: qualityMembership.id,
    });
    const spc = await getCoreToolReference(
      db,
      { ...org.quality, organizationPermissions: referencePermissions },
      { ...input, module: "spc" },
    );
    expect(spc.requirements).toMatchObject([{ id: requirement.id, version: 1 }]);
    const newer = await versionIndustrialCustomerClassification(db, org.admin, {
      ...classification,
      expectedVersion: 2,
      symbol: "S3",
    });
    expect((await pinRule(db, org.admin, "spc", requirement.id)).classificationIds).toEqual([
      newer.id,
    ]);
    expect(binding.classificationIds).toEqual([second.id]);
    await expect(
      getCoreToolReference(db, other.admin, { ...input, module: "ppap" }),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      getCoreToolReference(db, org.admin, { ...input, projectId: org.p2, module: "apqp" }),
    ).rejects.toMatchObject({ code: "invalid_revision_context" });
    await expect(
      getCoreToolReference(db, org.admin, { ...input, customerId: unrelated.id, module: "apqp" }),
    ).rejects.toMatchObject({ status: 404 });
  });
  it("keeps MSA studies, readings and capability separate on a reused specification", async () => {
    const { db } = database;
    const org = await organization("multi-evidence");
    const { admin, tenantId, site1, p1, p3 } = org;
    const quality = { ...org.quality, organizationPermissions: referencePermissions };
    const [member] = await db
      .select()
      .from(memberships)
      .where(eq(memberships.userId, quality.userId));
    if (!member) throw Error("fixture");
    for (const projectId of [p1, p3])
      await db
        .insert(projectTeamMembers)
        .values({ id: randomUUID(), tenantId, projectId, membershipId: member.id });
    const draft = await createProductRevision(db, admin, {
      productId: org.product.id,
      revision: "A",
      projectId: p1,
      siteId: site1,
    });
    const spec = await createCharacteristic(db, admin, {
      productRevisionId: draft.id,
      classId: org.classId,
      code: "D1",
      name: "Diameter",
      unit: "mm",
      nominalValue: 10,
      lowerLimit: 9,
      upperLimit: 11,
    });
    await approve(org, draft.id);
    const instrument = await createInstrument(db, admin, {
      siteId: site1,
      code: "TEST",
      name: "Gauge",
      resolution: 0.01,
      unit: "mm",
    });
    const ref = { instrumentId: instrument.id, characteristicId: spec.id };
    const date = (d: number) => new Date(Date.now() + d * 86400000).toISOString().slice(0, 10);
    await addCalibration(db, admin, {
      instrumentId: instrument.id,
      performedAt: date(-2),
      dueAt: date(10),
      passed: true,
      certificate: "test",
    });
    const rules = await createMsaRuleSet(db, admin, {
      code: "FIXTURE",
      version: 1,
      provenance: "Fixture only",
      validated: true,
      ndcFactor: 1.41,
      maxPercentRr: 50,
      minKappa: 0.9,
    });
    const input = {
      ...ref,
      ruleSetId: rules.id,
      kind: "attribute" as const,
      observations: [
        { part: "A", appraiser: "X", trial: 1, reference: "OK", result: "OK" },
        { part: "B", appraiser: "X", trial: 1, reference: "KO", result: "KO" },
      ],
    };
    await recordMsaStudy(db, admin, input);
    const shared = { ...ref, projectId: p3 };
    await expect(recordMsaStudy(db, admin, { ...input, projectId: p3 })).rejects.toThrow();
    await attachIndustrialRevision(db, admin, {
      siteId: site1,
      projectId: p3,
      revisionId: draft.id,
    });
    expect((await assessInstrumentForSpc(db, quality, { ...shared, at: new Date() })).allowed).toBe(
      false,
    );
    await recordMsaStudy(db, admin, { ...input, projectId: p3 });
    await expect(
      assessInstrumentForSpc(db, org.quality, { ...shared, at: new Date() }),
    ).rejects.toThrow();
    for (const [i, value] of [10, 9.9, 10.2, 10.1].entries())
      await ingestMeasurement(db, quality, {
        ...shared,
        value,
        unit: "mm",
        precision: 0.01,
        lot: "SYNTHETIC",
        measuredAt: new Date(Date.now() + 60000 + i * 1000),
        clientMutationId: `multi-${i}`,
      });
    expect(await listMeasurements(db, quality, ref)).toEqual([]);
    await expect(recordCapabilityStudy(db, quality, { ...ref, d2: 1.128 })).rejects.toThrow(
      "spc_insufficient_measurements",
    );
    expect(
      (await recordCapabilityStudy(db, quality, { ...shared, d2: 1.128 })).result.sampleSize,
    ).toBe(4);
  });
  it("finds exact project and mobile dependencies of the prior specification and records a justified decision", async () => {
    const { db } = database;
    const org = await organization("mega-impact");
    const other = await organization("alt-impact");
    const a = await createProductRevision(db, org.admin, {
      productId: org.product.id,
      revision: "A",
      siteId: org.site1,
      projectId: org.p1,
    });
    const input = {
      productRevisionId: a.id,
      classId: org.classId,
      code: "IMPACT-01",
      name: "Dimension de montage",
      nominalValue: 12,
      lowerLimit: 11,
      upperLimit: 13,
    };
    const original = await createCharacteristic(db, org.admin, input);
    await approve(org, a.id);
    const packetId = randomUUID();
    await db.insert(mobileWorkPackages).values({
      id: packetId,
      tenantId: org.tenantId,
      projectId: org.p1,
      siteId: org.site1,
      version: 1,
      etag: "impact-fixture",
      payload: { characteristics: [{ id: original.id }] },
      generatedByUserId: org.admin.userId,
    });
    const successorRevision = await createProductRevision(db, org.admin, {
      productId: org.product.id,
      revision: "B",
      siteId: org.site1,
    });
    const successor = await createCharacteristic(db, org.admin, {
      ...input,
      productRevisionId: successorRevision.id,
      previousSpecificationId: original.id,
      changeReason: "Changement client",
      upperLimit: 12.5,
    });
    const impact = await analyzeIndustrialSpecification(db, org.admin, successor.id);
    expect(impact?.source.id).toBe(original.id);
    expect(impact?.changes).toEqual([{ field: "upperLimit", previous: 13, next: 12.5 }]);
    expect(impact?.apqp).toEqual([{ projectId: org.p1 }]);
    expect(impact?.mobile).toEqual([{ id: packetId, projectId: org.p1, version: 1 }]);
    expect(impact?.issues).toContainEqual({
      code: "special_without_operation",
      sourceId: original.id,
    });
    expect(await analyzeIndustrialSpecification(db, other.admin, successor.id)).toBeNull();
    const decision = {
      successorId: successor.id,
      projectId: org.p1,
      decision: "dismissed",
      impactReason: "Stock historique traité sur A",
    };
    await expect(
      decideIndustrialImpact(db, org.admin, { ...decision, projectId: org.p2 }),
    ).rejects.toMatchObject({ code: "industrial_impact_conflict" });
    await expect(
      decideIndustrialImpact(db, org.admin, { ...decision, impactReason: "" }),
    ).rejects.toThrow();
    const saved = await decideIndustrialImpact(db, org.admin, decision);
    await expect(decideIndustrialImpact(db, org.admin, decision)).rejects.toMatchObject({
      code: "industrial_impact_conflict",
    });
    await expect(
      db.delete(industrialImpactDecisions).where(eq(industrialImpactDecisions.id, saved.id)),
    ).rejects.toThrow();
    const [after] = await db
      .select()
      .from(characteristics)
      .where(eq(characteristics.id, original.id));
    expect(after?.upperLimit).toBe(13);
    const fmeaInput = {
      projectId: org.p1,
      productRevisionId: successorRevision.id,
      type: "pfmea" as const,
      code: "PFMEA-REF",
      name: "Révision réutilisée",
      description: null,
    };
    await expect(createFmea(db, org.admin, fmeaInput)).rejects.toMatchObject({
      code: "invalid_product_revision",
    });
    await approve(org, successorRevision.id);
    await attachIndustrialRevision(db, org.admin, {
      siteId: org.site1,
      projectId: org.p1,
      revisionId: successorRevision.id,
    });
    await expect(
      createFmea(db, { ...org.admin, organizationPermissions: [] }, fmeaInput),
    ).rejects.toMatchObject({ code: "invalid_product_revision" });
    expect(await createFmea(db, org.admin, fmeaInput)).toBeTruthy();
  });
  it("keeps exact historical bounds and enforces unit dimensions and influence scope", async () => {
    const { db } = database;
    const org = await organization("mega-spec");
    const foreign = await organization("foreign-spec");
    const mm = await createIndustrialUnit(db, org.admin, {
      code: "MM",
      symbol: "mm",
      dimension: "LENGTH",
      scaleToBase: "0,001",
    });
    const cm = await createIndustrialUnit(db, org.admin, {
      code: "CM",
      symbol: "cm",
      dimension: "LENGTH",
      scaleToBase: "0,01",
    });
    const kg = await createIndustrialUnit(db, org.admin, {
      code: "KG",
      symbol: "kg",
      dimension: "MASS",
      scaleToBase: "1",
    });
    const otherUnit = await createIndustrialUnit(db, foreign.admin, {
      code: "MM",
      symbol: "mm",
      dimension: "LENGTH",
      scaleToBase: "0.001",
    });
    expect(
      await convertIndustrialUnit(db, org.admin, { fromId: mm, toId: cm, value: "12,5" }),
    ).toEqual({ value: "1.25", symbol: "cm" });
    for (const toId of [kg, otherUnit])
      await expect(
        convertIndustrialUnit(db, org.admin, { fromId: mm, toId, value: "1" }),
      ).rejects.toMatchObject({ code: "industrial_unit_incompatible" });
    const a = await createProductRevision(db, org.admin, {
      productId: org.product.id,
      revision: "A",
    });
    const input = {
      productRevisionId: a.id,
      classId: org.classId,
      code: "SIZE",
      name: "Dimension",
      nominalValue: 10,
      specificationMode: "asymmetric" as const,
      lowerDeviation: 1,
      upperDeviation: 2,
      unitId: mm,
    };
    await expect(
      createCharacteristic(db, org.admin, { ...input, unitId: otherUnit }),
    ).rejects.toMatchObject({ code: "industrial_catalogue_reference" });
    const first = await createCharacteristic(db, org.admin, { ...input, kind: "product" });
    const process = await createCharacteristic(db, org.admin, {
      productRevisionId: a.id,
      classId: org.classId,
      code: "TEMP",
      name: "Température",
      kind: "process",
      specificationMode: "maximum",
      upperLimit: 90,
    });
    const influence = {
      processIdentityId: process.id,
      productIdentityId: first.id,
      reason: "Dilatation",
    };
    await addIndustrialInfluence(db, org.admin, influence);
    await expect(
      addIndustrialInfluence(db, org.admin, { ...influence, processIdentityId: first.id }),
    ).rejects.toMatchObject({ code: "industrial_catalogue_reference" });
    expect(await listIndustrialInfluences(db, foreign.admin, first.id)).toEqual([]);
    await approve(org, a.id);
    const b = await createProductRevision(db, org.admin, {
      productId: org.product.id,
      revision: "B",
    });
    const next = await createCharacteristic(db, org.admin, {
      ...input,
      productRevisionId: b.id,
      previousSpecificationId: first.id,
      changeReason: "Nouvelle exigence",
      upperDeviation: 3,
    });
    const history = await listIndustrialSpecificationHistory(db, org.admin, first.id);
    expect(
      history.map(({ specification }) => [
        specification.id,
        specification.lowerLimit,
        specification.upperLimit,
      ]),
    ).toEqual([
      [first.id, 9, 12],
      [next.id, 9, 13],
    ]);
  });
  beforeAll(async () => {
    database = await createTestDatabase();
  });
  afterAll(async () => {
    await database?.client.close();
  });

  it("checks direct form actions and leaves shared definitions under organization control", async () => {
    const { db } = database;
    const org = await organization("form-actions");
    const definitionOnly = {
      ...org.admin,
      role: "auditor" as const,
      organizationPermissions: ["reference:define"] as const,
    };
    const newArticle = await createProduct(db, definitionOnly, {
      code: "IND-002",
      name: "Article indépendant",
    });
    await expect(
      createProductRevision(db, definitionOnly, { productId: newArticle.id, revision: "A" }),
    ).resolves.toMatchObject({ revision: "A" });
    const [initial] = await db.select().from(products).where(eq(products.id, org.product.id));
    if (!initial) throw new Error("Missing test article");
    const form = new FormData();
    form.set("productId", initial.id);
    form.set("expectedUpdatedAt", initial.updatedAt.toISOString());
    form.set("name", "  ");
    vi.mocked(requireRequestContext).mockResolvedValue({ db, actor: org.admin } as Awaited<
      ReturnType<typeof requireRequestContext>
    >);
    expect(await industrialAction("edit", {}, form)).toMatchObject({
      fieldErrors: { name: expect.any(String) },
    });
    form.set("name", "Faisceau modifié");
    vi.mocked(requireRequestContext).mockResolvedValue({ db, actor: org.member } as Awaited<
      ReturnType<typeof requireRequestContext>
    >);
    expect(await industrialAction("edit", {}, form)).toEqual({ error: "forbidden" });
    expect(await industrialAction("archive", {}, form)).toMatchObject({ error: "invalid_input" });
    form.set("reason", "Essai");
    expect(await industrialAction("archive", {}, form)).toEqual({ error: "forbidden" });
    vi.mocked(requireRequestContext).mockResolvedValue({ db, actor: org.admin } as Awaited<
      ReturnType<typeof requireRequestContext>
    >);
    expect(await industrialAction("edit", {}, form)).toEqual({ success: "saved" });
    expect(await industrialAction("edit", {}, form)).toEqual({
      error: "industrial_article_conflict",
    });
    const [edited] = await db.select().from(products).where(eq(products.id, initial.id));
    expect(edited).toMatchObject({
      name: "Faisceau modifié",
      code: initial.code,
      status: "active",
    });
  });

  it("reuses stable article/specification identities with exact, locked snapshots across sites and projects", async () => {
    const { db } = database;
    const mega = await organization("mega");
    const other = await organization("alt");
    const { admin, member, product, classId, site1, site2, p1, p2, p3, tenantId } = mega;
    expect(other.product.id).not.toEqual(product.id);
    const a = await createProductRevision(db, admin, {
      productId: product.id,
      revision: "A",
      siteId: site1,
      projectId: p1,
    });
    const base = {
      classId,
      code: "CAR-001",
      name: "Hauteur de sertissage",
      unit: "mm",
      nominalValue: 1.8,
    };
    const first = await createCharacteristic(db, admin, {
      ...base,
      productRevisionId: a.id,
      kind: "product",
      lowerLimit: 1.75,
      upperLimit: 1.85,
    });
    await approve(mega, a.id);
    const b = await createProductRevision(db, admin, {
      productId: product.id,
      revision: "B",
      previousRevisionId: a.id,
      changeReason: "Tolérance resserrée",
    });
    const nextSpec = {
      ...base,
      productRevisionId: b.id,
      previousSpecificationId: first.id,
      changeReason: "Tolérance resserrée",
      lowerLimit: 1.78,
      upperLimit: 1.82,
    };
    await expect(createCharacteristic(db, member, nextSpec)).rejects.toMatchObject({
      code: "forbidden",
    });
    await expect(
      createCharacteristic(db, { ...admin, organizationPermissions: [] }, nextSpec),
    ).rejects.toMatchObject({ code: "forbidden" });
    const second = await createCharacteristic(db, admin, nextSpec);
    await approve(mega, b.id);
    const c = await createProductRevision(db, admin, {
      productId: product.id,
      revision: "C",
      previousRevisionId: b.id,
      changeReason: "Variante en étude",
    });
    const visualSpec = await createCharacteristic(db, admin, {
      productRevisionId: c.id,
      classId,
      code: "CAR-002",
      name: "Aspect de la gaine",
      kind: "process",
      acceptanceCriterion: "Absence de déchirure visible",
      sourceReference: "Plan CAB-001 C",
    });
    const otherRevision = await createProductRevision(db, other.admin, {
      productId: other.product.id,
      revision: "A",
    });
    const otherSpec = await createCharacteristic(db, other.admin, {
      ...base,
      classId: other.classId,
      productRevisionId: otherRevision.id,
    });
    expect(otherSpec.id).not.toEqual(first.id);
    const history = await listIndustrialSpecificationHistory(db, admin, first.id);
    expect(
      history.map(({ specification, revisionStatus }) => [
        specification.id,
        specification.identityId,
        specification.specificationVersion,
        specification.lowerLimit,
        specification.upperLimit,
        revisionStatus,
      ]),
    ).toEqual([
      [first.id, first.id, 1, 1.75, 1.85, "approved"],
      [second.id, first.id, 2, 1.78, 1.82, "approved"],
    ]);
    expect(await listIndustrialSpecificationHistory(db, other.admin, first.id)).toEqual([]);
    await expect(listIndustrialSpecificationHistory(db, member, first.id)).rejects.toMatchObject({
      code: "forbidden",
    });

    const mainScope = { siteId: site1, projectId: p1 };
    const secondScope = { siteId: site2, projectId: p2 };
    const pilotScope = { siteId: site1, projectId: p3 };
    const a1 = await attachIndustrialRevision(db, member, { revisionId: a.id, ...mainScope });
    const a2 = await attachIndustrialRevision(db, admin, { revisionId: a.id, ...secondScope });
    await expect(
      attachIndustrialRevision(db, member, { revisionId: b.id, ...mainScope }),
    ).rejects.toMatchObject({ code: "invalid_product_revision" });
    const bSite = await attachIndustrialRevision(db, admin, { revisionId: b.id, siteId: site1 });
    expect(await listIndustrialScopes(db, member)).toMatchObject([
      { siteId: site1, projectId: p1 },
    ]);
    expect(await listReusableIndustrialRevisions(db, member, mainScope)).toMatchObject([
      { id: b.id },
    ]);
    await expect(listReusableIndustrialRevisions(db, member, secondScope)).rejects.toMatchObject({
      code: "forbidden",
    });
    const b1 = await attachIndustrialRevision(db, member, { revisionId: b.id, ...mainScope });
    const b3 = await attachIndustrialRevision(db, admin, { revisionId: b.id, ...pilotScope });
    expect(await listVisibleRevisionContexts(db, member, b.id)).toMatchObject([{ id: b1.id }]);
    const c2 = await attachIndustrialRevision(db, admin, { revisionId: c.id, ...secondScope });
    expect(await attachIndustrialRevision(db, member, { revisionId: b.id, ...mainScope })).toEqual(
      b1,
    );
    expect(
      (await listIndustrialRevisionsInScope(db, member, mainScope)).map((row) => row.productId),
    ).toEqual([product.id, product.id]);
    await expect(getIndustrialRevisionContext(db, member, a2.id)).rejects.toMatchObject({
      code: "forbidden",
    });
    await expect(getIndustrialRevisionContext(db, member, b3.id)).rejects.toMatchObject({
      code: "forbidden",
    });
    await expect(getIndustrialRevisionContext(db, other.admin, a1.id)).rejects.toMatchObject({
      code: "invalid_revision_context",
    });
    await expect(
      attachIndustrialRevision(db, admin, { revisionId: otherRevision.id, ...mainScope }),
    ).rejects.toMatchObject({ code: "invalid_product_revision" });
    await expect(
      attachIndustrialRevision(db, admin, { revisionId: b.id, siteId: site2, projectId: p1 }),
    ).rejects.toMatchObject({ code: "invalid_project" });
    expect((await getIndustrialRevisionContext(db, member, b1.id)).specifications[0]).toMatchObject(
      { id: second.id, identityId: first.id },
    );
    expect((await getIndustrialRevisionContext(db, admin, c2.id)).specifications[0]).toMatchObject({
      id: visualSpec.id,
      kind: "qualitative",
      acceptanceCriterion: "Absence de déchirure visible",
    });

    const on = "2099-01-01";
    const resolver = { ...mainScope, productId: product.id, on };
    expect(await resolveIndustrialApplicability(db, member, resolver)).toBeNull();
    const plan = { startsOn: on, reason: "Ordre de fabrication de recette" };
    await expect(
      scheduleIndustrialApplicability(db, admin, { ...plan, contextId: c2.id }),
    ).rejects.toMatchObject({ code: "industrial_revision_not_approved" });
    await expect(
      scheduleIndustrialApplicability(db, member, { ...plan, contextId: a2.id }),
    ).rejects.toMatchObject({ code: "forbidden" });
    const batch = await Promise.allSettled([
      scheduleIndustrialApplicability(db, member, { ...plan, contextId: a1.id }),
      scheduleIndustrialApplicability(db, admin, { ...plan, contextId: b1.id }),
    ]);
    expect(batch.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const rejected = batch.find((result) => result.status === "rejected");
    expect(rejected).toMatchObject({
      status: "rejected",
      reason: { code: "industrial_applicability_overlap" },
    });
    const applied = await resolveIndustrialApplicability(db, member, resolver);
    if (!applied) throw new Error("Missing applicability record");
    const scheduleProject = { id: p1, siteId: site1 };
    const match = applied.contextId === a1.id ? a.id : b.id;
    expect(await applicableRevision(db, admin, scheduleProject, match, new Date(on))).toBe(true);
    expect(
      await applicableRevision(
        db,
        admin,
        scheduleProject,
        match === a.id ? b.id : a.id,
        new Date(on),
      ),
    ).toBe(false);
    expect(
      await applicableRevision(db, admin, scheduleProject, match, new Date("2098-12-31")),
    ).toBe(false);
    expect([a.id, b.id]).toContain(applied.revisionId);
    await scheduleIndustrialApplicability(db, admin, { ...plan, contextId: a2.id });
    await scheduleIndustrialApplicability(db, admin, {
      ...plan,
      contextId: b3.id,
      endsOn: "2099-02-01",
    });
    await expect(
      scheduleIndustrialApplicability(db, admin, { ...plan, contextId: bSite.id }),
    ).rejects.toMatchObject({ code: "industrial_applicability_overlap" });

    const close = {
      applicabilityId: applied.id,
      expectedEndsOn: null,
      closesOn: "2099-02-01",
      reason: "Bascule de série",
    };
    await closeIndustrialApplicability(db, member, close);
    await expect(closeIndustrialApplicability(db, member, close)).rejects.toMatchObject({
      code: "industrial_applicability_conflict",
    });
    await scheduleIndustrialApplicability(db, admin, {
      ...plan,
      startsOn: close.closesOn,
      contextId: bSite.id,
    });
    expect(
      (await resolveIndustrialApplicability(db, member, { ...resolver, on: close.closesOn }))
        ?.revisionId,
    ).toBe(b.id);

    await expect(
      db
        .delete(productRevisionApplicabilities)
        .where(eq(productRevisionApplicabilities.id, applied.id)),
    ).rejects.toThrow();
    await expect(
      db.delete(productRevisionContexts).where(eq(productRevisionContexts.id, a1.id)),
    ).rejects.toThrow();
    await expect(
      db.delete(characteristics).where(eq(characteristics.id, first.id)),
    ).rejects.toThrow();
    await expect(
      db.delete(characteristics).where(eq(characteristics.id, visualSpec.id)),
    ).rejects.toThrow();
    await expect(
      db
        .update(productRevisions)
        .set({ label: "Mutation interdite" })
        .where(eq(productRevisions.id, a.id)),
    ).rejects.toThrow();
    await expect(
      db.insert(productRevisionContexts).values({
        id: randomUUID(),
        tenantId,
        productId: other.product.id,
        productRevisionId: otherRevision.id,
        siteId: site1,
      }),
    ).rejects.toThrow();
    await expect(
      db.insert(productRevisionContexts).values({
        id: randomUUID(),
        tenantId,
        productId: product.id,
        productRevisionId: a.id,
        siteId: site2,
        projectId: p1,
      }),
    ).rejects.toThrow();

    const [article] = await db.select().from(products).where(eq(products.id, product.id));
    if (!article) throw new Error("Missing article");
    const archive = {
      productId: product.id,
      expectedUpdatedAt: article.updatedAt,
      reason: "Fin de vie",
    };
    await expect(archiveIndustrialArticle(db, member, archive)).rejects.toMatchObject({
      code: "forbidden",
    });
    await expect(
      archiveIndustrialArticle(db, admin, { ...archive, expectedUpdatedAt: new Date(0) }),
    ).rejects.toMatchObject({ code: "industrial_article_conflict" });
    expect(await archiveIndustrialArticle(db, admin, archive)).toMatchObject({
      status: "archived",
    });
    await expect(db.delete(products).where(eq(products.id, product.id))).rejects.toThrow();
    const events = await db.select().from(auditEvents).where(eq(auditEvents.tenantId, tenantId));
    expect(events.map((event) => event.action)).toEqual(
      expect.arrayContaining([
        "reference.revision_attached",
        "reference.applicability_scheduled",
        "reference.applicability_closed",
        "reference.article_archived",
      ]),
    );
  });
});
