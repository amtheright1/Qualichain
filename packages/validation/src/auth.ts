import { ROLES } from "@qualichain/domain";
import { z } from "zod";

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email("invalid_email")
  .max(254, "email_too_long");

export const passwordSchema = z
  .string()
  .min(8, "password_too_short")
  .max(72, "password_too_long")
  .refine((value) => new TextEncoder().encode(value).length <= 72, "password_too_long");

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "password_required").max(128, "password_too_long"),
});

export const registerSchema = z
  .object({
    tenantName: z.string().trim().min(2, "tenant_name_too_short").max(120, "tenant_name_too_long"),
    displayName: z.string().trim().min(2, "name_too_short").max(120, "name_too_long"),
    email: emailSchema,
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((input) => input.password === input.confirmPassword, {
    message: "passwords_mismatch",
    path: ["confirmPassword"],
  });

export const createSiteSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9-]{2,12}$/, "invalid_site_code"),
  name: z.string().trim().min(2, "site_name_too_short").max(120, "site_name_too_long"),
});

export const createUserSchema = z.object({
  email: emailSchema,
  displayName: z.string().trim().min(2, "name_too_short").max(120, "name_too_long"),
  password: passwordSchema,
  role: z.enum(ROLES),
  siteId: z.string().uuid("invalid_site").nullable().optional(),
});

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "password_required"),
    newPassword: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((input) => input.newPassword === input.confirmPassword, {
    message: "passwords_mismatch",
    path: ["confirmPassword"],
  });

export const localeSchema = z.enum(["fr", "en", "ar"]);

export type LoginInput = z.infer<typeof loginSchema>;
export type RegisterInput = z.infer<typeof registerSchema>;
export type CreateSiteInput = z.infer<typeof createSiteSchema>;
export type CreateUserInput = z.infer<typeof createUserSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
export type Locale = z.infer<typeof localeSchema>;

export function firstValidationError(error: z.ZodError): string {
  const issue = error.issues[0];
  return issue?.message ?? "unknown";
}
