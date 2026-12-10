import { createContext, type ReactNode, useCallback, useContext, useMemo, useState } from "react";
import {
  type ConnectedInstrument,
  demoInstrumentAdapter,
  type InstrumentProtocol,
  type InstrumentReading,
  type ReadingOptions,
} from "../domain/instrument";
import type { WorkPackageInstrument } from "../domain/work-package";

type InstrumentStoreValue = {
  protocol: InstrumentProtocol;
  connected: ConnectedInstrument | null;
  reading: InstrumentReading | null;
  error: string | null;
  setProtocol: (protocol: InstrumentProtocol) => void;
  pair: (instrument: WorkPackageInstrument) => ConnectedInstrument | null;
  disconnect: () => void;
  read: (options?: ReadingOptions) => InstrumentReading | null;
  clearReading: () => void;
  clearError: () => void;
};

const InstrumentContext = createContext<InstrumentStoreValue | null>(null);

/**
 * Session-scoped demo pairing. Nothing is persisted and no native Bluetooth or
 * USB module is loaded: the adapter is explicitly marked DÉMO.
 */
export function InstrumentProvider({ children }: { children: ReactNode }) {
  const [protocol, setProtocolState] = useState<InstrumentProtocol>("simulated_bluetooth");
  const [connected, setConnected] = useState<ConnectedInstrument | null>(null);
  const [reading, setReading] = useState<InstrumentReading | null>(null);
  const [sequence, setSequence] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const setProtocol = useCallback((next: InstrumentProtocol) => {
    setProtocolState(next);
    setConnected(null);
    setReading(null);
    setError(null);
  }, []);

  const pair = useCallback(
    (instrument: WorkPackageInstrument) => {
      const outcome = demoInstrumentAdapter.pair(instrument, protocol);
      if (!outcome.ok) {
        setConnected(null);
        setReading(null);
        setError(outcome.error);
        return null;
      }
      setConnected(outcome.device);
      setReading(null);
      setError(null);
      return outcome.device;
    },
    [protocol],
  );

  const disconnect = useCallback(() => {
    setConnected(null);
    setReading(null);
    setError(null);
  }, []);

  const read = useCallback(
    (options?: ReadingOptions) => {
      if (!connected) {
        setError("instrument_not_paired");
        return null;
      }
      const outcome = demoInstrumentAdapter.read(connected, sequence, options);
      if (!outcome.ok) {
        setError(outcome.error);
        return null;
      }
      setReading(outcome.reading);
      setSequence((current) => current + 1);
      setError(null);
      return outcome.reading;
    },
    [connected, sequence],
  );

  const clearReading = useCallback(() => setReading(null), []);
  const clearError = useCallback(() => setError(null), []);

  const value = useMemo<InstrumentStoreValue>(
    () => ({
      protocol,
      connected,
      reading,
      error,
      setProtocol,
      pair,
      disconnect,
      read,
      clearReading,
      clearError,
    }),
    [
      protocol,
      connected,
      reading,
      error,
      setProtocol,
      pair,
      disconnect,
      read,
      clearReading,
      clearError,
    ],
  );

  return <InstrumentContext.Provider value={value}>{children}</InstrumentContext.Provider>;
}

export function useInstrument(): InstrumentStoreValue {
  const context = useContext(InstrumentContext);
  if (!context) throw new Error("instrument_provider_missing");
  return context;
}
