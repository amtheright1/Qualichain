import { access, readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

interface MigrationConnection {
  exec(sql: string): Promise<unknown>;
  query(sql: string, params?: string[]): Promise<{ rows: { name: string }[] }>;
}

async function exists(candidate: string): Promise<boolean> {
  try {
    await access(candidate);
    return true;
  } catch {
    return false;
  }
}

async function findMigrationsDir(): Promise<string> {
  const moduleDir = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    process.env.MIGRATIONS_DIR,
    path.resolve(process.cwd(), "packages/db/migrations"),
    path.resolve(process.cwd(), "../../packages/db/migrations"),
    path.resolve(process.cwd(), "../packages/db/migrations"),
    path.resolve(moduleDir, "..", "migrations"),
  ].filter((candidate): candidate is string => Boolean(candidate));

  for (const candidate of candidates) {
    if (await exists(candidate)) {
      return candidate;
    }
  }

  throw new Error(`Migrations directory not found. Tried: ${candidates.join(", ")}`);
}

export async function migrate(
  client: MigrationConnection,
  options: { through?: string } = {},
): Promise<void> {
  await client.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      name text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    );
  `);

  const dir = await findMigrationsDir();
  const files = (await readdir(/* turbopackIgnore: true */ dir))
    .filter((file) => file.endsWith(".sql"))
    .sort();
  if (options.through && !files.includes(options.through)) {
    throw new Error(`Unknown migration boundary: ${options.through}`);
  }

  const appliedResult = await client.query("SELECT name FROM schema_migrations");
  const applied = new Set(appliedResult.rows.map((row) => row.name));

  for (const file of files) {
    if (options.through && file > options.through) {
      break;
    }
    if (applied.has(file)) {
      continue;
    }

    const sql = await readFile(path.join(/* turbopackIgnore: true */ dir, file), "utf8");
    await client.exec("BEGIN");
    try {
      await client.exec(sql);
      await client.query("INSERT INTO schema_migrations (name) VALUES ($1)", [file]);
      await client.exec("COMMIT");
    } catch (error) {
      await client.exec("ROLLBACK");
      throw error;
    }
  }
}
