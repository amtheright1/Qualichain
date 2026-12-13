import { z } from "zod";

export const referenceCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9][A-Z0-9._-]{1,31}$/, "invalid_reference_code");

export const productRevisionSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9][A-Z0-9.-]{0,15}$/, "invalid_revision");

const referenceName = z
  .string()
  .trim()
  .min(2, "reference_name_too_short")
  .max(160, "name_too_long");
const referenceDescription = z.string().trim().max(2000, "description_too_long").optional();
const optionalUuid = z.string().uuid("invalid_reference").nullable().optional();
const changeReason = z.string().trim().min(1).max(2000);

const optionalDecimal = z.preprocess(
  (value) => (value === "" || value === null || value === undefined ? undefined : value),
  z.coerce.number().finite("invalid_number").optional(),
);

export const createProductSchema = z.object({
  code: referenceCodeSchema,
  name: referenceName,
  description: referenceDescription,
  itemType: z
    .enum(["finished", "assembly", "component", "raw_material", "intermediate"])
    .optional(),
});

export const createProductRevisionSchema = z.object({
  productId: z.string().uuid("invalid_product"),
  revision: productRevisionSchema,
  label: z.string().trim().max(160, "name_too_long").optional(),
  projectId: optionalUuid,
  siteId: optionalUuid,
  previousRevisionId: optionalUuid,
  changeReason: changeReason.optional(),
});

export const createProcessSchema = z.object({
  productRevisionId: z.string().uuid("invalid_product_revision"),
  code: referenceCodeSchema,
  name: referenceName,
  siteId: optionalUuid,
});

export const createProcessStepSchema = z.object({
  processId: z.string().uuid("invalid_process"),
  sequence: z.coerce.number().int("invalid_sequence").min(1, "invalid_sequence").max(9999),
  code: referenceCodeSchema,
  name: referenceName,
  description: referenceDescription,
});

export const createWorkElementSchema = z.object({
  processStepId: z.string().uuid("invalid_process_step"),
  categoryId: z.string().uuid("invalid_work_element_category"),
  name: referenceName,
  description: referenceDescription,
});

export const createCharacteristicSchema = z
  .object({
    productRevisionId: z.string().uuid("invalid_product_revision"),
    classId: z.string().uuid("invalid_characteristic_class"),
    customerSymbolId: optionalUuid,
    code: referenceCodeSchema,
    name: referenceName,
    description: referenceDescription,
    unit: z.string().trim().max(24, "unit_too_long").optional(),
    nominalValue: optionalDecimal,
    lowerLimit: optionalDecimal,
    upperLimit: optionalDecimal,
    kind: z.enum(["product", "process"]).optional(),
    acceptanceCriterion: changeReason.optional(),
    sourceReference: referenceDescription,
    previousSpecificationId: optionalUuid,
    changeReason: changeReason.optional(),
  })
  .superRefine((input, context) => {
    if (
      input.lowerLimit !== undefined &&
      input.upperLimit !== undefined &&
      input.lowerLimit > input.upperLimit
    ) {
      context.addIssue({
        code: "custom",
        message: "characteristic_limits_invalid",
        path: ["upperLimit"],
      });
    }
    if (
      input.acceptanceCriterion &&
      [input.nominalValue, input.lowerLimit, input.upperLimit].some((value) => value !== undefined)
    ) {
      context.addIssue({
        code: "custom",
        message: "qualitative_specification_has_numbers",
        path: ["acceptanceCriterion"],
      });
    }
  });

export const revisionScopeSchema = z.object({
  siteId: z.string().uuid(),
  projectId: optionalUuid,
});
export const attachRevisionSchema = revisionScopeSchema.extend({
  revisionId: z.string().uuid(),
});
export const resolveApplicabilitySchema = revisionScopeSchema.extend({
  productId: z.string().uuid(),
  on: z.iso.date(),
});
export const scheduleApplicabilitySchema = z
  .object({
    contextId: z.string().uuid(),
    startsOn: z.iso.date(),
    endsOn: z.iso.date().nullable().optional(),
    reason: changeReason,
  })
  .refine((input) => !input.endsOn || input.endsOn > input.startsOn, {
    path: ["endsOn"],
    message: "industrial_applicability_dates_invalid",
  });
export const closeApplicabilitySchema = z.object({
  applicabilityId: z.string().uuid(),
  expectedEndsOn: z.iso.date().nullable(),
  closesOn: z.iso.date(),
  reason: changeReason,
});
export const archiveArticleSchema = z.object({
  productId: z.string().uuid(),
  expectedUpdatedAt: z.date(),
  reason: changeReason,
});
export type RevisionScopeInput = z.input<typeof revisionScopeSchema>;
export type AttachRevisionInput = z.input<typeof attachRevisionSchema>;
export type ResolveApplicabilityInput = z.input<typeof resolveApplicabilitySchema>;
export type ScheduleApplicabilityInput = z.input<typeof scheduleApplicabilitySchema>;
export type CloseApplicabilityInput = z.input<typeof closeApplicabilitySchema>;
export type ArchiveArticleInput = z.input<typeof archiveArticleSchema>;

export const linkCharacteristicSchema = z.object({
  characteristicId: z.string().uuid("invalid_characteristic"),
  processStepId: z.string().uuid("invalid_process_step"),
});

export const unlinkCharacteristicSchema = linkCharacteristicSchema;

export const createCustomerSymbolSchema = z.object({
  code: referenceCodeSchema,
  label: referenceName,
  description: referenceDescription,
});

export const createCharacteristicClassSchema = createCustomerSymbolSchema;
export const createWorkElementCategorySchema = createCustomerSymbolSchema;

export type CreateProductInput = z.infer<typeof createProductSchema>;
export type CreateProductRevisionInput = z.infer<typeof createProductRevisionSchema>;
export type CreateProcessInput = z.infer<typeof createProcessSchema>;
export type CreateProcessStepInput = z.infer<typeof createProcessStepSchema>;
export type CreateWorkElementInput = z.infer<typeof createWorkElementSchema>;
export type CreateCharacteristicInput = z.infer<typeof createCharacteristicSchema>;
export type LinkCharacteristicInput = z.infer<typeof linkCharacteristicSchema>;
export type CreateCustomerSymbolInput = z.infer<typeof createCustomerSymbolSchema>;
export type CreateCharacteristicClassInput = z.infer<typeof createCharacteristicClassSchema>;
export type CreateWorkElementCategoryInput = z.infer<typeof createWorkElementCategorySchema>;
