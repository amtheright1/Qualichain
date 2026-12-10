import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "./migrate";
import * as schema from "./schema";

export async function createTestDatabase() {
  const client = new PGlite();
  await client.waitReady;
  await migrate(client);

  return {
    db: drizzle(client, { schema }),
    client,
  };
}
