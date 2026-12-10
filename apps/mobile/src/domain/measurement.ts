// Pure helpers for the shop-floor measurement screen. Keeping them outside
// React makes the keypad, validation and payload identity testable.
import type { MeasurementPayload } from "../offline/types";
import type { WorkPackageCharacteristic, WorkPackageInstrument } from "./work-package";

export type KeypadKey =
  | "0"
  | "1"
  | "2"
  | "3"
  | "4"
  | "5"
  | "6"
  | "7"
  | "8"
  | "9"
  | "decimal"
  | "backspace";

export const KEYPAD_KEYS: readonly KeypadKey[] = [
  "1",
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  "decimal",
  "0",
  "backspace",
];

const MAX_VALUE_LENGTH = 12;

/**
 * Digit/decimal keypad. The decimal separator is presentation-only: the stored
 * value always uses a dot, matching the server contract.
 */
export function applyKeypad(current: string, key: KeypadKey, decimalSeparator = "."): string {
  if (key === "backspace") return current.slice(0, -1);
  if (key === "decimal") {
    if (current.includes(".") || current.includes(",")) return current;
    return current ? `${current}${decimalSeparator}` : `0${decimalSeparator}`;
  }
  if (current.length >= MAX_VALUE_LENGTH) return current;
  return `${current}${key}`;
}

/** Toggles a leading minus so the keypad can record negative readings. */
export function toggleSign(current: string): string {
  if (current.startsWith("-")) return current.slice(1);
  return current ? `-${current}` : "-";
}

export function parseMeasurementValue(raw: string): number | null {
  const normalized = raw.trim().replace(",", ".");
  if (!normalized || normalized === "-" || normalized === ".") return null;
  const value = Number(normalized);
  return Number.isFinite(value) ? value : null;
}

export type MeasurementError =
  | "characteristic_required"
  | "instrument_required"
  | "value_required"
  | "lot_required"
  | "instrument_inactive"
  | "unit_mismatch"
  | "precision_invalid";

export type BuildMeasurementInput = {
  characteristic: WorkPackageCharacteristic | null;
  instrument: WorkPackageInstrument | null;
  rawValue: string;
  lot: string;
  deviceId?: string;
  measuredAt?: Date;
  /** MOB-04: marks whether the value came from the keypad or a connected adapter. */
  origin?: "manual" | "connected";
};

export type BuildMeasurementOutcome =
  | { ok: true; payload: MeasurementPayload }
  | { ok: false; error: MeasurementError };

/**
 * Builds the exact payload the server contract ingests. It never clamps a value
 * to the package limits: limit decisions belong to the server and to humans.
 */
export function buildMeasurementPayload(input: BuildMeasurementInput): BuildMeasurementOutcome {
  if (!input.characteristic) return { ok: false, error: "characteristic_required" };
  if (!input.instrument) return { ok: false, error: "instrument_required" };
  const value = parseMeasurementValue(input.rawValue);
  if (value === null) return { ok: false, error: "value_required" };
  const lot = input.lot.trim();
  if (!lot) return { ok: false, error: "lot_required" };
  if (input.instrument.status !== "active") return { ok: false, error: "instrument_inactive" };
  const unit = input.characteristic.unit ?? input.instrument.unit;
  if (input.characteristic.unit && input.characteristic.unit !== input.instrument.unit) {
    return { ok: false, error: "unit_mismatch" };
  }
  if (!Number.isFinite(input.instrument.resolution) || input.instrument.resolution <= 0) {
    return { ok: false, error: "precision_invalid" };
  }
  const measuredAt = input.measuredAt ?? new Date();
  return {
    ok: true,
    payload: {
      characteristicId: input.characteristic.id,
      instrumentId: input.instrument.id,
      value,
      unit,
      precision: input.instrument.resolution,
      lot,
      measuredAt: measuredAt.toISOString(),
      source: "offline_sync",
      deviceId: input.deviceId,
      metadata: {
        demo: true,
        origin: "expo_offline_screen",
        inputMethod: input.origin ?? "manual",
      },
    },
  };
}

/**
 * Client key generated before the first save. The server deduplicates on it,
 * so it must be unique even when two taps happen in the same millisecond.
 */
export function createClientMutationId(): string {
  const cryptoObject = globalThis.crypto as { randomUUID?: () => string } | undefined;
  if (typeof cryptoObject?.randomUUID === "function") return cryptoObject.randomUUID();
  const random = Math.random().toString(36).slice(2, 10);
  return `mob-${Date.now().toString(36)}-${random}`;
}
