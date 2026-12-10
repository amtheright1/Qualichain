// MOB-07 — lecteur d'instructions et galerie d'étalons visuels. DÉMO — non
// normatif : seules des métadonnées de versions approuvées sont modélisées,
// aucun média binaire ni contenu client validé n'est embarqué.
export type DocumentKind = "work_instruction" | "visual_standard";

export type DocumentVersionStatus = "draft" | "in_review" | "approved" | "replaced" | "withdrawn";

export type DocumentVersion = {
  version: number;
  status: DocumentVersionStatus;
  etag: string;
  publishedAt: string | null;
};

export type CurrentDocumentVersion = DocumentVersion & {
  status: "approved";
  body: string;
};

export type DocumentAttachment = {
  id: string;
  kind: "image" | "pdf";
  mimeType: string;
  sizeBytes: number;
  altText: string;
  /** Metadata cached offline; the binary itself stays behind a future adapter. */
  offlineAvailable: boolean;
  demo: true;
};

export type WorkstationDocument = {
  id: string;
  kind: DocumentKind;
  code: string;
  title: string;
  workstationId: string;
  currentVersion: CurrentDocumentVersion;
  pendingVersion: number | null;
  attachments: DocumentAttachment[];
  demo: true;
};

export type DocumentSet = {
  workstationId: string;
  demo: true;
  publishable: false;
  notices: string[];
  documents: WorkstationDocument[];
};

export type DocumentCacheEntry = {
  documentId: string;
  version: number;
  etag: string;
  cachedAt: string;
  demo: true;
};

export type DocumentAccessAction = "view" | "open_attachment";

export type DocumentAccessEvent = {
  id: string;
  documentId: string;
  version: number;
  action: DocumentAccessAction;
  attachmentId: string | null;
  workstationId: string;
  actor: string;
  offline: boolean;
  at: string;
  demo: true;
};

export type DocumentAccessError =
  | "document_not_published"
  | "document_workstation_scope"
  | "document_actor_required"
  | "document_attachment_missing";

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asText(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null;
}

function asNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function parseKind(value: unknown): DocumentKind | null {
  return value === "work_instruction" || value === "visual_standard" ? value : null;
}

function parseStatus(value: unknown): DocumentVersionStatus | null {
  return value === "draft" ||
    value === "in_review" ||
    value === "approved" ||
    value === "replaced" ||
    value === "withdrawn"
    ? value
    : null;
}

function parseVersions(value: unknown): (DocumentVersion & { body: string })[] {
  return asArray(value).flatMap((entry) => {
    const row = asRecord(entry);
    if (!row) return [];
    const version = asNumber(row.version);
    const status = parseStatus(row.status);
    const etag = asText(row.etag);
    if (version === null || version <= 0 || !status || !etag) return [];
    return [
      {
        version: Math.trunc(version),
        status,
        etag,
        publishedAt: asText(row.publishedAt),
        body: asText(row.body) ?? "",
      },
    ];
  });
}

function parseAttachments(value: unknown): DocumentAttachment[] {
  return asArray(value).flatMap((entry) => {
    const row = asRecord(entry);
    if (!row) return [];
    const id = asText(row.id);
    const kind = row.kind === "image" || row.kind === "pdf" ? row.kind : null;
    const mimeType = asText(row.mimeType);
    const sizeBytes = asNumber(row.sizeBytes);
    const altText = asText(row.altText);
    if (!id || !kind || !mimeType || sizeBytes === null || sizeBytes <= 0 || !altText) return [];
    return [
      {
        id,
        kind,
        mimeType,
        sizeBytes,
        altText,
        offlineAvailable: row.offlineAvailable === true,
        demo: true as const,
      },
    ];
  });
}

/**
 * Only approved versions are readable. The newest approved version wins even
 * when a newer draft exists, and documents from another workstation are
 * dropped so the field app never shows a neighbour's instructions.
 */
export function parseDocumentSet(
  payload: Record<string, unknown>,
  workstationId: string,
): DocumentSet {
  const scope = workstationId.trim();
  const documents = asArray(payload.documents).flatMap((entry) => {
    const row = asRecord(entry);
    if (!row) return [];
    const id = asText(row.id);
    const code = asText(row.code);
    const title = asText(row.title);
    const kind = parseKind(row.kind);
    const documentWorkstation = asText(row.workstationId);
    if (!id || !code || !title || !kind || !documentWorkstation) return [];
    if (!scope || documentWorkstation !== scope) return [];

    const versions = parseVersions(row.versions);
    const approved = versions
      .filter((version) => version.status === "approved")
      .sort((left, right) => right.version - left.version)[0];
    if (!approved) return [];

    const pendingVersion =
      versions
        .filter(
          (version) =>
            (version.status === "draft" || version.status === "in_review") &&
            version.version > approved.version,
        )
        .sort((left, right) => right.version - left.version)[0]?.version ?? null;

    return [
      {
        id,
        kind,
        code,
        title,
        workstationId: documentWorkstation,
        currentVersion: {
          version: approved.version,
          status: "approved" as const,
          etag: approved.etag,
          publishedAt: approved.publishedAt,
          body: approved.body,
        },
        pendingVersion,
        attachments: parseAttachments(row.attachments),
        demo: true as const,
      },
    ];
  });

  return {
    workstationId: scope,
    demo: true,
    publishable: false,
    notices: asArray(payload.notices).flatMap((entry) => {
      const text = asText(entry);
      return text ? [text] : [];
    }),
    documents,
  };
}

