"use server";

import { randomUUID } from "node:crypto";
import { auditEvents } from "@qualichain/db/schema";
import {
  customRoleSchema,
  firstValidationError,
  formUuid,
  industrialSiteSchema,
  invitationSchema,
  organizationIdentitySchema,
  personalPreferencesSchema,
  qualityPreferencesSchema,
  regionalSchema,
} from "@qualichain/validation";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { FormState } from "@/lib/form-state";
import { getLocale, LOCALE_COOKIE } from "@/lib/i18n";
import { inviteCollaborator, manageInvitation } from "@/server/account-governance";
import { sendGovernanceMail } from "@/server/governance-mail";
import {
  advanceOnboarding,
  assertTenantAdmin,
  assignScopedProjectRole,
  sanitizeImage,
  saveIndustrialSite,
  savePerson,
  saveTenantRole,
  setCollaboratorAccess,
  setCollaboratorSites,
  setOrganizationRole,
  updateOrganization,
} from "@/server/organization-governance";
import { isUniqueViolation, ServiceError } from "@/server/services";
import { getAuthSecret, requireRequestContext, sessionCookieOptions } from "@/server/session";

function fail(error: unknown): FormState {
  return {
    error:
      error instanceof ServiceError
        ? error.code
        : isUniqueViolation(error)
          ? "invalid_input"
          : "unknown",
  };
}

function list(form: FormData, key: string): string[] {
  return form.getAll(key).filter((value): value is string => typeof value === "string");
}

export async function organizationSettingsAction(_: FormState, form: FormData): Promise<FormState> {
  const context = await requireRequestContext(true);
  const section = form.get("section");
  const onboarding = form.get("onboarding") === "1";
  const values = Object.fromEntries(form);
  try {
    assertTenantAdmin(context.actor);
    if (section === "identity") {
      const data = organizationIdentitySchema.safeParse(values);
      if (!data.success) return { error: firstValidationError(data.error) };
      const { tenantName, ...profile } = data.data;
      const logo = form.get("removeLogo") === "1" ? null : await sanitizeImage(form.get("logo"));
      await updateOrganization(context.db, context.actor, {
        name: tenantName,
        profile,
        logo,
        step: onboarding ? 1 : undefined,
      });
    } else if (section === "regional") {
      const data = regionalSchema.safeParse(values);
      if (!data.success) return { error: firstValidationError(data.error) };
      await updateOrganization(context.db, context.actor, {
        profile: data.data,
        step: onboarding ? 2 : undefined,
      });
    } else if (section === "quality") {
      const data = qualityPreferencesSchema.safeParse({
        standards: list(form, "standards"),
        notifications: form.get("notifications") === "1",
      });
      if (!data.success) return { error: firstValidationError(data.error) };
      await updateOrganization(context.db, context.actor, {
        profile: onboarding ? data.data : { standards: data.data.standards },
        step: onboarding ? 3 : undefined,
      });
    } else if (section === "notifications" && !onboarding) {
      await updateOrganization(context.db, context.actor, {
        profile: { notifications: form.get("notifications") === "1" },
      });
    } else {
      return { error: "invalid_input" };
    }
  } catch (error) {
    return fail(error);
  }
  revalidatePath("/organization");
  if (onboarding) redirect("/onboarding");
  return { success: "saved" };
}

export async function advanceOnboardingAction(_: FormState, form: FormData): Promise<FormState> {
  const context = await requireRequestContext(true);
  const step = Number(form.get("step"));
  if (!Number.isInteger(step)) return { error: "invalid_input" };
  try {
    await advanceOnboarding(context.db, context.actor, step);
  } catch (error) {
    return fail(error);
  }
  redirect(step === 7 ? "/workspace" : "/onboarding");
}

export async function saveSiteAction(_: FormState, form: FormData): Promise<FormState> {
  const context = await requireRequestContext(true);
  const values = Object.fromEntries(form);
  const parsed = industrialSiteSchema.safeParse({
    ...values,
    id: values.id || undefined,
    managerUserId: values.managerUserId || undefined,
  });
  if (!parsed.success) return { error: firstValidationError(parsed.error) };
  try {
    await saveIndustrialSite(context.db, context.actor, parsed.data);
  } catch (error) {
    return fail(error);
  }
  revalidatePath("/sites");
  revalidatePath("/onboarding");
  return { success: "saved" };
}

export async function inviteAction(_: FormState, form: FormData): Promise<FormState> {
  const context = await requireRequestContext(true);
  const data = invitationSchema.safeParse({
    ...Object.fromEntries(form),
    siteIds: list(form, "siteIds"),
    administrator: form.get("administrator") === "1",
    siteScope: form.get("siteScope"),
    organizationRoleId: form.get("organizationRoleId") || undefined,
    suggestedProjectRoleId: form.get("suggestedProjectRoleId") || undefined,
  });
  if (!data.success) return { error: firstValidationError(data.error) };
  try {
    const mail = await inviteCollaborator(
      context.db,
      context.actor,
      data.data,
      await getLocale(),
      getAuthSecret(),
    );
    const delivered = await sendGovernanceMail(mail);
    revalidatePath("/users");
    revalidatePath("/onboarding");
    return delivered === "failed"
      ? { success: "saved", warning: "mail_failed" }
      : { success: delivered === "local" ? "invite_local" : "invite_sent" };
  } catch (error) {
    return fail(error);
  }
}

