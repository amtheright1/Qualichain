// SQLite schema for the field app. Durable first: every mutation is written
// locally before the operator is told it is accepted. Increment 14 adds a
// metadata-only cache for published work instructions and visual standards.
import type { SqlDatabase } from "./driver";

export const OFFLINE_SCHEMA_VERSION = 2;

export const OFFLINE_SCHEMA_STATEMENTS: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS offline_work_package (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    etag TEXT NOT NULL,
    version INTEGER NOT NULL,
    payload TEXT NOT NULL,
    fetched_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS offline_outbox (
    client_mutation_id TEXT PRIMARY KEY,
    kind TEXT NOT NULL,
    measurement TEXT NOT NULL,
    device_id TEXT,
    package_etag TEXT,
    status TEXT NOT NULL CHECK (status IN ('pending','synced','conflict','rejected')),
    attempts INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    last_error TEXT,
    server_id TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS offline_outbox_status_idx ON offline_outbox(status, created_at)`,
  `CREATE TABLE IF NOT EXISTS offline_documents (
    document_id TEXT PRIMARY KEY,
    version INTEGER NOT NULL,
    etag TEXT NOT NULL,
    cached_at TEXT NOT NULL
  )`,
];

/** Idempotent schema bootstrap shared by the outbox and the document cache. */
export async function initializeOfflineSchema(db: SqlDatabase): Promise<void> {
  for (const statement of OFFLINE_SCHEMA_STATEMENTS) {
    await db.execAsync(statement);
  }
}
