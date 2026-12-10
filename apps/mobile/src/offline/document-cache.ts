// MOB-07 — cache local des métadonnées de documents publiés. Seule l'identité
// de version est stockée : aucun média binaire n'est conservé dans cette DÉMO.
import type { DocumentCacheEntry } from "../domain/documents";
import type { SqlDatabase } from "./driver";
import { initializeOfflineSchema } from "./schema";

type DocumentCacheRow = {
  document_id: string;
  version: number;
  etag: string;
  cached_at: string;
};

function toEntry(row: DocumentCacheRow): DocumentCacheEntry {
  return {
    documentId: row.document_id,
    version: Number(row.version),
    etag: row.etag,
    cachedAt: row.cached_at,
    demo: true,
  };
}

export class SqliteDocumentCache {
  constructor(private readonly db: SqlDatabase) {}

  async initialize(): Promise<void> {
    await initializeOfflineSchema(this.db);
  }

  /** Upsert by document: only the current approved version is retained. */
  async save(entry: DocumentCacheEntry): Promise<void> {
    await this.db.runAsync(
      `INSERT INTO offline_documents (document_id, version, etag, cached_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(document_id) DO UPDATE SET
         version = excluded.version,
         etag = excluded.etag,
         cached_at = excluded.cached_at`,
      entry.documentId,
      entry.version,
      entry.etag,
      entry.cachedAt,
    );
  }

  async get(documentId: string): Promise<DocumentCacheEntry | null> {
    const row = await this.db.getFirstAsync<DocumentCacheRow>(
      "SELECT document_id, version, etag, cached_at FROM offline_documents WHERE document_id = ?",
      documentId,
    );
    return row ? toEntry(row) : null;
  }

  async list(): Promise<DocumentCacheEntry[]> {
    const rows = await this.db.getAllAsync<DocumentCacheRow>(
      "SELECT document_id, version, etag, cached_at FROM offline_documents ORDER BY document_id ASC",
    );
    return rows.map(toEntry);
  }
}
