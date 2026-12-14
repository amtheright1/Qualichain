import { z } from "zod";

export const industrialImpactDecisionSchema = z.object({
  successorId: z.uuid(),
  projectId: z.uuid(),
  decision: z.enum(["dismissed", "assigned"]),
  impactReason: z.string().trim().min(1).max(2000),
});
