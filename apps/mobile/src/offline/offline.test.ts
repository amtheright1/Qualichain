import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import type { SqlDatabase, SqlValue } from "./driver";
import { flushOutbox, retryDelayMs, type SyncTransport } from "./outbox";
import { SqliteOfflineRepository } from "./repository";
import type { OutboxMutation, SyncBatchResponse } from "./types";

function createSqlite(): { db: SqlDatabase; close: () => void } {
  const raw = new DatabaseSync(":memory:");
  const db: SqlDatabase = {
    async execAsync(source: string) {
      raw.exec(source);
    },
    async runAsync(source: string, ...params: SqlValue[]) {
      raw.prepare(source).run(...params);
    },
    async getAllAsync<T>(source: string, ...params: SqlValue[]) {
      return raw.prepare(source).all(...params) as T[];
    },
    async getFirstAsync<T>(source: string, ...params: SqlValue[]) {
      return (raw.prepare(source).get(...params) as T | undefined) ?? null;
    },
  };
  return { db, close: () => raw.close() };
}

const mutation = (id: string, value = 10): OutboxMutation => ({
  clientMutationId: id,
  kind: "measurement",
  measurement: { characteristicId: "char-1", instrumentId: "ins-1", value, lot: "LOT-1" },
  deviceId: "TAB-01",
  packageEtag: "etag-1",
});

const transportFrom =
  (response: SyncBatchResponse): SyncTransport =>
  async () =>
    response;

describe("Mobile offline incrément 13", () => {
  it("persiste le paquet de travail et déduplique la file par clé", async () => {
    const { db, close } = createSqlite();
    const repository = new SqliteOfflineRepository(db);
    await repository.initialize();
    await repository.saveWorkPackage({
      etag: "etag-1",
      version: 3,
      payload: { projectId: "p-1", demo: true },
      fetchedAt: "2026-12-10T08:00:00.000Z",
    });
    const stored = await repository.getWorkPackage();
    expect(stored?.etag).toBe("etag-1");
    expect(stored?.version).toBe(3);
    expect(stored?.payload.projectId).toBe("p-1");

    const first = await repository.enqueue(mutation("m-1"));
    expect(first.inserted).toBe(true);
    expect(first.record.status).toBe("pending");
    const second = await repository.enqueue(mutation("m-1", 99));
    expect(second.inserted).toBe(false);
    expect(second.record.measurement.value).toBe(10);
    expect(await repository.listPending()).toHaveLength(1);
    close();
  }, 30_000);

  it("applique synced/duplicate/conflict/rejected et vide la file", async () => {
    const { db, close } = createSqlite();
    const repository = new SqliteOfflineRepository(db);
    await repository.initialize();
    await repository.enqueue(mutation("m-ok"));
    await repository.enqueue(mutation("m-dup"));
    await repository.enqueue(mutation("m-conflict"));
    await repository.enqueue(mutation("m-reject"));
    const summary = await flushOutbox(
      repository,
      transportFrom({
        results: [
          { clientMutationId: "m-ok", status: "synced", entityId: "server-1" },
          { clientMutationId: "m-dup", status: "duplicate", entityId: "server-2" },
          {
            clientMutationId: "m-conflict",
            status: "conflict",
            errorCode: "mobile_payload_mismatch",
          },
          { clientMutationId: "m-reject", status: "rejected", errorCode: "spc_instrument_invalid" },
        ],
      }),
    );
    expect(summary).toMatchObject({ sent: 4, synced: 2, duplicate: 1, conflict: 1, rejected: 1 });
    expect(await repository.listPending()).toHaveLength(0);
    const all = await repository.listAll();
    const byId = new Map(all.map((row) => [row.clientMutationId, row]));
    expect(byId.get("m-ok")?.status).toBe("synced");
    expect(byId.get("m-ok")?.serverId).toBe("server-1");
    expect(byId.get("m-dup")?.status).toBe("synced");
    expect(byId.get("m-conflict")?.status).toBe("conflict");
    expect(byId.get("m-reject")?.status).toBe("rejected");
    close();
  }, 30_000);

  it("conserve les éléments en attente après une coupure et reprend au redémarrage", async () => {
    const { db, close } = createSqlite();
    const repository = new SqliteOfflineRepository(db);
    await repository.initialize();
    await repository.enqueue(mutation("m-offline"));
    const failed = await flushOutbox(repository, async () => {
      throw new Error("network_down");
    });
    expect(failed).toMatchObject({ pending: 1, sent: 0, failed: true });
    const pending = await repository.get("m-offline");
    expect(pending?.status).toBe("pending");
    expect(pending?.attempts).toBe(1);
    expect(pending?.lastError).toBe("network_down");
    // Simulates an app restart: a new repository over the same durable database.
    const restarted = new SqliteOfflineRepository(db);
    expect(await restarted.listPending()).toHaveLength(1);
    const recovered = await flushOutbox(
      restarted,
      transportFrom({ results: [{ clientMutationId: "m-offline", status: "synced" }] }),
    );
    expect(recovered.synced).toBe(1);
    expect(await restarted.listPending()).toHaveLength(0);
    close();
  }, 30_000);

  it("borne le délai de reprise sans jamais dépasser une minute", () => {
    expect(retryDelayMs(0)).toBe(1_000);
    expect(retryDelayMs(2)).toBe(4_000);
    expect(retryDelayMs(20)).toBe(60_000);
  });
});
