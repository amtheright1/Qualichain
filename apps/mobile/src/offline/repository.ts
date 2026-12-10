import type { SqlDatabase } from "./driver";
import { initializeOfflineSchema } from "./schema";
import type {
  MeasurementPayload,
  OutboxMutation,
  OutboxRecord,
  SyncMutationKind,
  SyncStatus,
  WorkPackageRecord,
} from "./types";

type OutboxRow = {
  client_mutation_id: string;
  kind: string;
  measurement: string;
  device_id: string | null;
  package_etag: string | null;
  status: SyncStatus;
  attempts: number;
  created_at: string;
  updated_at: string;
  last_error: string | null;
  server_id: string | null;
};

type WorkPackageRow = {
  etag: string;
  version: number;
  payload: string;
  fetched_at: string;
};

function parseMeasurement(value: string): MeasurementPayload {
  try {
    const parsed = JSON.parse(value) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as MeasurementPayload)
      : {};
  } catch {
    return {};
  }
}

function toRecord(row: OutboxRow): OutboxRecord {
  return {
    clientMutationId: row.client_mutation_id,
    kind: row.kind as SyncMutationKind,
    measurement: parseMeasurement(row.measurement),
    deviceId: row.device_id,
    packageEtag: row.package_etag,
    status: row.status,
    attempts: Number(row.attempts),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    lastError: row.last_error,
    serverId: row.server_id,
  };
}

const COLUMNS = `client_mutation_id, kind, measurement, device_id, package_etag, status,
  attempts, created_at, updated_at, last_error, server_id`;

/**
 * SQLite-backed outbox. The same class runs against expo-sqlite on device and
 * against any structural driver in tests; no in-memory state is authoritative.
 */
export class SqliteOfflineRepository {
  constructor(private readonly db: SqlDatabase) {}

  async initialize(): Promise<void> {
    await initializeOfflineSchema(this.db);
  }

  async saveWorkPackage(record: WorkPackageRecord): Promise<void> {
    await this.db.runAsync(
      `INSERT INTO offline_work_package (id, etag, version, payload, fetched_at)
       VALUES (1, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         etag = excluded.etag,
         version = excluded.version,
         payload = excluded.payload,
         fetched_at = excluded.fetched_at`,
      record.etag,
      record.version,
      JSON.stringify(record.payload),
      record.fetchedAt,
    );
  }

  async getWorkPackage(): Promise<WorkPackageRecord | null> {
    const row = await this.db.getFirstAsync<WorkPackageRow>(
      "SELECT etag, version, payload, fetched_at FROM offline_work_package WHERE id = 1",
    );
    if (!row) return null;
    let payload: Record<string, unknown> = {};
    try {
      const parsed = JSON.parse(row.payload) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        payload = parsed as Record<string, unknown>;
      }
    } catch {
      payload = {};
    }
    return {
      etag: row.etag,
      version: Number(row.version),
      payload,
      fetchedAt: row.fetched_at,
    };
  }

  async get(clientMutationId: string): Promise<OutboxRecord | null> {
    const row = await this.db.getFirstAsync<OutboxRow>(
      `SELECT ${COLUMNS} FROM offline_outbox WHERE client_mutation_id = ?`,
      clientMutationId,
    );
    return row ? toRecord(row) : null;
  }

  /** INSERT OR IGNORE semantics: a reused key returns the stored row, never a second one. */
  async enqueue(mutation: OutboxMutation): Promise<{ inserted: boolean; record: OutboxRecord }> {
    const existing = await this.get(mutation.clientMutationId);
    if (existing) return { inserted: false, record: existing };
    const now = new Date().toISOString();
    const createdAt = mutation.createdAt ?? now;
    await this.db.runAsync(
      `INSERT OR IGNORE INTO offline_outbox
        (client_mutation_id, kind, measurement, device_id, package_etag, status,
         attempts, created_at, updated_at, last_error, server_id)
       VALUES (?, ?, ?, ?, ?, 'pending', 0, ?, ?, NULL, NULL)`,
      mutation.clientMutationId,
      mutation.kind,
      JSON.stringify(mutation.measurement),
      mutation.deviceId ?? null,
      mutation.packageEtag ?? null,
      createdAt,
      now,
    );
    const record = await this.get(mutation.clientMutationId);
    if (!record) throw new Error("offline_outbox_insert_failed");
    return { inserted: true, record };
  }

  async listPending(limit = 50): Promise<OutboxRecord[]> {
    const rows = await this.db.getAllAsync<OutboxRow>(
      `SELECT ${COLUMNS} FROM offline_outbox
       WHERE status = 'pending'
       ORDER BY created_at ASC
       LIMIT ?`,
      Math.max(1, Math.floor(limit)),
    );
    return rows.map(toRecord);
  }

  async listAll(): Promise<OutboxRecord[]> {
    const rows = await this.db.getAllAsync<OutboxRow>(
      `SELECT ${COLUMNS} FROM offline_outbox ORDER BY created_at ASC`,
    );
    return rows.map(toRecord);
  }

  async markSynced(clientMutationId: string, serverId: string | null): Promise<void> {
    await this.transition(clientMutationId, "synced", null, serverId);
  }

  async markConflict(clientMutationId: string, errorCode: string): Promise<void> {
    await this.transition(clientMutationId, "conflict", errorCode);
  }

  async markRejected(clientMutationId: string, errorCode: string): Promise<void> {
    await this.transition(clientMutationId, "rejected", errorCode);
  }

  /** A network failure keeps the item pending so the next flush resumes it. */
  async recordFailure(clientMutationId: string, errorCode: string): Promise<void> {
    await this.db.runAsync(
      `UPDATE offline_outbox
       SET attempts = attempts + 1, updated_at = ?, last_error = ?
       WHERE client_mutation_id = ? AND status = 'pending'`,
      new Date().toISOString(),
      errorCode,
      clientMutationId,
    );
  }

  private async transition(
    clientMutationId: string,
    status: SyncStatus,
    errorCode: string | null,
    serverId: string | null = null,
  ): Promise<void> {
    await this.db.runAsync(
      `UPDATE offline_outbox
       SET status = ?, updated_at = ?, last_error = ?,
           server_id = COALESCE(?, server_id)
       WHERE client_mutation_id = ? AND status IN ('pending','conflict')`,
      status,
      new Date().toISOString(),
      errorCode,
      serverId,
      clientMutationId,
    );
  }
}
