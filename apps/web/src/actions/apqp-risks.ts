"use server";

import {
  createProjectRiskSchema,
  createRiskRatingProfileSchema,
  firstValidationError,
  updateProjectRiskSchema,
} from "@qualichain/validation";
import { revalidatePath } from "next/cache";
import type { FormState } from "@/lib/form-state";
import {
  createProjectRisk,
  createRiskRatingProfile,
  updateProjectRisk,
} from "@/server/apqp-risk-services";
import { ServiceError } from "@/server/services";
import { requireRequestContext } from "@/server/session";

function formString(formData: FormData, key: string): string | undefined {
  const value = formData.get(key);
  return typeof value === "string" ? value : undefined;
}

function actionError(error: unknown): string {
  return error instanceof ServiceError ? error.code : "unknown";
}

function revalidateRisks(projectId: string): void {
  revalidatePath("/apqp");
  revalidatePath("/dashboard");
  revalidatePath(`/apqp/projects/${projectId}`);
  revalidatePath(`/apqp/projects/${projectId}/risks`);
}

export async function createProjectRiskAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const context = await requireRequestContext();
  const parsed = createProjectRiskSchema.safeParse({
    projectId: formString(formData, "projectId"),
    profileId: formString(formData, "profileId"),
    code: formString(formData, "code"),
    title: formString(formData, "title"),
    description: formString(formData, "description") ?? null,
    category: formString(formData, "category") ?? null,
    probability: formString(formData, "probability"),
    severity: formString(formData, "severity"),
    ownerUserId: formString(formData, "ownerUserId") ?? null,
    dueDate: formString(formData, "dueDate") ?? null,
    mitigationPlan: formString(formData, "mitigationPlan") ?? null,
  });
  if (!parsed.success) {
    return { error: firstValidationError(parsed.error) };
  }
  try {
    await createProjectRisk(context.db, context.actor, parsed.data);
  } catch (error) {
    return { error: actionError(error) };
  }
  revalidateRisks(parsed.data.projectId);
  return { success: "apqp.risks.created" };
}

export async function updateProjectRiskAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const context = await requireRequestContext();
  const parsed = updateProjectRiskSchema.safeParse({
    projectId: formString(formData, "projectId"),
    riskId: formString(formData, "riskId"),
    title: formString(formData, "title"),
    description: formString(formData, "description") ?? null,
    category: formString(formData, "category") ?? null,
    probability: formString(formData, "probability"),
    severity: formString(formData, "severity"),
    status: formString(formData, "status"),
    ownerUserId: formString(formData, "ownerUserId") ?? null,
    dueDate: formString(formData, "dueDate") ?? null,
    mitigationPlan: formString(formData, "mitigationPlan") ?? null,
    comment: formString(formData, "comment"),
  });
  if (!parsed.success) {
    return { error: firstValidationError(parsed.error) };
  }
  try {
    await updateProjectRisk(context.db, context.actor, parsed.data);
  } catch (error) {
    return { error: actionError(error) };
  }
  revalidateRisks(parsed.data.projectId);
  return { success: "apqp.risks.updated" };
}

function parseBandLines(raw: string | undefined): unknown[] {
  const lines = (raw ?? "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  return lines.map((line, index) => {
    const match = /^(\d+)\s*-\s*(\d+)\s*[:|]\s*(.+)$/.exec(line);
    if (!match) {
      throw new ServiceError("risk_bands_invalid", 400);
    }
    return {
      sequence: index + 1,
      minScore: Number(match[1]),
      maxScore: Number(match[2]),
      label: match[3]?.trim() ?? "",
    };
  });
}

export async function createRiskRatingProfileAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const context = await requireRequestContext();
  let bands: unknown[];
  try {
    bands = parseBandLines(formString(formData, "bands"));
  } catch (error) {
    return { error: actionError(error) };
  }
  const parsed = createRiskRatingProfileSchema.safeParse({
    code: formString(formData, "code"),
    name: formString(formData, "name"),
    version: formString(formData, "version") ?? "1",
    scaleMin: formString(formData, "scaleMin"),
    scaleMax: formString(formData, "scaleMax"),
    bands,
  });
  if (!parsed.success) {
    return { error: firstValidationError(parsed.error) };
  }
  try {
    await createRiskRatingProfile(context.db, context.actor, parsed.data);
  } catch (error) {
    return { error: actionError(error) };
  }
  const projectId = formString(formData, "projectId");
  if (projectId) {
    revalidateRisks(projectId);
  } else {
    revalidatePath("/apqp");
    revalidatePath("/dashboard");
  }
  return { success: "apqp.risks.profile.created" };
}