export async function manageInvitationAction(_: FormState, form: FormData): Promise<FormState> {
  const context = await requireRequestContext(true);
  const id = formUuid.safeParse(form.get("invitationId"));
  const command = form.get("command");
  if (!id.success || (command !== "resend" && command !== "cancel"))
    return { error: "invalid_input" };
  try {
    const mail = await manageInvitation(
      context.db,
      context.actor,
      id.data,
      command,
      getAuthSecret(),
    );
    const delivered = mail ? await sendGovernanceMail(mail) : null;
    revalidatePath("/users");
    return delivered === "failed"
      ? { success: "saved", warning: "mail_failed" }
      : {
          success:
            delivered === "local" ? "invite_local" : delivered === "sent" ? "invite_sent" : "saved",
        };
  } catch (error) {
    return fail(error);
  }
}

export async function collaboratorAccessAction(_: FormState, form: FormData): Promise<FormState> {
  const context = await requireRequestContext();
  const userId = formUuid.safeParse(form.get("userId"));
  const status = form.get("status");
  const reason = String(form.get("reason") ?? "").trim();
  if (!userId.success || (status !== "active" && status !== "suspended" && status !== "archived"))
    return { error: "invalid_input" };
  try {
    await setCollaboratorAccess(context.db, context.actor, userId.data, status, reason);
  } catch (error) {
    return fail(error);
  }
  revalidatePath("/users");
  return { success: "saved" };
}

export async function collaboratorSitesAction(_: FormState, form: FormData): Promise<FormState> {
  const context = await requireRequestContext();
  const userId = formUuid.safeParse(form.get("userId"));
  const entries = list(form, "siteIds").map((item) => formUuid.safeParse(item));
  const siteScope = form.get("siteScope");
  if (
    !userId.success ||
    entries.some((item) => !item.success) ||
    (siteScope !== "all" && siteScope !== "selected" && siteScope !== "none")
  )
    return { error: "invalid_input" };
  try {
    await setCollaboratorSites(
      context.db,
      context.actor,
      userId.data,
      entries.flatMap((item) => (item.success ? [item.data] : [])),
      siteScope,
    );
  } catch (error) {
    return fail(error);
  }
  revalidatePath("/users");
  return { success: "saved" };
}

export async function saveRoleAction(_: FormState, form: FormData): Promise<FormState> {
  const context = await requireRequestContext(true);
  const values = Object.fromEntries(form);
  const data = customRoleSchema.safeParse({
    ...values,
    id: values.id || undefined,
    permissions: list(form, "permissions"),
  });
  if (!data.success) return { error: firstValidationError(data.error) };
  try {
    await saveTenantRole(context.db, context.actor, data.data);
  } catch (error) {
    return fail(error);
  }
  revalidatePath("/roles");
  revalidatePath("/onboarding");
  return { success: "saved" };
}

export async function organizationRoleAssignmentAction(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const context = await requireRequestContext();
  const user = formUuid.safeParse(form.get("userId"));
  const role = formUuid.nullable().safeParse(form.get("roleId") || null);
  if (!user.success || !role.success) return { error: "invalid_input" };
  try {
    await setOrganizationRole(context.db, context.actor, user.data, role.data);
    revalidatePath(`/users/${user.data}`);
    return { success: "saved" };
  } catch (error) {
    return fail(error);
  }
}

export async function scopedRoleAssignmentAction(_: FormState, form: FormData): Promise<FormState> {
  const context = await requireRequestContext();
  const project = formUuid.safeParse(form.get("projectId"));
  const member = formUuid.safeParse(form.get("membershipId"));
  const role = formUuid.nullable().safeParse(form.get("roleId") || null);
  const previous = formUuid.optional().safeParse(form.get("replaceRoleId") || undefined);
  if (!project.success || !member.success || !role.success || !previous.success)
    return { error: "invalid_input" };
  const remove = form.get("remove") === "1";
  try {
    const contact = await assignScopedProjectRole(
      context.db,
      context.actor,
      project.data,
      member.data,
      role.data,
      remove,
      previous.data,
      form.get("designateLead") === "1",
    );
    const result =
      remove || !contact.notify
        ? null
        : await sendGovernanceMail({ ...contact, to: contact.email, kind: "project_assigned" });
    revalidatePath("/roles");
    revalidatePath("/users");
    revalidatePath("/apqp");
    revalidatePath(`/apqp/projects/${project.data}`);
    if (result === "failed") {
      await context.db.insert(auditEvents).values({
        id: randomUUID(),
        tenantId: context.actor.tenantId,
        actorUserId: context.actor.userId,
        action: "project.assignment_delivery_failed",
        entityType: "project",
        entityId: project.data,
      });
      return { success: "saved", warning: "mail_failed" };
    }
    return { success: "saved" };
  } catch (error) {
    return fail(error);
  }
}

export async function personalProfileAction(_: FormState, form: FormData): Promise<FormState> {
  const context = await requireRequestContext(true);
  const data = personalPreferencesSchema.safeParse({
    ...Object.fromEntries(form),
    notifications: form.get("notifications") === "1",
  });
  if (!data.success) return { error: firstValidationError(data.error) };
  try {
    const { locale, ...profile } = data.data;
    const photo = form.get("removePhoto") === "1" ? "" : await sanitizeImage(form.get("photo"));
    await savePerson(
      context.db,
      context.user.id,
      photo === undefined ? profile : { ...profile, photo },
      locale,
    );
    const store = await cookies();
    store.set(LOCALE_COOKIE, locale, { ...sessionCookieOptions(), maxAge: 31_536_000 });
  } catch (error) {
    return fail(error);
  }
  revalidatePath("/settings");
  return { success: "saved" };
}
