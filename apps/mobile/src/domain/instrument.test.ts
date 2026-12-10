import { describe, expect, it } from "vitest";
import {
  demoInstrumentAdapter,
  formatReadingForInput,
  type InstrumentReading,
  readingMatchesInstrument,
} from "./instrument";
import { buildMeasurementPayload } from "./measurement";
import type { WorkPackageInstrument } from "./work-package";

const instrument: WorkPackageInstrument = {
  id: "ins-1",
  code: "DEMO-MOB-01",
  name: "Pied à coulisse DÉMO",
  unit: "mm",
  resolution: 0.01,
  status: "active",
};

describe("MOB-04 — instrument connecté simulé", () => {
  it("appaire un instrument actif avec une identité d'appareil stable et marquée DÉMO", () => {
    const paired = demoInstrumentAdapter.pair(instrument, "simulated_bluetooth");
    expect(paired.ok).toBe(true);
    if (!paired.ok) return;
    expect(paired.device).toMatchObject({
      deviceId: "DEMO-BT-DEMO-MOB-01",
      instrumentId: "ins-1",
      protocol: "simulated_bluetooth",
      unit: "mm",
      resolution: 0.01,
      demo: true,
    });
    const usb = demoInstrumentAdapter.pair(instrument, "simulated_usb");
    expect(usb.ok && usb.device.deviceId).toBe("DEMO-USB-DEMO-MOB-01");
    expect(
      demoInstrumentAdapter.pair({ ...instrument, status: "withdrawn" }, "simulated_usb"),
    ).toEqual({ ok: false, error: "instrument_inactive" });
    expect(demoInstrumentAdapter.pair({ ...instrument, resolution: 0 }, "simulated_usb")).toEqual({
      ok: false,
      error: "instrument_invalid_reading",
    });
  });

  it("lit une valeur brute déterministe et attribue appareil, protocole et horodatage", () => {
    const paired = demoInstrumentAdapter.pair(instrument, "simulated_usb");
    expect(paired.ok).toBe(true);
    if (!paired.ok) return;
    const readAt = new Date("2026-12-10T11:00:00.000Z");
    const first = demoInstrumentAdapter.read(paired.device, 0, { readAt });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.reading).toMatchObject({
      deviceId: "DEMO-USB-DEMO-MOB-01",
      instrumentId: "ins-1",
      rawValue: "10.00",
      value: 10,
      unit: "mm",
      resolution: 0.01,
      protocol: "simulated_usb",
      readAt: "2026-12-10T11:00:00.000Z",
      demo: true,
    });
    const second = demoInstrumentAdapter.read(paired.device, 1);
    expect(second.ok && second.reading.rawValue).toBe("10.02");
  });

  it("refuse une trame non conforme ou une unité différente sans correction silencieuse", () => {
    const paired = demoInstrumentAdapter.pair(instrument, "simulated_bluetooth");
    if (!paired.ok) throw new Error("pairing failed");
    expect(demoInstrumentAdapter.read(paired.device, 0, { rawOverride: "10,02" })).toEqual({
      ok: false,
      error: "instrument_invalid_reading",
    });
    expect(demoInstrumentAdapter.read(paired.device, 0, { rawOverride: " 10.00 " })).toEqual({
      ok: false,
      error: "instrument_invalid_reading",
    });
    expect(demoInstrumentAdapter.read(paired.device, 0, { rawOverride: "abc" })).toEqual({
      ok: false,
      error: "instrument_invalid_reading",
    });
    expect(demoInstrumentAdapter.read(paired.device, 0, { expectedUnit: "°C" })).toEqual({
      ok: false,
      error: "instrument_unit_mismatch",
    });
    expect(demoInstrumentAdapter.read({ ...paired.device, status: "withdrawn" }, 0)).toEqual({
      ok: false,
      error: "instrument_inactive",
    });
  });

  it("traduit la valeur brute pour le pavé et n'attribue que la bonne lecture", () => {
    const paired = demoInstrumentAdapter.pair(instrument, "simulated_bluetooth");
    if (!paired.ok) throw new Error("pairing failed");
    const outcome = demoInstrumentAdapter.read(paired.device, 1);
    if (!outcome.ok) throw new Error("reading failed");
    const reading: InstrumentReading = outcome.reading;
    expect(formatReadingForInput(reading, ",")).toBe("10,02");
    expect(readingMatchesInstrument(reading, instrument)).toBe(true);
    expect(readingMatchesInstrument(reading, { ...instrument, id: "ins-2" })).toBe(false);
    expect(readingMatchesInstrument(reading, { ...instrument, unit: "°C" })).toBe(false);
    expect(readingMatchesInstrument(null, instrument)).toBe(false);
  });

  it("conserve la provenance connectée dans la charge utile de mesure", () => {
    const paired = demoInstrumentAdapter.pair(instrument, "simulated_usb");
    if (!paired.ok) throw new Error("pairing failed");
    const read = demoInstrumentAdapter.read(paired.device, 0, { readAt: new Date(0) });
    if (!read.ok) throw new Error("reading failed");
    const connected = buildMeasurementPayload({
      characteristic: {
        id: "char-1",
        code: "C-1",
        name: "DÉMO",
        unit: "mm",
        lowerLimit: null,
        upperLimit: null,
        classCode: null,
      },
      instrument,
      rawValue: formatReadingForInput(read.reading, ","),
      lot: "LOT-DEMO",
      deviceId: read.reading.deviceId,
      origin: "connected",
      measuredAt: new Date("2026-12-10T11:00:00.000Z"),
    });
    expect(connected.ok).toBe(true);
    if (!connected.ok) return;
    expect(connected.payload).toMatchObject({
      deviceId: "DEMO-USB-DEMO-MOB-01",
      value: 10,
      metadata: { demo: true, inputMethod: "connected" },
    });

    const manual = buildMeasurementPayload({
      characteristic: {
        id: "char-1",
        code: "C-1",
        name: "DÉMO",
        unit: "mm",
        lowerLimit: null,
        upperLimit: null,
        classCode: null,
      },
      instrument,
      rawValue: "10,00",
      lot: "LOT-DEMO",
      origin: "manual",
    });
    expect(manual.ok && manual.payload.metadata).toMatchObject({ inputMethod: "manual" });
  });
});
