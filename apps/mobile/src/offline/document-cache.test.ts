import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { SqliteDocumentCache } from "./document-cache";
import type { SqlDatabase, SqlValue } from "./driver";
import { OFFLINE_SCHEMA_VERSION } from "./schema";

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

describe("MOB-07 — cache SQLite des documents", () => {
  it("persiste la version approuvée et remplace une entrée obsolète", async () => {
    expect(OFFLINE_SCHEMA_VERSION).toBe(2);
    const { db, close } = createSqlite();
    const cache = new SqliteDocumentCache(db);
    await cache.initialize();
    await cache.save({
      documentId: "demo-wi-01",
      version: 1,
      etag: "demo-wi-01-v1",
      cachedAt: "2026-12-01T08:00:00.000Z",
      demo: true,
    });
    expect(await cache.get("demo-wi-01")).toMatchObject({ version: 1, etag: "demo-wi-01-v1" });

    await cache.save({
      documentId: "demo-wi-01",
      version: 2,
      etag: "demo-wi-01-v2",
      cachedAt: "2026-12-10T08:00:00.000Z",
      demo: true,
    });
    const entries = await cache.list();
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      documentId: "demo-wi-01",
      version: 2,
      etag: "demo-wi-01-v2",
      demo: true,
    });
    close();
  }, 30_000);

  it("retrouve le cache après un redémarrage simulé et ignore un identifiant absent", async () => {
    const { db, close } = createSqlite();
    const cache = new SqliteDocumentCache(db);
    await cache.initialize();
    await cache.save({
      documentId: "demo-vs-01",
      version: 1,
      etag: "demo-vs-01-v1",
      cachedAt: "2026-12-10T09:00:00.000Z",
      demo: true,
    });
    const restarted = new SqliteDocumentCache(db);
    expect(await restarted.get("demo-vs-01")).toMatchObject({ version: 1 });
    expect(await restarted.get("unknown")).toBeNull();
    close();
  }, 30_000);
});
