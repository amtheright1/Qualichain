import { closeDatabase, getDatabase } from "./client";

try {
  process.loadEnvFile?.();
} catch {
  // .env is optional for local development.
}

await getDatabase();
console.log("Migrations applied.");
await closeDatabase();
