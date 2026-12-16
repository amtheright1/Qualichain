import { drizzle } from "drizzle-orm/node-postgres";
import { Pool, type PoolConfig } from "pg";
import type { DatabaseHandle } from "./client";
import { migrate } from "./migrate";
import * as schema from "./schema";

export function postgresOptions(raw: string | undefined): PoolConfig {
  let url: URL;
  try {
    url = new URL(raw ?? "");
  } catch {
    throw Error("DATABASE_URL required for PostgreSQL");
  }
  // Do not let connection-string options replace certificate verification or set driver flags.
  if (
    !["postgresql:", "postgres:"].includes(url.protocol) ||
    !url.hostname ||
    !url.username ||
    !url.password ||
    url.pathname.length < 2 ||
    url.hash ||
    [...url.searchParams].some(
      ([key, value]) => key !== "sslmode" || !["require", "verify-full"].includes(value),
    )
  )
    throw Error("Expected a PostgreSQL URL with credentials, database and TLS");
  url.search = "";
  return {
    connectionString: url.href,
    ssl: { rejectUnauthorized: true },
    max: 4,
    connectionTimeoutMillis: 10000,
    idleTimeoutMillis: 15000,
    application_name: "qualichain",
  };
}

export async function connectPostgres(): Promise<DatabaseHandle> {
  const pool = new Pool(postgresOptions(process.env.DATABASE_URL));
  pool.on("error", () => console.error("PostgreSQL idle connection lost"));
  try {
    const client = await pool.connect();
    try {
      // Single dedicated session across the lock and every BEGIN/COMMIT pair.
      await client.query("SELECT pg_advisory_lock(178422097)");
      await migrate({
        exec: (sql) => client.query(sql),
        query: (sql, params) => client.query(sql, params),
      });
    } finally {
      client.release(true);
    }
    return { db: drizzle(pool, { schema }), client: { close: () => pool.end() } };
  } catch {
    await pool.end();
    throw Error("PostgreSQL connection or migration failed");
  }
}
