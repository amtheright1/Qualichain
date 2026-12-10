import { randomUUID } from "node:crypto";
import { hashPassword } from "@qualichain/auth";
import { ensureApqpDemoTemplate } from "@qualichain/db/apqp-template";
import type { Database } from "@qualichain/db/client";
import {
  auditEvents,
  characteristicClasses,
  characteristics,
  fmeaCauses,
  fmeaChangeProposals,
  fmeaFailureChains,
  fmeaNonconformities,
  fmeas,
  memberships,
  productRevisions,
  products,
  sites,
  tenants,
  users,
} from "@qualichain/db/schema";
import { createTestDatabase } from "@qualichain/db/test-utils";
import { and, eq } from "drizzle-orm";
import ExcelJS from "exceljs";
import { PDFDocument } from "pdf-lib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createProjectFromTemplate, listApqpTemplates } from "./apqp-services";
import {
  createFmeaExport,
  downloadFmeaExport,
  listFmeaExports,
  listFmeaExportTemplates,
} from "./fmea-export";
import {
  addFmeaCause,
  addFmeaFailureChain,
  addFmeaFailureMode,
  addFmeaFunction,
  addFmeaStructureNode,
  createFmea,
  createFmeaRatingProfile,
} from "./fmea-services";
import {
  createFmeaProposal,
  listFmeaProposals,
  reviewFmeaProposal,
  transitionFmea,
} from "./fmea-workflow";
import { ensureReferenceCatalog } from "./reference-services";
import type { Actor } from "./services";

let db: Database, close: () => Promise<void>, hash: string;
type Fixture = {
  author: Actor;
  reviewer: Actor;
  other: Actor;
  admin: Actor;
  id: string;
  projectId: string;
  chainId: string;
  characteristicId: string;
  tenantId: string;
};
async function fixture(slug: string): Promise<Fixture> {
  const tenantId = randomUUID(),
    siteId = randomUUID(),
    managerId = randomUUID(),
    qualityId = randomUUID(),
    otherId = randomUUID(),
    adminId = randomUUID(),
    qualityMembership = randomUUID();
  await db.insert(tenants).values({ id: tenantId, slug, name: slug });
  await db.insert(sites).values({ id: siteId, tenantId, code: "FMEA", name: slug });
  await db.insert(users).values([
    {
      id: managerId,
      email: `${slug}.manager@test.local`,
      displayName: "Manager",
      passwordHash: hash,
    },
    {
      id: qualityId,
      email: `${slug}.quality@test.local`,
      displayName: "Quality",
      passwordHash: hash,
    },
    { id: otherId, email: `${slug}.other@test.local`, displayName: "Other", passwordHash: hash },
    { id: adminId, email: `${slug}.admin@test.local`, displayName: "Admin", passwordHash: hash },
  ]);
  await db.insert(memberships).values([
    { id: randomUUID(), tenantId, siteId, role: "project_manager", userId: managerId },
    { id: qualityMembership, tenantId, siteId, role: "quality_engineer", userId: qualityId },
    { id: randomUUID(), tenantId, siteId, role: "methods", userId: otherId },
    { id: randomUUID(), tenantId, siteId: null, role: "admin_client", userId: adminId },
  ]);
  const author: Actor = { userId: managerId, tenantId, siteId, role: "project_manager" };
  const reviewer: Actor = { userId: qualityId, tenantId, siteId, role: "quality_engineer" };
  const other: Actor = { userId: otherId, tenantId, siteId, role: "methods" };
  const admin: Actor = { userId: adminId, tenantId, siteId: null, role: "admin_client" };
  await ensureReferenceCatalog(db, tenantId);
  await ensureApqpDemoTemplate(db, tenantId);
  const template = (await listApqpTemplates(db, author))[0];
  if (!template) throw new Error("missing template");
  const project = await createProjectFromTemplate(db, author, {
    code: "FMEA-7",
    name: slug,
    siteId,
    templateId: template.id,
    teamMembershipIds: [qualityMembership],
  });
  const productId = randomUUID(),
    revisionId = randomUUID(),
    characteristicId = randomUUID();
  await db.insert(products).values({ id: productId, tenantId, code: "P-7", name: slug });
  await db.insert(productRevisions).values({
    id: revisionId,
    productId,
    projectId: project.id,
    siteId,
    tenantId,
    revision: "A",
    status: "draft",
  });
  const [classRow] = await db
    .select()
    .from(characteristicClasses)
    .where(eq(characteristicClasses.tenantId, tenantId))
    .limit(1);
  if (!classRow) throw new Error("missing class");
  await db.insert(characteristics).values({
    id: characteristicId,
    tenantId,
    productRevisionId: revisionId,
    classId: classRow.id,
    code: "CHAR-7",
    name: "Dimension",
    unit: "mm",
  });
  const profile = await createFmeaRatingProfile(db, admin, {
    code: "FMEA-7",
    name: "Non normative",
    version: 1,
    scaleMin: 1,
    scaleMax: 10,
    scales: [],
    apRules: [],
  });
  const document = await createFmea(db, author, {
    projectId: project.id,
    productRevisionId: revisionId,
    type: "pfmea",
    code: "PF-7",
    name: "FMEA approved test",
    description: null,
    ratingProfileId: profile.id,
  });
  const node = await addFmeaStructureNode(db, author, { fmeaId: document.id, name: "Structure" });
  const fn = await addFmeaFunction(db, author, {
    fmeaId: document.id,
    structureNodeId: node.id,
    functionText: "Function",
  });
  const chain = await addFmeaFailureChain(db, author, {
    fmeaId: document.id,
    functionId: fn.id,
    effect: "Old effect",
    severity: 5,
  });
  const mode = await addFmeaFailureMode(db, author, {
    fmeaId: document.id,
    chainId: chain.id,
    text: "Failure mode",
  });
  await addFmeaCause(db, author, {
    fmeaId: document.id,
    modeId: mode.id,
    text: "=1+1",
    occurrence: 2,
    detection: 3,
    characteristicId,
  });
  return {
    author,
    reviewer,
    other,
    admin,
    id: document.id,
    projectId: project.id,
    chainId: chain.id,
    characteristicId,
    tenantId,
  };
}
beforeAll(async () => {
  const test = await createTestDatabase();
  db = test.db;
  close = () => test.client.close();
  hash = await hashPassword("Demo1234!");
}, 30_000);
afterAll(async () => {
  await close();
});

