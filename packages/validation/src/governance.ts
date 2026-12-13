import { z } from "zod";
import { createSiteSchema, emailSchema, passwordSchema } from "./auth";
import { COUNTRY_CODES } from "./countries";

export const SECTORS = [
  "automotive",
  "aerospace",
  "food",
  "electronics",
  "mechanical",
  "pharmaceutical",
  "other",
] as const;
export const STANDARDS = [
  "ISO 9001",
  "IATF 16949",
  "AIAG",
  "AIAG-VDA",
  "AS9100",
  "AS9145",
  "customer",
  "other",
] as const;
export const SITE_TYPES = ["factory", "laboratory", "headquarters", "warehouse", "other"] as const;
export const formUuid = z.string().uuid("invalid_input");
const optionalText = (max: number) => z.string().trim().max(max, "invalid_input").default("");
const requiredText = (max: number) =>
  z.string().trim().min(1, "invalid_input").max(max, "invalid_input");

export const timeZoneSchema = optionalText(100).refine((value) => {
  if (!value) return true;
  if (!/^(?:UTC|[A-Za-z_]+(?:\/[A-Za-z_+0-9-]+)+)$/.test(value)) return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}, "invalid_time_zone");

export const organizationIdentitySchema = z.object({
  tenantName: requiredText(120),
  tradeName: optionalText(120),
  sector: z.enum(SECTORS, "invalid_input"),
  country: z
    .string()
    .trim()
    .toUpperCase()
    .refine((value) => COUNTRY_CODES.includes(value), "invalid_country"),
  city: requiredText(120),
  address: optionalText(250),
  website: optionalText(250).refine((value) => {
    if (!value) return true;
    try {
      const url = new URL(value);
      return ["https:", "http:"].includes(url.protocol) && !url.username && !url.password;
    } catch {
      return false;
    }
  }, "invalid_website"),
  contactEmail: emailSchema,
  phone: optionalText(40),
});

export const personSchema = z.object({
  firstName: requiredText(60),
  lastName: requiredText(60),
  jobTitle: optionalText(120),
});

export const passwordConfirmationSchema = z
  .object({
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, "passwords_mismatch");

export const organizationRequestSchema = organizationIdentitySchema
  .merge(personSchema)
  .extend({
    email: emailSchema,
    password: passwordSchema,
    confirmPassword: z.string().min(1, "password_required"),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "passwords_mismatch",
    path: ["confirmPassword"],
  });

export const regionalSchema = z.object({
  country: organizationIdentitySchema.shape.country,
  language: z.enum(["fr", "en"], "invalid_input"),
  timeZone: timeZoneSchema.refine(Boolean, "invalid_time_zone"),
  dateFormat: z.enum(["dmy", "mdy", "ymd"], "invalid_input"),
  hourFormat: z.enum(["12", "24"], "invalid_input"),
  numberFormat: z.enum(["fr-FR", "en-GB", "en-US", "fr-CA"], "invalid_input"),
  decimalSeparator: z.enum([".", ","], "invalid_input"),
  weekStart: z.enum(["monday", "sunday"], "invalid_input"),
  units: z.enum(["metric", "imperial"], "invalid_input"),
});

export const qualityPreferencesSchema = z.object({
  standards: z.array(z.enum(STANDARDS, "invalid_input")).max(STANDARDS.length),
  notifications: z.boolean(),
});

export const industrialSiteSchema = createSiteSchema.extend({
  id: formUuid.optional(),
  type: z.enum(SITE_TYPES, "invalid_input"),
  country: organizationIdentitySchema.shape.country,
  city: requiredText(120),
  address: optionalText(250),
  manager: optionalText(120),
  managerUserId: formUuid.optional(),
  timeZone: timeZoneSchema,
  description: optionalText(500),
  status: z.enum(["active", "inactive", "archived"], "invalid_input"),
});

export const invitationSchema = personSchema.extend({
  email: emailSchema,
  administrator: z.boolean(),
  siteIds: z.array(formUuid).max(50, "invalid_input"),
  siteScope: z.enum(["all", "selected", "none"], "invalid_input").optional(),
  organizationRoleId: formUuid.optional(),
  suggestedProjectRoleId: formUuid.optional(),
  message: optionalText(600),
});

export const personalPreferencesSchema = personSchema.extend({
  locale: z.enum(["fr", "en"], "invalid_input"),
  timeZone: timeZoneSchema,
  notifications: z.boolean(),
});

export const customRoleSchema = z.object({
  id: formUuid.optional(),
  name: requiredText(80),
  scope: z.enum(["organization", "project"], "invalid_input").optional(),
  description: optionalText(300),
  permissions: z.array(z.string()).max(50, "invalid_input"),
  status: z.enum(["active", "inactive", "archived"], "invalid_input"),
});

export type OrganizationRequest = z.infer<typeof organizationRequestSchema>;
export type IndustrialSiteInput = z.infer<typeof industrialSiteSchema>;
export type InvitationInput = z.infer<typeof invitationSchema>;
