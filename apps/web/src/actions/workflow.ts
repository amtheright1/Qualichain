"use server";

import {
  approveProductRevisionSchema,
  firstValidationError,
  productRevisionWorkflowActionSchema,
  updateProductRevisionDraftSchema,
} from "@qualichain/validation";
import { revalidatePath } from "next/cache";
import type { FormState } from "@/lib/form-state";
import {
  approveProductRevision,
  requestProductRevisionChanges,
  submitProductRevisionForReview,
  updateProductRevisionDraft,
  withdrawProductRevision,
} from "@/server/product-revision-workflow";
import { ServiceError } from "@/server/services";
import { requireRequestContext } from "@/server/session";

function formString(formData: FormData, key: string): string | undefined {
  const value = formData.get(key);
  return typeof value === "string" ? value : undefined;
}

function actionError(error: unknown): string {
  return error instanceof ServiceError ? error.code : "unknown";
}

function refreshWorkflow(productRevisionId: string): void {
  revalidatePath(`/reference/revisions/${productRevisionId}`);
  revalidatePath("/reference");
  revalidatePath("/reference/processes");
  revalidatePath("/audit");
}

export async function updateProductRevisionDraftAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const context = await requireRequestContext();
  const parsed = updateProductRevisionDraftSchema.safeParse({
    productRevisionId: formString(formData, "productRevisionId"),
    label: formString(formData, "label"),
    comment: formString(formData, "comment"),
  });
  if (!parsed.success) {
    return { error: firstValidationError(parsed.error) };
  }

  try {
    await updateProductRevisionDraft(context.db, context.actor, parsed.data);
  } catch (error) {
    return { error: actionError(error) };
  }

  refreshWorkflow(parsed.data.productRevisionId);
  return { success: "workflow.draftUpdated" };
}

export async function submitProductRevisionAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const context = await requireRequestContext();
  const parsed = productRevisionWorkflowActionSchema.safeParse({
    productRevisionId: formString(formData, "productRevisionId"),
    comment: formString(formData, "comment"),
  });
  if (!parsed.success) {
    return { error: firstValidationError(parsed.error) };
  }

  try {
    await submitProductRevisionForReview(context.db, context.actor, parsed.data);
  } catch (error) {
    return { error: actionError(error) };
  }

  refreshWorkflow(parsed.data.productRevisionId);
  return { success: "workflow.submitted" };
}

export async function requestProductRevisionChangesAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const context = await requireRequestContext();
  const parsed = productRevisionWorkflowActionSchema.safeParse({
    productRevisionId: formString(formData, "productRevisionId"),
    comment: formString(formData, "comment"),
  });
  if (!parsed.success) {
    return { error: firstValidationError(parsed.error) };
  }

  try {
    await requestProductRevisionChanges(context.db, context.actor, parsed.data);
  } catch (error) {
    return { error: actionError(error) };
  }

  refreshWorkflow(parsed.data.productRevisionId);
  return { success: "workflow.changesRequested" };
}

export async function approveProductRevisionAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const context = await requireRequestContext();
  const parsed = approveProductRevisionSchema.safeParse({
    productRevisionId: formString(formData, "productRevisionId"),
    comment: formString(formData, "comment"),
    confirmed: formData.get("confirmed") === "on",
  });
  if (!parsed.success) {
    return { error: firstValidationError(parsed.error) };
  }

  try {
    await approveProductRevision(context.db, context.actor, parsed.data);
  } catch (error) {
    return { error: actionError(error) };
  }

  refreshWorkflow(parsed.data.productRevisionId);
  return { success: "workflow.approved" };
}

export async function withdrawProductRevisionAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const context = await requireRequestContext();
  const parsed = productRevisionWorkflowActionSchema.safeParse({
    productRevisionId: formString(formData, "productRevisionId"),
    comment: formString(formData, "comment"),
  });
  if (!parsed.success) {
    return { error: firstValidationError(parsed.error) };
  }

  try {
    await withdrawProductRevision(context.db, context.actor, parsed.data);
  } catch (error) {
    return { error: actionError(error) };
  }

  refreshWorkflow(parsed.data.productRevisionId);
  return { success: "workflow.withdrawn" };
}