export function createDocumentCacheEntry(
  document: WorkstationDocument,
  cachedAt = new Date().toISOString(),
): DocumentCacheEntry {
  return {
    documentId: document.id,
    version: document.currentVersion.version,
    etag: document.currentVersion.etag,
    cachedAt,
    demo: true,
  };
}

export function isDocumentCacheCurrent(
  entry: DocumentCacheEntry | undefined,
  document: WorkstationDocument,
): entry is DocumentCacheEntry {
  return (
    !!entry &&
    entry.version === document.currentVersion.version &&
    entry.etag === document.currentVersion.etag
  );
}

export type DocumentAccessResult =
  | { ok: true; event: DocumentAccessEvent }
  | { ok: false; error: DocumentAccessError };

export function buildDocumentAccessEvent(input: {
  document: WorkstationDocument;
  action: DocumentAccessAction;
  attachmentId?: string | null;
  actor: string;
  workstationId: string;
  at?: Date;
}): DocumentAccessResult {
  if (input.document.currentVersion.status !== "approved") {
    return { ok: false, error: "document_not_published" };
  }
  if (!input.workstationId || input.document.workstationId !== input.workstationId) {
    return { ok: false, error: "document_workstation_scope" };
  }
  const actor = input.actor.trim();
  if (!actor) return { ok: false, error: "document_actor_required" };
  const attachmentId = input.attachmentId ?? null;
  if (
    input.action === "open_attachment" &&
    (!attachmentId || !input.document.attachments.some((row) => row.id === attachmentId))
  ) {
    return { ok: false, error: "document_attachment_missing" };
  }
  const at = (input.at ?? new Date()).toISOString();
  return {
    ok: true,
    event: {
      id: `demo-access-${input.document.id}-v${input.document.currentVersion.version}-${at}-${input.action}`,
      documentId: input.document.id,
      version: input.document.currentVersion.version,
      action: input.action,
      attachmentId,
      workstationId: input.workstationId,
      actor,
      offline: true,
      at,
      demo: true,
    },
  };
}

/**
 * Local fixture for the demo workstation. It intentionally contains a foreign
 * workstation, a draft-only document and a newer draft so the parser behaviour
 * is observable without a server.
 */
export const DEMO_DOCUMENT_PAYLOAD: Record<string, unknown> = {
  notices: [
    "DÉMO — instructions et étalons non normatifs, aucune version client validée.",
    "Les pièces jointes sont modélisées par contrat : aucun média binaire n'est embarqué.",
  ],
  documents: [
    {
      id: "demo-wi-01",
      kind: "work_instruction",
      code: "DEMO-WI-01",
      title: "Instruction DÉMO — contrôle de l'alésage",
      workstationId: "POSTE-DEMO-01",
      versions: [
        {
          version: 1,
          status: "replaced",
          etag: "demo-wi-01-v1",
          publishedAt: "2026-11-20T09:00:00.000Z",
          body: "Version remplacée DÉMO — ne pas consulter.",
        },
        {
          version: 2,
          status: "approved",
          etag: "demo-wi-01-v2",
          publishedAt: "2026-12-08T09:00:00.000Z",
          body: "1. Nettoyer la broche. 2. Mesurer trois pièces. 3. Enregistrer la valeur brute sans correction.",
        },
      ],
      attachments: [
        {
          id: "demo-att-wi-01",
          kind: "image",
          mimeType: "image/png",
          sizeBytes: 184320,
          altText: "Étalon visuel DÉMO — alésage de référence",
          offlineAvailable: true,
        },
      ],
    },
    {
      id: "demo-vs-01",
      kind: "visual_standard",
      code: "DEMO-VS-01",
      title: "Étalon visuel DÉMO — bords de tôle",
      workstationId: "POSTE-DEMO-01",
      versions: [
        {
          version: 1,
          status: "approved",
          etag: "demo-vs-01-v1",
          publishedAt: "2026-12-05T14:00:00.000Z",
          body: "Comparer les bords à l'étalon visuel DÉMO. Aucun critère normatif n'est fourni.",
        },
        {
          version: 2,
          status: "draft",
          etag: "demo-vs-01-v2-draft",
          publishedAt: null,
          body: "Brouillon DÉMO — non consultable.",
        },
      ],
      attachments: [
        {
          id: "demo-att-vs-01",
          kind: "image",
          mimeType: "image/png",
          sizeBytes: 262144,
          altText: "Étalon visuel DÉMO — trois bords de référence",
          offlineAvailable: true,
        },
      ],
    },
    {
      id: "demo-wi-02",
      kind: "work_instruction",
      code: "DEMO-WI-02",
      title: "Instruction DÉMO — autre poste",
      workstationId: "POSTE-DEMO-02",
      versions: [
        {
          version: 1,
          status: "approved",
          etag: "demo-wi-02-v1",
          publishedAt: "2026-12-01T08:00:00.000Z",
          body: "Document hors périmètre du poste courant.",
        },
      ],
      attachments: [],
    },
    {
      id: "demo-wi-draft",
      kind: "work_instruction",
      code: "DEMO-WI-DRAFT",
      title: "Instruction DÉMO — brouillon seul",
      workstationId: "POSTE-DEMO-01",
      versions: [
        {
          version: 1,
          status: "draft",
          etag: "demo-wi-draft-v1",
          publishedAt: null,
          body: "Brouillon DÉMO — aucune version approuvée.",
        },
      ],
      attachments: [],
    },
  ],
};

export const DEMO_DOCUMENT_SET = parseDocumentSet(DEMO_DOCUMENT_PAYLOAD, "POSTE-DEMO-01");
