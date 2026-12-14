"use server";

import {
  assignProjectMemberSchema,
  createApqpProjectSchema,
  firstValidationError,
  initializeApqpProjectSchema,
  projectDeliverableDependencySchema,
  projectDeliverableUpdateSchema,
  projectGateReviewSchema,
  projectPhaseScheduleSchema,
  projectPhaseStatusSchema,
} from "@qualichain/validation";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { FormState } from "@/lib/form-state";
import {
  assignProjectMember,
  changeProjectDeliverableDependency,
  createProjectFromTemplate,
  initializeProjectFromTemplate,
  recordProjectGateReview,
  setProjectPhaseStatus,
  updateProjectDeliverable,
  updateProjectPhaseSchedule,
} from "@/server/apqp-services";
import { ServiceError } from "@/server/services";
import { requireRequestContext } from "@/server/session";

function formString(formData: FormData, key: string): string | undefined {
  const value = formData.get(key);
  return typeof value === "string" ? value : undefined;
}

function selectedStrings(formData: FormData, key: string): string[] {
  return formData.getAll(key).filter((value): value is string => typeof value === "string");
}

function actionError(error: unknown): string {
  return error instanceof ServiceError ? error.code : "unknown";
}

function revalidateApqp(projectId?: string): void {
  revalidatePath("/apqp");
  revalidatePath("/reference");
  revalidatePath("/dashboard");
  if (projectId) {
    revalidatePath(`/apqp/projects/${projectId}`);
  }
}

export async function createApqpProjectAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const context = await requireRequestContext();
  const parsed = createApqpProjectSchema.safeParse({
    code: formString(formData, "code"),
    name: formString(formData, "name"),
    siteId: formString(formData, "siteId"),
    templateId: formString(formData, "templateId"),
    teamMembershipIds: selectedStrings(formData, "teamMembershipIds"),
  });
  if (!parsed.success) {
    return { error: firstValidationError(parsed.error) };
  }

  let project: { id: string; code: string };
  try {
    project = await createProjectFromTemplate(context.db, context.actor, parsed.data);
  } catch (error) {
    return { error: actionError(error) };
  }
  revalidateApqp(project.id);
  redirect(`/apqp/projects/${project.id}`);
}

export async function projectDeliverableDependencyAction(
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  const { db, actor } = await requireRequestContext();
  const parsed = projectDeliverableDependencySchema.safeParse({
    projectId: form.get("projectId"),
    predecessorId: form.get("predecessorId"),
    successorId: form.get("successorId"),
    operation: form.get("operation"),
  });
  if (!parsed.success) return { error: firstValidationError(parsed.error) };
  try {
    await changeProjectDeliverableDependency(db, actor, parsed.data);
  } catch (error) {
    return { error: actionError(error) };
  }
  revalidateApqp(parsed.data.projectId);
  return { success: "apqp.dependency.saved" };
}

export async function initializeApqpProjectAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const context = await requireRequestContext();
  const parsed = initializeApqpProjectSchema.safeParse({
    projectId: formString(formData, "projectId"),
    templateId: formString(formData, "templateId"),
    teamMembershipIds: selectedStrings(formData, "teamMembershipIds"),
  });
  if (!parsed.success) {
    return { error: firstValidationError(parsed.error) };
  }
  try {
    await initializeProjectFromTemplate(context.db, context.actor, parsed.data);
  } catch (error) {
    return { error: actionError(error) };
  }
  revalidateApqp(parsed.data.projectId);
  return { success: "apqp.project.initialized" };
}

export async function assignApqpProjectMemberAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const context = await requireRequestContext();
  const parsed = assignProjectMemberSchema.safeParse({
    projectId: formString(formData, "projectId"),
    membershipId: formString(formData, "membershipId"),
  });
  if (!parsed.success) {
    return { error: firstValidationError(parsed.error) };
  }
  try {
    await assignProjectMember(context.db, context.actor, parsed.data);
  } catch (error) {
    return { error: actionError(error) };
  }
  revalidateApqp(parsed.data.projectId);
  return { success: "apqp.team.memberAssigned" };
}

export async function updateProjectPhaseScheduleAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const context = await requireRequestContext();
  const parsed = projectPhaseScheduleSchema.safeParse({
    projectId: formString(formData, "projectId"),
    phaseId: formString(formData, "phaseId"),
    plannedStartDate: formString(formData, "plannedStartDate") ?? null,
    dueDate: formString(formData, "dueDate") ?? null,
    comment: formString(formData, "comment"),
  });
  if (!parsed.success) {
    return { error: firstValidationError(parsed.error) };
  }
  try {
    await updateProjectPhaseSchedule(context.db, context.actor, parsed.data);
  } catch (error) {
    return { error: actionError(error) };
  }
  revalidateApqp(parsed.data.projectId);
  return { success: "apqp.phase.scheduleUpdated" };
}

export async function setProjectPhaseStatusAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const context = await requireRequestContext();
  const parsed = projectPhaseStatusSchema.safeParse({
    projectId: formString(formData, "projectId"),
    phaseId: formString(formData, "phaseId"),
    status: formString(formData, "status"),
    comment: formString(formData, "comment"),
  });
  if (!parsed.success) {
    return { error: firstValidationError(parsed.error) };
  }
  try {
    await setProjectPhaseStatus(context.db, context.actor, parsed.data);
  } catch (error) {
    return { error: actionError(error) };
  }
  revalidateApqp(parsed.data.projectId);
  return { success: "apqp.phase.statusUpdated" };
}

export async function updateProjectDeliverableAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const context = await requireRequestContext();
  const parsed = projectDeliverableUpdateSchema.safeParse({
    projectId: formString(formData, "projectId"),
    phaseId: formString(formData, "phaseId"),
    deliverableId: formString(formData, "deliverableId"),
    status: formString(formData, "status"),
    assigneeMembershipId: formString(formData, "assigneeMembershipId") ?? null,
    dueDate: formString(formData, "dueDate") ?? null,
    comment: formString(formData, "comment"),
  });
  if (!parsed.success) {
    return { error: firstValidationError(parsed.error) };
  }
  try {
    await updateProjectDeliverable(context.db, context.actor, parsed.data);
  } catch (error) {
    return { error: actionError(error) };
  }
  revalidateApqp(parsed.data.projectId);
  return { success: "apqp.deliverable.updated" };
}

export async function recordProjectGateReviewAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const context = await requireRequestContext();
  const parsed = projectGateReviewSchema.safeParse({
    projectId: formString(formData, "projectId"),
    phaseId: formString(formData, "phaseId"),
    decision: formString(formData, "decision"),
    comment: formString(formData, "comment"),
    confirmed: formData.get("confirmed") === "on",
  });
  if (!parsed.success) {
    return { error: firstValidationError(parsed.error) };
  }
  try {
    await recordProjectGateReview(context.db, context.actor, parsed.data);
  } catch (error) {
    return { error: actionError(error) };
  }
  revalidateApqp(parsed.data.projectId);
  return { success: "apqp.gate.reviewRecorded" };
}
