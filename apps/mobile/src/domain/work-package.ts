// Read-only shape of the work package produced by the server contract.
// DÉMO — non normatif : la couche mobile ne publie rien et ne remplace pas PDS-05.
import type { WorkPackageRecord } from "../offline/types";

export type WorkPackageCharacteristic = {
  id: string;
  code: string;
  name: string;
  unit: string | null;
  lowerLimit: number | null;
  upperLimit: number | null;
  classCode: string | null;
};

export type WorkPackageInstrument = {
  id: string;
  code: string;
  name: string;
  unit: string;
  resolution: number;
  status: string;
};

export type WorkPackageRuleSet = {
  id: string;
  code: string;
  version: number;
  chartKind: string;
  validated: boolean;
};

export type WorkPackagePlanLine = {
  id: string;
  characteristicId: string | null;
  instrumentId: string | null;
  measurementMethod: string | null;
  sample: string | null;
  frequency: string | null;
  reactionPlan: string | null;
  sourceControlText: string;
};

export type WorkPackagePayload = {
  projectId: string;
  siteId: string;
  planRevisionId: string | null;
  planRevisionVersion: number | null;
  phaseCode: string | null;
  workstationId: string | null;
  demo: true;
  publishable: false;
  notices: string[];
  characteristics: WorkPackageCharacteristic[];
  instruments: WorkPackageInstrument[];
  ruleSets: WorkPackageRuleSet[];
  lines: WorkPackagePlanLine[];
};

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

/**
 * Tolerant parser: a malformed or partial payload must not crash the field app.
 * Invalid rows are dropped; the DÉMO/non-publishable flags are forced on.
 */
export function parseWorkPackagePayload(payload: Record<string, unknown>): WorkPackagePayload {
  const characteristics = asArray(payload.characteristics).flatMap((entry) => {
    const row = asRecord(entry);
    const id = row ? asText(row.id) : null;
    const code = row ? asText(row.code) : null;
    if (!row || !id || !code) return [];
    return [
      {
        id,
        code,
        name: asText(row.name) ?? code,
        unit: asText(row.unit),
        lowerLimit: asNumber(row.lowerLimit),
        upperLimit: asNumber(row.upperLimit),
        classCode: asText(row.classCode),
      },
    ];
  });

  const instruments = asArray(payload.instruments).flatMap((entry) => {
    const row = asRecord(entry);
    const id = row ? asText(row.id) : null;
    const code = row ? asText(row.code) : null;
    const unit = row ? asText(row.unit) : null;
    if (!row || !id || !code || !unit) return [];
    return [
      {
        id,
        code,
        name: asText(row.name) ?? code,
        unit,
        resolution: asNumber(row.resolution) ?? 0,
        status: asText(row.status) ?? "unknown",
      },
    ];
  });

  const ruleSets = asArray(payload.ruleSets).flatMap((entry) => {
    const row = asRecord(entry);
    const id = row ? asText(row.id) : null;
    const code = row ? asText(row.code) : null;
    if (!row || !id || !code) return [];
    return [
      {
        id,
        code,
        version: Math.max(0, Math.trunc(asNumber(row.version) ?? 0)),
        chartKind: asText(row.chartKind) ?? "unknown",
        validated: row.validated === true,
      },
    ];
  });

  const lines = asArray(payload.lines).flatMap((entry) => {
    const row = asRecord(entry);
    const id = row ? asText(row.id) : null;
    if (!row || !id) return [];
    return [
      {
        id,
        characteristicId: asText(row.characteristicId),
        instrumentId: asText(row.instrumentId),
        measurementMethod: asText(row.measurementMethod),
        sample: asText(row.sample),
        frequency: asText(row.frequency),
        reactionPlan: asText(row.reactionPlan),
        sourceControlText: asText(row.sourceControlText) ?? "",
      },
    ];
  });

  return {
    projectId: asText(payload.projectId) ?? "",
    siteId: asText(payload.siteId) ?? "",
    planRevisionId: asText(payload.planRevisionId),
    planRevisionVersion: asNumber(payload.planRevisionVersion),
    phaseCode: asText(payload.phaseCode),
    workstationId: asText(payload.workstationId),
    demo: true,
    publishable: false,
    notices: asArray(payload.notices).flatMap((entry) => {
      const text = asText(entry);
      return text ? [text] : [];
    }),
    characteristics,
    instruments,
    ruleSets,
    lines,
  };
}

/**
 * Local fixture used only to walk through the screens without a server.
 * It is explicitly non-normative and its identifiers do not exist server-side.
 */
export const DEMO_WORK_PACKAGE: WorkPackageRecord = {
  etag: "demo-package-local-v1",
  version: 1,
  fetchedAt: "2026-12-10T08:00:00.000Z",
  payload: {
    projectId: "demo-project",
    siteId: "demo-site",
    planRevisionId: null,
    planRevisionVersion: null,
    phaseCode: "DÉMO",
    workstationId: "POSTE-DEMO-01",
    demo: true,
    publishable: false,
    notices: [
      "DÉMO — paquet non normatif, non publiable. Publication PDS-05 non ouverte.",
      "Les identifiants de démonstration ne correspondent à aucune donnée serveur.",
    ],
    characteristics: [
      {
        id: "demo-char-cc-01",
        code: "DEMO-CC-01",
        name: "Alésage DÉMO",
        unit: "mm",
        lowerLimit: 9.5,
        upperLimit: 10.5,
        classCode: "CC",
      },
      {
        id: "demo-char-sc-02",
        code: "DEMO-SC-02",
        name: "Épaisseur DÉMO",
        unit: "mm",
        lowerLimit: 1.8,
        upperLimit: 2.2,
        classCode: "SC",
      },
      {
        id: "demo-char-kc-03",
        code: "DEMO-KC-03",
        name: "Température DÉMO",
        unit: "°C",
        lowerLimit: null,
        upperLimit: null,
        classCode: "KC",
      },
    ],
    instruments: [
      {
        id: "demo-instrument-01",
        code: "DEMO-MOB-01",
        name: "Pied à coulisse DÉMO",
        unit: "mm",
        resolution: 0.01,
        status: "active",
      },
      {
        id: "demo-instrument-02",
        code: "DEMO-MOB-02",
        name: "Thermomètre DÉMO",
        unit: "°C",
        resolution: 0.1,
        status: "active",
      },
    ],
    ruleSets: [
      {
        id: "demo-rule-set-01",
        code: "DEMO-SPC-RULES",
        version: 1,
        chartKind: "xbar_r",
        validated: false,
      },
    ],
    lines: [
      {
        id: "demo-line-01",
        characteristicId: "demo-char-cc-01",
        instrumentId: "demo-instrument-01",
        measurementMethod: "Mesure DÉMO — non normative",
        sample: "5 pièces",
        frequency: "Toutes les heures",
        reactionPlan: "DÉMO — aucune règle normative",
        sourceControlText: "DÉMO — contrôle non normatif",
      },
    ],
  } satisfies WorkPackagePayload,
};
