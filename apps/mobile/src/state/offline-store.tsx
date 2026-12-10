import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { openExpoDatabase } from "../device/expo-database";
import { DEMO_WORK_PACKAGE } from "../domain/work-package";
import { type FlushSummary, flushOutbox } from "../offline/outbox";
import { SqliteOfflineRepository } from "../offline/repository";
import type { MeasurementPayload, OutboxRecord, WorkPackageRecord } from "../offline/types";
import { demoTransport } from "../sync/demo-transport";
import { createHttpSyncTransport, type HttpSyncConfig } from "../sync/http-transport";

export type SimulationSummary = {
  synced: number;
  conflict: number;
  rejected: number;
  at: string;
};

type OfflineStoreValue = {
  ready: boolean;
  error: string | null;
  workPackage: WorkPackageRecord | null;
  records: OutboxRecord[];
  pendingCount: number;
  lastSimulation: SimulationSummary | null;
  loadDemoPackage: () => Promise<void>;
  saveMeasurement: (payload: MeasurementPayload, clientMutationId: string) => Promise<OutboxRecord>;
  simulateFlush: () => Promise<FlushSummary | null>;
  syncReal: (config: HttpSyncConfig) => Promise<FlushSummary | null>;
  refresh: () => Promise<void>;
};

const OfflineContext = createContext<OfflineStoreValue | null>(null);

function storageError(error: unknown): string {
  return error instanceof Error && error.message ? error.message : "mobile_storage_error";
}

export function OfflineProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [workPackage, setWorkPackage] = useState<WorkPackageRecord | null>(null);
  const [records, setRecords] = useState<OutboxRecord[]>([]);
  const [lastSimulation, setLastSimulation] = useState<SimulationSummary | null>(null);
  const repositoryRef = useRef<SqliteOfflineRepository | null>(null);
  const mountedRef = useRef(true);

  const readSnapshot = useCallback(async () => {
    const repository = repositoryRef.current;
    if (!repository) return;
    const [storedPackage, storedRecords] = await Promise.all([
      repository.getWorkPackage(),
      repository.listAll(),
    ]);
    if (!mountedRef.current) return;
    setWorkPackage(storedPackage);
    setRecords(storedRecords);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    let cancelled = false;
    (async () => {
      try {
        const repository = new SqliteOfflineRepository(openExpoDatabase());
        await repository.initialize();
        if (cancelled) return;
        repositoryRef.current = repository;
        const [storedPackage, storedRecords] = await Promise.all([
          repository.getWorkPackage(),
          repository.listAll(),
        ]);
        if (cancelled) return;
        setWorkPackage(storedPackage);
        setRecords(storedRecords);
        setReady(true);
      } catch (initializationError) {
        if (cancelled) return;
        setError(storageError(initializationError));
        setReady(true);
      }
    })();
    return () => {
      cancelled = true;
      mountedRef.current = false;
    };
  }, []);

  const refresh = useCallback(async () => {
    await readSnapshot();
  }, [readSnapshot]);

  const loadDemoPackage = useCallback(async () => {
    const repository = repositoryRef.current;
    if (!repository) throw new Error("mobile_storage_not_ready");
    await repository.saveWorkPackage(DEMO_WORK_PACKAGE);
    await readSnapshot();
  }, [readSnapshot]);

  const saveMeasurement = useCallback(
    async (payload: MeasurementPayload, clientMutationId: string) => {
      const repository = repositoryRef.current;
      if (!repository) throw new Error("mobile_storage_not_ready");
      const deviceId =
        typeof payload.deviceId === "string" && payload.deviceId.trim()
          ? payload.deviceId
          : undefined;
      const result = await repository.enqueue({
        clientMutationId,
        kind: "measurement",
        measurement: payload,
        deviceId,
        packageEtag: workPackage?.etag,
      });
      await readSnapshot();
      return result.record;
    },
    [readSnapshot, workPackage],
  );

  const simulateFlush = useCallback(async () => {
    const repository = repositoryRef.current;
    if (!repository) return null;
    const summary = await flushOutbox(repository, demoTransport);
    await readSnapshot();
    if (mountedRef.current && summary.sent > 0) {
      setLastSimulation({
        synced: summary.synced,
        conflict: summary.conflict,
        rejected: summary.rejected,
        at: new Date().toISOString(),
      });
    }
    return summary;
  }, [readSnapshot]);

  const syncReal = useCallback(
    async (config: HttpSyncConfig) => {
      const repository = repositoryRef.current;
      if (!repository) throw new Error("mobile_storage_not_ready");
      if (workPackage?.etag === DEMO_WORK_PACKAGE.etag)
        throw new Error("mobile_demo_package_unavailable");
      const transport = createHttpSyncTransport(config);
      const summary = await flushOutbox(repository, transport);
      await readSnapshot();
      return summary;
    },
    [readSnapshot, workPackage],
  );

  const pendingCount = useMemo(
    () => records.filter((record) => record.status === "pending").length,
    [records],
  );

  const value = useMemo<OfflineStoreValue>(
    () => ({
      ready,
      error,
      workPackage,
      records,
      pendingCount,
      lastSimulation,
      loadDemoPackage,
      saveMeasurement,
      simulateFlush,
      syncReal,
      refresh,
    }),
    [
      ready,
      error,
      workPackage,
      records,
      pendingCount,
      lastSimulation,
      loadDemoPackage,
      saveMeasurement,
      simulateFlush,
      syncReal,
      refresh,
    ],
  );

  return <OfflineContext.Provider value={value}>{children}</OfflineContext.Provider>;
}

export function useOffline(): OfflineStoreValue {
  const context = useContext(OfflineContext);
  if (!context) throw new Error("offline_provider_missing");
  return context;
}
