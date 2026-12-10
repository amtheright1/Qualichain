"use server";

import {
  firstValidationError,
  importBomSchema,
  uploadAttachmentSchema,
} from "@qualichain/validation";
import { revalidatePath } from "next/cache";
import type { FormState } from "@/lib/form-state";
import { importBomFromAttachment, uploadProjectAttachment } from "@/server/attachment-services";
import { MAX_ATTACHMENT_BYTES } from "@/server/attachment-storage";
import { ServiceError } from "@/server/services";
import { requireRequestContext } from "@/server/session";

function formString(formData: FormData, key: string): string | undefined {
  const value = formData.get(key);
  return typeof value === "string" ? value : undefined;
}

function actionError(error: unknown): string {
  return error instanceof ServiceError ? error.code : "unknown";
}

function revalidateFiles(projectId: string, attachmentId?: string): void {
  revalidatePath("/apqp");
  revalidatePath(`/apqp/projects/${projectId}`);
  revalidatePath(`/apqp/projects/${projectId}/files`);
  if (attachmentId) {
    revalidatePath(`/apqp/projects/${projectId}/files/${attachmentId}`);
  }
}

export async function uploadProjectAttachmentAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const context = await requireRequestContext();
  const parsed = uploadAttachmentSchema.safeParse({
    projectId: formString(formData, "projectId"),
    productRevisionId: formString(formData, "productRevisionId"),
    kind: formString(formData, "kind"),
  });
  if (!parsed.success) {
    return { error: firstValidationError(parsed.error) };
  }
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return { error: "attachment_size_invalid" };
  }
  if (file.size > MAX_ATTACHMENT_BYTES) {
    return { error: "attachment_size_invalid" };
  }
  const bytes = Buffer.from(await file.arrayBuffer());
  try {
    await uploadProjectAttachment(context.db, context.actor, parsed.data, {
      name: file.name,
      mimeType: file.type,
      sizeBytes: file.size,
      bytes,
    });
  } catch (error) {
    return { error: actionError(error) };
  }
  revalidateFiles(parsed.data.projectId);
  return { success: "apqp.files.uploaded" };
}

export async function importBomAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const context = await requireRequestContext();
  const parsed = importBomSchema.safeParse({
    projectId: formString(formData, "projectId"),
    attachmentId: formString(formData, "attachmentId"),
  });
  if (!parsed.success) {
    return { error: firstValidationError(parsed.error) };
  }
  try {
    await importBomFromAttachment(context.db, context.actor, parsed.data);
  } catch (error) {
    return { error: actionError(error) };
  }
  revalidateFiles(parsed.data.projectId, parsed.data.attachmentId);
  return { success: "apqp.files.bomImported" };
}
