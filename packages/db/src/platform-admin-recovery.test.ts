import { randomUUID } from "node:crypto";
import { hashPassword, verifyPassword } from "@qualichain/auth";
import { eq } from "drizzle-orm";
import { expect, it } from "vitest";
import {
  listPlatformAdministrators,
  recoverPlatformAdministrator,
} from "./platform-admin-recovery";
import { accountTokens, auditEvents, sessions, tenants, users } from "./schema";
import { createTestDatabase } from "./test-utils";

it("recovers only the existing platform account, invalidating its credentials and preserving other records", async () => {
  const { db, client } = await createTestDatabase();
  try {
    const id = randomUUID();
    const otherId = randomUUID();
    const tenantId = randomUUID();
    const oldPassword = "Previous-password-for-test";
    const password = "Replacement-password-for-test";
    const passwordHash = await hashPassword(oldPassword);
    await db.insert(users).values([
      {
        id,
        email: "platform@example.test",
        displayName: "Platform",
        passwordHash,
        platformAdmin: true,
      },
      { id: otherId, email: "member@example.test", displayName: "Other", passwordHash },
    ]);
    await db
      .insert(tenants)
      .values({ id: tenantId, slug: "preserved", name: "Preserved organization" });
    const expiresAt = new Date(Date.now() + 60_000);
    await db
      .insert(sessions)
      .values(
        [id, otherId].map((userId) => ({
          id: randomUUID(),
          userId,
          tokenHash: randomUUID(),
          expiresAt,
        })),
      );
    await db
      .insert(accountTokens)
      .values({
        userId: id,
        tokenHash: randomUUID(),
        purpose: "reset",
        email: "platform@example.test",
        expiresAt,
      });

    expect(await listPlatformAdministrators(db)).toEqual([
      { id, email: "platform@example.test", active: true, verified: true },
    ]);
    await expect(recoverPlatformAdministrator(db, { id: otherId, password })).rejects.toThrow(
      "Aucun compte plateforme",
    );
    await expect(
      recoverPlatformAdministrator(db, { id, password, email: " MEMBER@example.test " }),
    ).rejects.toThrow("adresse e-mail appartient");
    expect(
      await recoverPlatformAdministrator(db, { id, password, email: " Recovery@example.test " }),
    ).toEqual({ email: "recovery@example.test", revokedSessions: 1 });

    const [recovered] = await db.select().from(users).where(eq(users.id, id));
    expect(recovered).toMatchObject({
      id,
      platformAdmin: true,
      isActive: true,
      emailVerified: true,
    });
    if (!recovered) throw new Error("Missing platform account after recovery");
    expect(await verifyPassword(password, recovered.passwordHash)).toBe(true);
    expect(await verifyPassword(oldPassword, recovered.passwordHash)).toBe(false);
    expect(
      (await db.select().from(users).where(eq(users.id, otherId)))[0]?.passwordHash ===
        passwordHash,
    ).toBe(true);
    expect(await db.select({ id: tenants.id }).from(tenants)).toEqual([{ id: tenantId }]);
    expect(await db.select().from(users)).toHaveLength(2);
    expect(
      (await db.select().from(sessions).where(eq(sessions.userId, id)))[0]?.revokedAt,
    ).toBeInstanceOf(Date);
    expect(
      (await db.select().from(sessions).where(eq(sessions.userId, otherId)))[0]?.revokedAt,
    ).toBeNull();
    expect(
      (await db.select().from(accountTokens).where(eq(accountTokens.userId, id)))[0]?.consumedAt,
    ).toBeInstanceOf(Date);
    expect((await db.select().from(auditEvents))[0]).toMatchObject({
      entityId: id,
      action: "platform.account_recovered",
      metadata: { emailChanged: true, revokedSessions: 1 },
    });
  } finally {
    await client.close();
  }
});
