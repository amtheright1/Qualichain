import { randomUUID } from "node:crypto";
import { hashPassword } from "@qualichain/auth";
import { and, asc, eq, isNull, ne, sql } from "drizzle-orm";
import type { Database } from "./client";
import { accountTokens, auditEvents, sessions, users } from "./schema";

export class PlatformRecoveryError extends Error {}

export function listPlatformAdministrators(db: Database) {
  return db
    .select({
      id: users.id,
      email: users.email,
      active: users.isActive,
      verified: users.emailVerified,
    })
    .from(users)
    .where(eq(users.platformAdmin, true))
    .orderBy(asc(users.email));
}

export async function recoverPlatformAdministrator(
  db: Database,
  input: { id: string; password: string; email?: string },
) {
  const email = input.email?.trim().toLowerCase();
  if (!/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(input.id)) {
    throw new PlatformRecoveryError("Indiquez l’identifiant du compte plateforme à récupérer.");
  }
  const bytes = Buffer.byteLength(input.password);
  if (bytes < 16 || bytes > 72) {
    throw new PlatformRecoveryError("Le mot de passe doit contenir de 16 à 72 octets UTF-8.");
  }
  if (
    email !== undefined &&
    (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      email.length > 254 ||
      email.endsWith("@demo.qualichain.local"))
  ) {
    throw new PlatformRecoveryError(
      "Choisissez une adresse e-mail valide et dédiée au compte plateforme.",
    );
  }

  const passwordHash = await hashPassword(input.password);
  return db.transaction(async (tx) => {
    const scope = and(eq(users.id, input.id), eq(users.platformAdmin, true));
    const [account] = await tx
      .select({ email: users.email })
      .from(users)
      .where(scope)
      .for("update");
    if (!account)
      throw new PlatformRecoveryError("Aucun compte plateforme ne correspond à cet identifiant.");

    const emailChanged = email !== undefined && email !== account.email;
    if (emailChanged) {
      const [taken] = await tx
        .select({ id: users.id })
        .from(users)
        .where(and(eq(sql`lower(${users.email})`, email), ne(users.id, input.id)))
        .limit(1);
      if (taken)
        throw new PlatformRecoveryError("Cette adresse e-mail appartient déjà à un autre compte.");
    }

    const now = new Date();
    await tx
      .update(users)
      .set({ passwordHash, email: emailChanged ? email : undefined, updatedAt: now })
      .where(scope);
    const revoked = await tx
      .update(sessions)
      .set({ revokedAt: now })
      .where(and(eq(sessions.userId, input.id), isNull(sessions.revokedAt)))
      .returning({ id: sessions.id });
    await tx
      .update(accountTokens)
      .set({ consumedAt: now })
      .where(and(eq(accountTokens.userId, input.id), isNull(accountTokens.consumedAt)));
    await tx.insert(auditEvents).values({
      id: randomUUID(),
      action: "platform.account_recovered",
      entityType: "user",
      entityId: input.id,
      metadata: { emailChanged, revokedSessions: revoked.length },
    });
    return { email: email ?? account.email, revokedSessions: revoked.length };
  });
}
