import { z } from "zod";

export const industrialTaskSchema = z
  .object({
    id: z.uuid().optional(),
    projectId: z.uuid(),
    predecessorId: z.uuid().nullable().optional(),
    gateReviewId: z.uuid().nullable().optional(),
    deliverableId: z.uuid().nullable().optional(),
    expectedRevision: z.coerce.number().int().positive().optional(),
    title: z.string().trim().min(2).max(160),
    description: z.string().trim().max(2000).default(""),
    dueOn: z.iso.date().optional(),
    priority: z.enum(["normal", "high", "urgent"]).default("normal"),
    assigneeId: z.uuid(),
    verifierId: z.uuid().optional(),
    approverId: z.uuid(),
    preliminaryApprovers: z.array(z.uuid()).max(2).default([]),
  })
  .refine(
    (row) => {
      const participants = [row.assigneeId, row.approverId, ...row.preliminaryApprovers];
      if (row.verifierId) participants.push(row.verifierId);
      return new Set(participants).size === participants.length;
    },
    { path: ["approverId"] },
  );

export const industrialTaskDecisionSchema = z.object({
  id: z.uuid(),
  expectedRevision: z.coerce.number().int().positive(),
  decision: z.enum(["submit", "verify", "approve", "revise", "obsolete"]),
  reason: z.string().trim().min(1).max(2000),
});
