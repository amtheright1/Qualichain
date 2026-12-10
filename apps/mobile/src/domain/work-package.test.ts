import { describe, expect, it } from "vitest";
import { DEMO_WORK_PACKAGE, parseWorkPackagePayload } from "./work-package";

describe("Paquet de travail hors ligne", () => {
  it("normalise le paquet de démonstration et le marque non publiable", () => {
    const payload = parseWorkPackagePayload(DEMO_WORK_PACKAGE.payload);
    expect(payload.demo).toBe(true);
    expect(payload.publishable).toBe(false);
    expect(payload.characteristics).toHaveLength(3);
    expect(payload.instruments).toHaveLength(2);
    expect(payload.characteristics[0]).toMatchObject({
      code: "DEMO-CC-01",
      unit: "mm",
      lowerLimit: 9.5,
      upperLimit: 10.5,
    });
    expect(payload.lines[0]).toMatchObject({
      characteristicId: "demo-char-cc-01",
      instrumentId: "demo-instrument-01",
    });
  });

  it("ignore les lignes incomplètes et force les drapeaux DÉMO/non publiable", () => {
    const payload = parseWorkPackagePayload({
      projectId: "project-1",
      siteId: "site-1",
      demo: false,
      publishable: true,
      notices: [1, "avis valide", ""],
      characteristics: [
        { id: "c-1", code: "C-1", lowerLimit: 1, upperLimit: 2 },
        { id: "missing-code" },
        { id: "c-2", code: "C-2", unit: "mm" },
        "not-a-row",
      ],
      instruments: [{ id: "i-1", code: "I-1", unit: "mm", resolution: 0.01 }],
      ruleSets: [{ id: "r-1", code: "R-1", version: 2, validated: true }],
      lines: [{ id: "l-1", sourceControlText: "contrôle DÉMO" }, { sourceControlText: "sans id" }],
    });
    expect(payload.demo).toBe(true);
    expect(payload.publishable).toBe(false);
    expect(payload.notices).toEqual(["avis valide"]);
    expect(payload.characteristics.map((row) => row.id)).toEqual(["c-1", "c-2"]);
    expect(payload.characteristics[0]?.name).toBe("C-1");
    expect(payload.instruments[0]).toMatchObject({ status: "unknown", resolution: 0.01 });
    expect(payload.ruleSets[0]).toMatchObject({ version: 2, validated: true });
    expect(payload.lines).toHaveLength(1);
  });

  it("tolère un payload vide sans lever d'erreur", () => {
    const payload = parseWorkPackagePayload({});
    expect(payload).toMatchObject({
      projectId: "",
      siteId: "",
      demo: true,
      publishable: false,
      characteristics: [],
      instruments: [],
      ruleSets: [],
      lines: [],
    });
  });
});
