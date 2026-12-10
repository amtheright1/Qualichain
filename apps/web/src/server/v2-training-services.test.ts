import { randomUUID } from "node:crypto";
import type { Database } from "@qualichain/db/client";
import {
  auditEvents,
  memberships,
  sites,
  tenants,
  users,
  v2TrainingAttempts,
} from "@qualichain/db/schema";
import { createTestDatabase } from "@qualichain/db/test-utils";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { trainingLocale, trainingText } from "../lib/v2-training-messages";
import type { Actor } from "./services";
import {
  DEMO_COURSE,
  listMyTrainingAttempts,
  scoreDemoQuiz,
  submitTrainingAttempt,
} from "./v2-training-services";

let db: Database;
let close: () => Promise<void>;
beforeAll(async () => {
  const test = await createTestDatabase();
  db = test.db;
  close = () => test.client.close();
}, 30_000);
afterAll(async () => close());

describe("increment 19 — isolated V2 training", () => {
  it("scores the versioned fictional quiz, records attributed attempts and rejects conflicting replays", async () => {
    const tenantId = randomUUID(),
      otherTenantId = randomUUID();
    const siteId = randomUUID(),
      otherSiteId = randomUUID(),
      userId = randomUUID();
    await db.insert(tenants).values([
      { id: tenantId, name: "Training A", slug: "training-a" },
      { id: otherTenantId, name: "Training B", slug: "training-b" },
    ]);
    await db.insert(sites).values([
      { id: siteId, tenantId, code: "TA", name: "A" },
      { id: otherSiteId, tenantId, code: "TB", name: "B" },
    ]);
    await db.insert(users).values({
      id: userId,
      displayName: "Learner",
      email: "training-learner@example.test",
      passwordHash: "demo-only",
    });
    await db.insert(memberships).values([
      { id: randomUUID(), tenantId, siteId, userId, role: "operator" },
      { id: randomUUID(), tenantId: otherTenantId, userId, role: "operator" },
    ]);
    const learner: Actor = { tenantId, siteId, userId, role: "operator" };
    const answers = { q1: "b", q2: "a", q3: "b" };
    expect(scoreDemoQuiz(answers).correctCount).toBe(2);
    expect(() => scoreDemoQuiz({ ...answers, extra: "a" })).toThrow("v2_training_answers_invalid");
    const input = {
      clientAttemptId: randomUUID(),
      courseCode: DEMO_COURSE.code,
      courseVersion: DEMO_COURSE.version,
      answers,
    };
    const first = await submitTrainingAttempt(db, learner, input);
    expect(first).toMatchObject({ correctCount: 2, questionCount: 3, duplicate: false });
    expect(await submitTrainingAttempt(db, learner, input)).toMatchObject({
      id: first.id,
      duplicate: true,
    });
    await expect(
      submitTrainingAttempt(db, learner, {
        ...input,
        answers: { ...answers, q2: "c" },
      }),
    ).rejects.toThrow("v2_training_conflict");
    await expect(
      submitTrainingAttempt(db, learner, {
        ...input,
        clientAttemptId: randomUUID(),
        courseVersion: 999,
      }),
    ).rejects.toThrow("v2_training_course_unavailable");
    expect(await listMyTrainingAttempts(db, learner)).toHaveLength(1);
    expect(await listMyTrainingAttempts(db, { ...learner, siteId: otherSiteId })).toHaveLength(0);
    expect(
      await listMyTrainingAttempts(db, {
        ...learner,
        tenantId: otherTenantId,
        siteId: null,
      }),
    ).toHaveLength(0);
    expect(
      await db.select().from(auditEvents).where(eq(auditEvents.entityId, first.id)),
    ).toHaveLength(1);
    await expect(
      db
        .update(v2TrainingAttempts)
        .set({ correctCount: 3 })
        .where(eq(v2TrainingAttempts.id, first.id)),
    ).rejects.toThrow();
    expect((await listMyTrainingAttempts(db, learner))[0]?.correctCount).toBe(2);
  }, 30_000);

  it("exposes an Arabic-only V2 training translation, without changing the FR/EN app locales", () => {
    expect(trainingLocale("ar")).toBe("ar");
    expect(trainingLocale("unknown")).toBe("fr");
    expect(trainingText("ar", "warning")).toContain("غير معياري");
    expect(trainingText("en", "q1")).not.toBe(trainingText("ar", "q1"));
  });
});
