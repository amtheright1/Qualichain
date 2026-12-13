import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { hashPassword } from "@qualichain/auth";
import { closeDatabase, getDatabase } from "./client";
import { auditEvents, users } from "./schema";

try {
  process.loadEnvFile(fileURLToPath(new URL("../../../.env", import.meta.url)));
} catch {
  // Deployment can provide all configuration through the environment.
}

const email = process.env.PLATFORM_ADMIN_EMAIL?.trim().toLowerCase();
const password = process.env.PLATFORM_ADMIN_PASSWORD;
if (
  !email ||
  !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
  email.length > 254 ||
  email.endsWith("@demo.qualichain.local") ||
  !password ||
  Buffer.byteLength(password) < 16 ||
  Buffer.byteLength(password) > 72
) {
  throw new Error("Set PLATFORM_ADMIN_EMAIL and a temporary password of 16–72 UTF-8 bytes.");
}
const { db } = await getDatabase();
try {
  const id = randomUUID();
  const passwordHash = await hashPassword(password);
  await db.transaction(async (tx) => {
    const [account] = await tx
      .insert(users)
      .values({
        id,
        email,
        passwordHash,
        platformAdmin: true,
        displayName: "QualiChain Platform",
      })
      .onConflictDoNothing()
      .returning({ id: users.id });
    if (!account) throw new Error("Use a dedicated address that is not already registered.");
    await tx.insert(auditEvents).values({
      id: randomUUID(),
      actorUserId: id,
      entityId: id,
      entityType: "user",
      action: "platform.account_provisioned",
    });
  });
  console.log("Platform administrator provisioned.");
} finally {
  await closeDatabase();
}