describe("incrément 7 — AMD-06/07, TRA-06 partiel", () => {
  it("n'exporte qu'après revue distincte ; XLSX/PDF versionnés, privés et audités", async () => {
    const f = await fixture("fmea7-export");
    const templates = await listFmeaExportTemplates(db, f.author, f.id);
    expect(templates).toHaveLength(2);
    const firstTemplate = templates[0];
    if (!firstTemplate) throw new Error("missing export template");
    await expect(
      createFmeaExport(db, f.author, {
        fmeaId: f.id,
        templateId: firstTemplate.id,
      }),
    ).rejects.toThrow("fmea_approval_required");
    await transitionFmea(db, f.author, {
      fmeaId: f.id,
      action: "submitted",
      comment: "Ready for review",
    });
    await expect(
      transitionFmea(db, f.author, {
        fmeaId: f.id,
        action: "approved",
        comment: "Self review",
        confirmed: true,
      }),
    ).rejects.toThrow("forbidden");
    const selfSubmitted = await createFmea(db, f.reviewer, {
      projectId: f.projectId,
      productRevisionId: null,
      type: "dfmea",
      code: "SELF-REVIEW",
      name: "Self review test",
      description: null,
      ratingProfileId: null,
    });
    await transitionFmea(db, f.reviewer, {
      fmeaId: selfSubmitted.id,
      action: "submitted",
      comment: "I submitted",
    });
    await expect(
      transitionFmea(db, f.reviewer, {
        fmeaId: selfSubmitted.id,
        action: "approved",
        comment: "I cannot approve",
        confirmed: true,
      }),
    ).rejects.toThrow("workflow_self_review");
    await transitionFmea(db, f.reviewer, {
      fmeaId: f.id,
      action: "approved",
      comment: "Verified",
      confirmed: true,
    });
    await expect(
      db.update(fmeas).set({ name: "tampered" }).where(eq(fmeas.id, f.id)),
    ).rejects.toThrow();
    for (const template of templates) {
      const job = await createFmeaExport(db, f.author, {
        fmeaId: f.id,
        templateId: template.id,
      });
      const artifact = await downloadFmeaExport(db, f.reviewer, job.id);
      if (template.format === "xlsx") {
        const book = new ExcelJS.Workbook();
        // ExcelJS ships an older Buffer declaration than this workspace's Node types.
        await book.xlsx.load(artifact.bytes as unknown as Parameters<typeof book.xlsx.load>[0]);
        const sheet = book.getWorksheet("FMEA");
        expect(JSON.stringify(sheet?.getSheetValues())).toContain("CHAR-7");
        expect(JSON.stringify(sheet?.getSheetValues())).toContain("RPN");
        expect(JSON.stringify(sheet?.getSheetValues())).toContain("Old effect");
        expect(JSON.stringify(sheet?.getSheetValues())).toContain("'=1+1");
      } else {
        expect((await PDFDocument.load(artifact.bytes)).getPageCount()).toBeGreaterThan(0);
      }
      expect((await listFmeaExports(db, f.reviewer, f.id)).map((row) => row.id)).toContain(job.id);
      await expect(downloadFmeaExport(db, f.other, job.id)).rejects.toThrow(
        "project_access_denied",
      );
    }
    const audit = await db
      .select()
      .from(auditEvents)
      .where(
        and(eq(auditEvents.tenantId, f.tenantId), eq(auditEvents.action, "fmea.export.created")),
      );
    expect(audit).toHaveLength(2);
  });

  it("lie NC et chaîne, exige un humain distinct et crée seulement un nouveau brouillon traçable", async () => {
    const f = await fixture("fmea7-nc");
    await transitionFmea(db, f.author, {
      fmeaId: f.id,
      action: "submitted",
      comment: "Submit",
    });
    await transitionFmea(db, f.reviewer, {
      fmeaId: f.id,
      action: "approved",
      comment: "Approved",
      confirmed: true,
    });
    const { proposalId } = await createFmeaProposal(db, f.author, {
      fmeaId: f.id,
      chainId: f.chainId,
      kind: "nonconformity",
      externalReference: "NC-007",
      description: "Observed defect",
      proposedEffect: "Revised effect",
      rationale: "Human verification required",
    });
    expect((await listFmeaProposals(db, f.reviewer, f.id))[0]?.proposal.oldEffect).toBe(
      "Old effect",
    );
    await expect(
      reviewFmeaProposal(db, f.author, {
        proposalId,
        decision: "accepted",
        comment: "Self",
      }),
    ).rejects.toThrow("forbidden");
    const result = await reviewFmeaProposal(db, f.reviewer, {
      proposalId,
      decision: "accepted",
      comment: "Checked against NC-007",
    });
    expect(result.newFmeaId).toBeDefined();
    const newId = result.newFmeaId;
    if (!newId) throw new Error("missing draft revision");
    const [revision] = await db.select().from(fmeas).where(eq(fmeas.id, newId));
    expect(revision).toMatchObject({
      parentFmeaId: f.id,
      version: 2,
      status: "draft",
      ratingProfileId: expect.any(String),
    });
    const [copiedCause] = await db.select().from(fmeaCauses).where(eq(fmeaCauses.fmeaId, newId));
    expect(copiedCause?.characteristicId).toBe(f.characteristicId);
    const [newChain] = await db
      .select()
      .from(fmeaFailureChains)
      .where(eq(fmeaFailureChains.fmeaId, newId));
    expect(newChain?.effect).toBe("Revised effect");
    const [original] = await db
      .select()
      .from(fmeaFailureChains)
      .where(eq(fmeaFailureChains.id, f.chainId));
    expect(original?.effect).toBe("Old effect");
    const [proposal] = await db
      .select()
      .from(fmeaChangeProposals)
      .where(eq(fmeaChangeProposals.id, proposalId));
    expect(proposal?.newFmeaId).toBe(result.newFmeaId);
    await expect(
      db
        .update(fmeaChangeProposals)
        .set({ proposedEffect: "Tampered" })
        .where(eq(fmeaChangeProposals.id, proposalId)),
    ).rejects.toThrow();
    const [nc] = await db
      .select()
      .from(fmeaNonconformities)
      .where(eq(fmeaNonconformities.id, proposal?.nonconformityId ?? ""));
    expect(nc?.chainId).toBe(f.chainId);
    const ownProposal = await createFmeaProposal(db, f.reviewer, {
      fmeaId: f.id,
      chainId: f.chainId,
      kind: "claim",
      externalReference: "CLAIM-008",
      description: "Second report",
      proposedEffect: "Another possible effect",
      rationale: "Needs another engineer",
    });
    await expect(
      reviewFmeaProposal(db, f.reviewer, {
        proposalId: ownProposal.proposalId,
        decision: "rejected",
        comment: "Self review",
      }),
    ).rejects.toThrow("workflow_self_review");
    const rejected = await createFmeaProposal(db, f.author, {
      fmeaId: f.id,
      chainId: f.chainId,
      kind: "claim",
      externalReference: "CLAIM-009",
      description: "Third report",
      proposedEffect: "Different suggestion",
      rationale: "Review as separate case",
    });
    expect(
      (
        await reviewFmeaProposal(db, f.reviewer, {
          proposalId: rejected.proposalId,
          decision: "rejected",
          comment: "Not supported by the evidence",
        })
      ).newFmeaId,
    ).toBeNull();
    await expect(
      reviewFmeaProposal(db, f.reviewer, {
        proposalId,
        decision: "accepted",
        comment: "Replay",
      }),
    ).rejects.toThrow("invalid_fmea_proposal");
    const nextTemplate = (await listFmeaExportTemplates(db, f.reviewer, f.id))[0];
    if (!nextTemplate) throw new Error("missing export template");
    await expect(
      createFmeaExport(db, f.reviewer, {
        fmeaId: newId,
        templateId: nextTemplate.id,
      }),
    ).rejects.toThrow("fmea_approval_required");
  });

  it("refuse toute référence de chaîne inter-tenant ou étrangère au document", async () => {
    const a = await fixture("fmea7-a"),
      b = await fixture("fmea7-b");
    await transitionFmea(db, a.author, { fmeaId: a.id, action: "submitted", comment: "Submit" });
    await transitionFmea(db, a.reviewer, {
      fmeaId: a.id,
      action: "approved",
      comment: "Approve",
      confirmed: true,
    });
    await expect(
      createFmeaProposal(db, a.author, {
        fmeaId: a.id,
        chainId: b.chainId,
        kind: "claim",
        externalReference: "C-1",
        description: "Claim",
        proposedEffect: "Wrong",
        rationale: "Test",
      }),
    ).rejects.toThrow("invalid_fmea_reference");
    await expect(listFmeaProposals(db, b.reviewer, a.id)).rejects.toThrow("invalid_fmea");
  });
});
