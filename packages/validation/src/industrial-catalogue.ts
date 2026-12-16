import { z } from "zod";
import { referenceCodeSchema } from "./reference";

const name = z.string().trim().min(2).max(160);
const optionalText = z.string().trim().max(240).optional();
export const industrialPartySchema = z.object({
  id: z.uuid().optional(),
  expectedUpdatedAt: z.iso.datetime().optional(),
  kind: z.enum(["customer", "supplier"]),
  code: referenceCodeSchema,
  name,
  sector: optionalText,
  country: optionalText,
  address: z.string().trim().max(500).optional(),
  qualityContact: optionalText,
  qualityEmail: z.email().optional(),
  externalReference: optionalText,
});
export const industrialPartyArchiveSchema = z.object({
  id: z.uuid(),
  expectedUpdatedAt: z.iso.datetime(),
  reason: z.string().trim().min(1).max(1000),
});
export const industrialFamilySchema = z.object({
  code: referenceCodeSchema,
  name,
  parentId: z.uuid().optional(),
});
export const industrialArticleDetailsSchema = z.object({
  productId: z.uuid(),
  expectedUpdatedAt: z.iso.datetime(),
  familyId: z.uuid().optional(),
  sourcing: z.enum(["make", "buy", "both"]).optional(),
  unitCode: z.string().trim().max(24).optional(),
});
export const industrialArticleReferenceSchema = z.object({
  productId: z.uuid(),
  partyId: z.uuid(),
  reference: z.string().trim().min(1).max(160),
});
export const industrialCustomerRequirementSchema = z.object({
  customerId: z.uuid(),
  code: referenceCodeSchema,
  expectedVersion: z.coerce.number().int().min(0),
  module: z.enum(["general", "special", "apqp", "fmea", "control_plan", "msa", "spc", "ppap"]),
  title: name,
  content: z.string().trim().min(1).max(4000),
  sourceReference: optionalText,
});

export const industrialCustomerClassificationSchema = industrialCustomerRequirementSchema
  .pick({ customerId: true, code: true, expectedVersion: true })
  .extend({
    classId: z.uuid(),
    label: name,
    symbol: z.string().trim().min(1).max(24).optional(),
    requirementId: z.uuid().optional(),
  });

export const coreToolReferenceContextSchema = z.object({
  projectId: z.uuid(),
  contextId: z.uuid(),
  module: z.enum(["apqp", "fmea", "control_plan", "msa", "spc", "ppap"]),
  customerId: z.uuid().optional(),
});

export const industrialDirectoryEditSchema = z
  .object({
    id: z.uuid(),
    expectedUpdatedAt: z.iso.datetime(),
    target: z.enum(["family", "location", "resource"]),
    action: z.enum(["rename", "archive"]),
    name: name.optional(),
    reason: z.string().trim().min(1).max(500),
  })
  .refine((v) => v.action !== "rename" || v.name !== undefined, { path: ["name"] })
  .refine((v) => v.target !== "resource" || v.action === "rename");
