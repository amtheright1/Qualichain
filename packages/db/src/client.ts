import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "./migrate";
import * as schema from "./schema";

function createDb(client: PGlite) {
  return drizzle(client, { schema });
}

export type Database = ReturnType<typeof createDb>;

export type DatabaseHandle = {
  db: Database;
  client: PGlite;
};

const globalForDb = globalThis as typeof globalThis & {
  __qualichainDb?: Promise<DatabaseHandle>;
};

/**
 * Resolves the monorepo root so the web app, CLI scripts and tests all read and
 * write the same local PGlite database, whichever package directory they run from.
 */
function findWorkspaceRoot(start: string): string {
  let current = start;
  for (let depth = 0; depth < 8; depth += 1) {
    if (existsSync(/* turbopackIgnore: true */ path.join(current, "pnpm-workspace.yaml"))) {
      return current;
    }
    const parent = path.dirname(current);
    if (parent === current) {
      break;
    }
    current = parent;
  }
  return start;
}

async function initialize(): Promise<DatabaseHandle> {
  const configuredDir = process.env.PGLITE_DATA_DIR ?? ".data/pglite";
  const workspaceRoot = findWorkspaceRoot(process.cwd());
  const dataDir = path.isAbsolute(configuredDir)
    ? configuredDir
    : path.resolve(/* turbopackIgnore: true */ workspaceRoot, configuredDir);
  await mkdir(path.dirname(dataDir), { recursive: true });

  const client = new PGlite(dataDir);
  await client.waitReady;
  await migrate(client);

  return { db: createDb(client), client };
}

export function getDatabase(): Promise<DatabaseHandle> {
  if (!globalForDb.__qualichainDb) {
    globalForDb.__qualichainDb = initialize();
  }
  return globalForDb.__qualichainDb;
}

export async function closeDatabase(): Promise<void> {
  const pending = globalForDb.__qualichainDb;
  if (!pending) {
    return;
  }
  const { client } = await pending;
  await client.close();
  globalForDb.__qualichainDb = undefined;
}
