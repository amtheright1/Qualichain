import { z } from "zod";
import { referenceCodeSchema } from "./reference";

const name = z.string().trim().min(2).max(160);
const reason = z.string().trim().min(1).max(2000);
const siteCodeAndName = { siteId: z.uuid(), code: referenceCodeSchema, name };
export const industrialLocationSchema = z.object({
  ...siteCodeAndName,
  kind: z.enum(["workshop", "line", "station"]),
  parentId: z.uuid().optional(),
});
export const industrialResourceSchema = z.object({
  ...siteCodeAndName,
  kind: z.enum(["machine", "equipment", "tool"]),
  locationId: z.uuid().optional(),
  details: z.string().trim().max(2000).optional(),
});
export const industrialResourceStatusSchema = z.object({
  resourceId: z.uuid(),
  expectedUpdatedAt: z.iso.datetime(),
  status: z.enum(["active", "unavailable", "archived"]),
  reason,
});
export const industrialRoutingSchema = z.union([
  z.object({
    ...siteCodeAndName,
    productId: z.uuid(),
    productRevisionId: z.uuid().optional(),
    reason,
  }),
  z.object({ routingId: z.uuid(), expectedVersion: z.coerce.number().int().positive(), reason }),
]);
export const industrialRoutingChangeSchema = z.object({
  routingVersionId: z.uuid(),
  expectedLock: z.coerce.number().int().min(0),
});
export const industrialRoutingOperationSchema = industrialRoutingChangeSchema.extend({
  operationId: z.uuid().optional(),
  code: referenceCodeSchema,
  name,
  sequence: z.coerce.number().int().min(1).max(99999),
  cycleSeconds: z.coerce.number().int().min(0).max(604800).optional(),
  workstationId: z.uuid().optional(),
  sourceStepId: z.uuid().optional(),
});
export const industrialRoutingEdgeSchema = industrialRoutingChangeSchema.extend({
  fromId: z.uuid(),
  toId: z.uuid(),
  kind: z.enum(["sequence", "decision", "parallel", "rework"]),
  label: z.string().trim().max(200).optional(),
});
export const industrialRoutingEdgeRemovalSchema = industrialRoutingChangeSchema.extend({
  edgeId: z.uuid(),
});
export const industrialOperationUseSchema = industrialRoutingChangeSchema.extend({
  operationId: z.uuid(),
  type: z.enum(["resource", "instrument", "specification", "document", "bom"]),
  targetId: z.uuid(),
});
