import { describe, expect, it } from "vitest";
import {
  applyKeypad,
  buildMeasurementPayload,
  createClientMutationId,
  parseMeasurementValue,
  toggleSign,
} from "./measurement";
import type { WorkPackageCharacteristic, WorkPackageInstrument } from "./work-package";

const characteristic: WorkPackageCharacteristic = {
  id: "char-1",
  code: "DEMO-CC-01",
  name: "DÉMO — alésage",
  unit: "mm",
  lowerLimit: 9.5,
  upperLimit: 10.5,
  classCode: "CC",
};

const instrument: WorkPackageInstrument = {
  id: "ins-1",
  code: "DEMO-MOB-01",
  name: "DÉMO — pied à coulisse",
  unit: "mm",
  resolution: 0.01,
  status: "active",
};

describe("Saisie atelier — helpers purs", () => {
  it("compose une valeur avec le séparateur local sans accepter deux décimales", () => {
    let value = "";
    for (const key of ["1", "0", "decimal", "2", "decimal", "5"] as const) {
      value = applyKeypad(value, key, ",");
    }
    expect(value).toBe("10,25");
    expect(applyKeypad("", "decimal", ",")).toBe("0,");
    expect(applyKeypad("10,2", "backspace", ",")).toBe("10,");
    expect(applyKeypad("10", "backspace", ",")).toBe("1");
    expect(parseMeasurementValue("10,25")).toBe(10.25);
    expect(parseMeasurementValue("-3")).toBe(-3);
    expect(parseMeasurementValue("abc")).toBeNull();
    expect(toggleSign("2,5")).toBe("-2,5");
    expect(toggleSign("-2,5")).toBe("2,5");
  });

  it("construit la charge utile exacte du contrat, sans seuil ni arrondi", () => {
    const outcome = buildMeasurementPayload({
      characteristic,
      instrument,
      rawValue: "10,02",
      lot: " LOT-OFFLINE ",
      deviceId: "POSTE-DEMO-01",
      measuredAt: new Date("2026-12-10T10:00:00.000Z"),
    });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.payload).toMatchObject({
      characteristicId: "char-1",
      instrumentId: "ins-1",
      value: 10.02,
      unit: "mm",
      precision: 0.01,
      lot: "LOT-OFFLINE",
      source: "offline_sync",
      deviceId: "POSTE-DEMO-01",
      measuredAt: "2026-12-10T10:00:00.000Z",
    });
  });

  it("refuse une valeur, un lot, un instrument ou une unité invalides", () => {
    const base = { characteristic, instrument, rawValue: "10", lot: "LOT" };
    expect(buildMeasurementPayload({ ...base, characteristic: null })).toEqual({
      ok: false,
      error: "characteristic_required",
    });
    expect(buildMeasurementPayload({ ...base, instrument: null })).toEqual({
      ok: false,
      error: "instrument_required",
    });
    expect(buildMeasurementPayload({ ...base, rawValue: "" })).toEqual({
      ok: false,
      error: "value_required",
    });
    expect(buildMeasurementPayload({ ...base, lot: "   " })).toEqual({
      ok: false,
      error: "lot_required",
    });
    expect(
      buildMeasurementPayload({ ...base, instrument: { ...instrument, status: "withdrawn" } }),
    ).toEqual({ ok: false, error: "instrument_inactive" });
    expect(
      buildMeasurementPayload({
        ...base,
        characteristic: { ...characteristic, unit: "°C" },
      }),
    ).toEqual({ ok: false, error: "unit_mismatch" });
    expect(
      buildMeasurementPayload({
        ...base,
        instrument: { ...instrument, resolution: 0 },
      }),
    ).toEqual({ ok: false, error: "precision_invalid" });
  });

  it("génère une clé client unique pour chaque enregistrement", () => {
    const ids = new Set(Array.from({ length: 50 }, () => createClientMutationId()));
    expect(ids.size).toBe(50);
    for (const id of ids) expect(id.length).toBeGreaterThan(8);
  });
});
