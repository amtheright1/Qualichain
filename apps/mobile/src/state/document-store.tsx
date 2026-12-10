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
import {
  buildDocumentAccessEvent,
  createDocumentCacheEntry,
  DEMO_DOCUMENT_SET,
  type DocumentAccessAction,
  type DocumentAccessEvent,
  type DocumentAccessResult,
  type DocumentCacheEntry,
  type DocumentSet,
  isDocumentCacheCurrent,
  type WorkstationDocument,
} from "../domain/documents";
import { SqliteDocumentCache } from "../offline/document-cache";

/** Fictional actor: the real session identity is not wired into this demo build. */
export const DEMO_DOCUMENT_ACTOR = "DEMO-OPERATEUR";

type DocumentStoreValue = {
  ready: boolean;
  error: string | null;
  documentSet: DocumentSet;
  cache: DocumentCacheEntry[];
  accessEvents: DocumentAccessEvent[];
  recordAccess: (
    document: WorkstationDocument,
    action: DocumentAccessAction,
    attachmentId?: string,
  ) => DocumentAccessResult | null;
  refresh: () => Promise<void>;
};

const DocumentContext = createContext<DocumentStoreValue | null>(null);

function cacheError(error: unknown): string {
  return error instanceof Error && error.message ? error.message : "document_cache_error";
}

/**
 * MOB-07 local cache and session access journal. The server audit trail is not
 * implemented in this increment; events below stay in memory and are labelled
 * as demo, non-normative data.
 */
export function DocumentProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cache, setCache] = useState<DocumentCacheEntry[]>([]);
  const [accessEvents, setAccessEvents] = useState<DocumentAccessEvent[]>([]);
  const repositoryRef = useRef<SqliteDocumentCache | null>(null);
  const mountedRef = useRef(true);

  const seedCache = useCallback(async () => {
    const repository = repositoryRef.current;
    if (!repository) return;
    const existing = await repository.list();
    const byId = new Map(existing.map((entry) => [entry.documentId, entry]));
    for (const document of DEMO_DOCUMENT_SET.documents) {
      if (!isDocumentCacheCurrent(byId.get(document.id), document)) {
        await repository.save(createDocumentCacheEntry(document));
      }
    }
    const refreshed = await repository.list();
    if (mountedRef.current) setCache(refreshed);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    let cancelled = false;
    (async () => {
      try {
        const repository = new SqliteDocumentCache(openExpoDatabase());
        await repository.initialize();
        if (cancelled) return;
        repositoryRef.current = repository;
        await seedCache();
        if (!cancelled) setReady(true);
      } catch (initializationError) {
        if (cancelled) return;
        setError(cacheError(initializationError));
        setReady(true);
      }
    })();
    return () => {
      cancelled = true;
      mountedRef.current = false;
    };
  }, [seedCache]);

  const refresh = useCallback(async () => {
    try {
      await seedCache();
      setError(null);
    } catch (refreshError) {
      setError(cacheError(refreshError));
    }
  }, [seedCache]);

  const recordAccess = useCallback(
    (
      document: WorkstationDocument,
      action: DocumentAccessAction,
      attachmentId?: string,
    ): DocumentAccessResult | null => {
      const result = buildDocumentAccessEvent({
        document,
        action,
        attachmentId: attachmentId ?? null,
        actor: DEMO_DOCUMENT_ACTOR,
        workstationId: DEMO_DOCUMENT_SET.workstationId,
      });
      if (!result.ok) return result;
      setAccessEvents((current) => [result.event, ...current].slice(0, 50));
      return result;
    },
    [],
  );

  const value = useMemo<DocumentStoreValue>(
    () => ({
      ready,
      error,
      documentSet: DEMO_DOCUMENT_SET,
      cache,
      accessEvents,
      recordAccess,
      refresh,
    }),
    [ready, error, cache, accessEvents, recordAccess, refresh],
  );

  return <DocumentContext.Provider value={value}>{children}</DocumentContext.Provider>;
}

export function useDocuments(): DocumentStoreValue {
  const context = useContext(DocumentContext);
  if (!context) throw new Error("document_provider_missing");
  return context;
}
