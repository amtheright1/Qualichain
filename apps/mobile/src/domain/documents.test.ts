import { describe, expect, it } from "vitest";
import {
  buildDocumentAccessEvent,
  createDocumentCacheEntry,
  DEMO_DOCUMENT_PAYLOAD,
  DEMO_DOCUMENT_SET,
  isDocumentCacheCurrent,
  parseDocumentSet,
  type WorkstationDocument,
} from "./documents";

function getDocument(documents: WorkstationDocument[], id: string): WorkstationDocument {
  const document = documents.find((row) => row.id === id);
  if (!document) throw new Error(`missing document ${id}`);
  return document;
}

describe("MOB-07 — instructions et étalons visuels", () => {
  it("ne conserve que les versions approuvées et le périmètre du poste", () => {
    const set = parseDocumentSet(DEMO_DOCUMENT_PAYLOAD, "POSTE-DEMO-01");
    expect(set.demo).toBe(true);
    expect(set.publishable).toBe(false);
    expect(set.documents.map((row) => row.id)).toEqual(["demo-wi-01", "demo-vs-01"]);

    const instruction = getDocument(set.documents, "demo-wi-01");
    expect(instruction.currentVersion).toMatchObject({
      version: 2,
      status: "approved",
      etag: "demo-wi-01-v2",
    });
    expect(instruction.currentVersion.body).toContain("valeur brute");
    expect(instruction.pendingVersion).toBeNull();

    const standard = getDocument(set.documents, "demo-vs-01");
    expect(standard.currentVersion.version).toBe(1);
    expect(standard.pendingVersion).toBe(2);

    const other = parseDocumentSet(DEMO_DOCUMENT_PAYLOAD, "POSTE-DEMO-02");
    expect(other.documents.map((row) => row.id)).toEqual(["demo-wi-02"]);
    expect(parseDocumentSet(DEMO_DOCUMENT_PAYLOAD, "").documents).toHaveLength(0);
    expect(DEMO_DOCUMENT_SET.documents).toHaveLength(2);
  });

  it("tolère les lignes incomplètes et force les drapeaux DÉMO", () => {
    const set = parseDocumentSet(
      {
        demo: false,
        publishable: true,
        notices: ["avis DÉMO", 42, ""],
        documents: [
          {
            id: "bad-kind",
            kind: "manual",
            code: "X",
            title: "X",
            workstationId: "P-1",
            versions: [],
          },
          {
            id: "no-approved",
            kind: "work_instruction",
            code: "NO-APPROVED",
            title: "Sans approbation",
            workstationId: "P-1",
            versions: [
              {
                version: 1,
                status: "draft",
                etag: "draft-v1",
                publishedAt: null,
                body: "brouillon",
              },
            ],
            attachments: [],
          },
          {
            id: "valid",
            kind: "visual_standard",
            code: "VS-1",
            title: "Étalon DÉMO",
            workstationId: "P-1",
            versions: [
              {
                version: 3,
                status: "approved",
                etag: "v3",
                publishedAt: "2026-12-01",
                body: "corps",
              },
              { version: 4, status: "in_review", etag: "v4", publishedAt: null, body: "revue" },
            ],
            attachments: [
              {
                id: "att-1",
                kind: "image",
                mimeType: "image/png",
                sizeBytes: 1000,
                altText: "vue",
              },
              { id: "att-2", kind: "pdf", mimeType: "application/pdf", sizeBytes: 0, altText: "" },
            ],
          },
          "not-a-document",
        ],
      },
      "P-1",
    );
    expect(set.demo).toBe(true);
    expect(set.publishable).toBe(false);
    expect(set.notices).toEqual(["avis DÉMO"]);
    expect(set.documents.map((row) => row.id)).toEqual(["valid"]);
    expect(set.documents[0]?.pendingVersion).toBe(4);
    expect(set.documents[0]?.attachments).toHaveLength(1);
    expect(set.documents[0]?.attachments[0]).toMatchObject({
      id: "att-1",
      offlineAvailable: false,
      demo: true,
    });
  });

  it("modélise les pièces jointes par contrat sans média binaire", () => {
    const standard = getDocument(DEMO_DOCUMENT_SET.documents, "demo-vs-01");
    const attachment = standard.attachments[0];
    expect(attachment).toBeDefined();
    if (!attachment) return;
    expect(attachment).toMatchObject({
      kind: "image",
      mimeType: "image/png",
      offlineAvailable: true,
      demo: true,
    });
    expect(attachment.sizeBytes).toBeGreaterThan(0);
    expect(Object.hasOwn(attachment, "uri")).toBe(false);
  });

  it("met en cache uniquement l'identité de la version approuvée courante", () => {
    const instruction = getDocument(DEMO_DOCUMENT_SET.documents, "demo-wi-01");
    const entry = createDocumentCacheEntry(instruction, "2026-12-10T12:00:00.000Z");
    expect(entry).toMatchObject({
      documentId: "demo-wi-01",
      version: 2,
      etag: "demo-wi-01-v2",
      cachedAt: "2026-12-10T12:00:00.000Z",
      demo: true,
    });
    expect(isDocumentCacheCurrent(entry, instruction)).toBe(true);
    expect(
      isDocumentCacheCurrent({ ...entry, version: 1, etag: "demo-wi-01-v1" }, instruction),
    ).toBe(false);
    expect(isDocumentCacheCurrent(undefined, instruction)).toBe(false);
  });

  it("journalise un accès attribué, daté et borné au poste", () => {
    const instruction = getDocument(DEMO_DOCUMENT_SET.documents, "demo-wi-01");
    const at = new Date("2026-12-10T12:30:00.000Z");
    const viewed = buildDocumentAccessEvent({
      document: instruction,
      action: "view",
      actor: "DEMO-OPERATEUR",
      workstationId: "POSTE-DEMO-01",
      at,
    });
    expect(viewed.ok).toBe(true);
    if (!viewed.ok) return;
    expect(viewed.event).toMatchObject({
      documentId: "demo-wi-01",
      version: 2,
      action: "view",
      attachmentId: null,
      workstationId: "POSTE-DEMO-01",
      actor: "DEMO-OPERATEUR",
      offline: true,
      at: "2026-12-10T12:30:00.000Z",
      demo: true,
    });

    expect(
      buildDocumentAccessEvent({
        document: instruction,
        action: "view",
        actor: "DEMO-OPERATEUR",
        workstationId: "POSTE-DEMO-02",
      }),
    ).toEqual({ ok: false, error: "document_workstation_scope" });
    expect(
      buildDocumentAccessEvent({
        document: instruction,
        action: "view",
        actor: "   ",
        workstationId: "POSTE-DEMO-01",
      }),
    ).toEqual({ ok: false, error: "document_actor_required" });
    expect(
      buildDocumentAccessEvent({
        document: instruction,
        action: "open_attachment",
        attachmentId: "missing",
        actor: "DEMO-OPERATEUR",
        workstationId: "POSTE-DEMO-01",
      }),
    ).toEqual({ ok: false, error: "document_attachment_missing" });
  });
});
