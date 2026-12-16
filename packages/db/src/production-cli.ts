import { sql } from "drizzle-orm";
import { closeDatabase, getDatabase } from "./client";
import { checkHostedEnvironment } from "./production";
import { users } from "./schema";

checkHostedEnvironment(process.env);
try {
  const { db } = await getDatabase();
  const demo = await db
    .select({ id: users.id })
    .from(users)
    .where(
      sql`${users.isDemo} OR (${users.platformAdmin} AND lower(${users.email}) LIKE '%@qualichain.example.test')`,
    )
    .limit(1);
  if (demo.length) throw Error("Refusing to serve demonstration accounts in production");
  console.log("Hosted settings, migrations and account isolation checked.");
} finally {
  await closeDatabase();
}
