// MOB-04 — adaptateur d'instrument connecté simulé. DÉMO — non normatif :
// aucun SDK Bluetooth/USB natif n'est embarqué, la valeur brute n'est jamais
// corrigée et l'attribution (device ID, instrument, horodatage) est conservée.
import type { WorkPackageInstrument } from "./work-package";

export type InstrumentProtocol = "simulated_bluetooth" | "simulated_usb";

export const INSTRUMENT_PROTOCOLS: readonly InstrumentProtocol[] = [
  "simulated_bluetooth",
  "simulated_usb",
];

export type ConnectedInstrument = {
  deviceId: string;
  instrumentId: string;
  code: string;
  name: string;
  protocol: InstrumentProtocol;
  unit: string;
  resolution: number;
  status: string;
  demo: true;
};

export type InstrumentReading = {
  deviceId: string;
  instrumentId: string;
  rawValue: string;
  value: number;
  unit: string;
  resolution: number;
  protocol: InstrumentProtocol;
  readAt: string;
  demo: true;
};

export type InstrumentAdapterError =
  | "instrument_inactive"
  | "instrument_unit_mismatch"
  | "instrument_invalid_reading";

export type InstrumentPairOutcome =
  | { ok: true; device: ConnectedInstrument }
  | { ok: false; error: InstrumentAdapterError };

export type InstrumentReadingOutcome =
  | { ok: true; reading: InstrumentReading }
  | { ok: false; error: InstrumentAdapterError };

export type ReadingOptions = {
  /** Raw frame supplied by the hardware or by a test; parsed exactly, never corrected. */
  rawOverride?: string;
  /** Unit of the selected characteristic, when the reading is about to be applied. */
  expectedUnit?: string;
  readAt?: Date;
};

export type InstrumentAdapter = {
  id: string;
  demo: true;
  pair(instrument: WorkPackageInstrument, protocol: InstrumentProtocol): InstrumentPairOutcome;
  read(
    device: ConnectedInstrument,
    sequence: number,
    options?: ReadingOptions,
  ): InstrumentReadingOutcome;
};

const RAW_PATTERN = /^-?\d+(?:\.\d+)?$/;

/** Demo offsets keep the adapter deterministic without inventing a quality rule. */
const DEMO_OFFSETS: readonly number[] = [0, 0.02, -0.01, 0.03, -0.02, 0.01];

function decimalsFor(resolution: number): number {
  if (!Number.isFinite(resolution) || resolution <= 0) return 0;
  const text = resolution.toString();
  if (text.includes("e-")) {
    const [mantissa, exponent] = text.split("e-");
    const mantissaDecimals = mantissa?.split(".")[1]?.length ?? 0;
    return mantissaDecimals + Number(exponent);
  }
  const dot = text.indexOf(".");
  return dot === -1 ? 0 : text.length - dot - 1;
}

function demoRawValue(device: ConnectedInstrument, sequence: number): string {
  const base = device.unit === "°C" ? 21.5 : 10;
  const index = Math.abs(Math.trunc(sequence)) % DEMO_OFFSETS.length;
  const raw = base + (DEMO_OFFSETS[index] ?? 0);
  return raw.toFixed(decimalsFor(device.resolution));
}

function devicePrefix(protocol: InstrumentProtocol): string {
  return protocol === "simulated_bluetooth" ? "DEMO-BT" : "DEMO-USB";
}

export const demoInstrumentAdapter: InstrumentAdapter = {
  id: "demo-instrument-adapter",
  demo: true,

  pair(instrument, protocol) {
    if (instrument.status !== "active") return { ok: false, error: "instrument_inactive" };
    if (!Number.isFinite(instrument.resolution) || instrument.resolution <= 0) {
      return { ok: false, error: "instrument_invalid_reading" };
    }
    return {
      ok: true,
      device: {
        deviceId: `${devicePrefix(protocol)}-${instrument.code}`,
        instrumentId: instrument.id,
        code: instrument.code,
        name: instrument.name,
        protocol,
        unit: instrument.unit,
        resolution: instrument.resolution,
        status: instrument.status,
        demo: true,
      },
    };
  },

  read(device, sequence, options = {}) {
    if (device.status !== "active") return { ok: false, error: "instrument_inactive" };
    if (options.expectedUnit && options.expectedUnit !== device.unit) {
      return { ok: false, error: "instrument_unit_mismatch" };
    }
    const rawValue = options.rawOverride ?? demoRawValue(device, sequence);
    if (!RAW_PATTERN.test(rawValue)) return { ok: false, error: "instrument_invalid_reading" };
    const value = Number(rawValue);
    if (!Number.isFinite(value)) return { ok: false, error: "instrument_invalid_reading" };
    return {
      ok: true,
      reading: {
        deviceId: device.deviceId,
        instrumentId: device.instrumentId,
        rawValue,
        value,
        unit: device.unit,
        resolution: device.resolution,
        protocol: device.protocol,
        readAt: (options.readAt ?? new Date()).toISOString(),
        demo: true,
      },
    };
  },
};

/** The raw frame is translated for display only; the stored measurement stays numeric. */
export function formatReadingForInput(reading: InstrumentReading, decimalSeparator = "."): string {
  return reading.rawValue.replace(".", decimalSeparator);
}

/**
 * A value read on another instrument can still be typed manually, but it must
 * not be silently attributed to the selected instrument.
 */
export function readingMatchesInstrument(
  reading: InstrumentReading | null,
  instrument: WorkPackageInstrument | null,
): reading is InstrumentReading {
  if (!reading || !instrument) return false;
  return (
    reading.instrumentId === instrument.id &&
    reading.unit === instrument.unit &&
    reading.resolution === instrument.resolution
  );
}
