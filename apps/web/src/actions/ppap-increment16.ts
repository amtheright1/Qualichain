"use server";

import { revalidatePath } from "next/cache";
import type { FormState } from "@/lib/form-state";
import {
  createFaiRecord,
  finalizeFaiRecord,
  grantPpapAccess,
  recordFaiObservation,
  recordPpapClientDecision,
  revokePpapAccess,
} from "@/server/ppap-increment16";
import { ServiceError } from "@/server/services";
import { requireRequestContext } from "@/server/session";

const field = (form: FormData, key: string) => String(form.get(key) ?? "").trim();
const uuid = (form: FormData, key: string) => {
  const value = field(form, key);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value))
    throw new ServiceError("invalid_ppap_input", 400);
  return value;
};

export async function ppapIncrement16Action(
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  const { db, actor } = await requireRequestContext();
  let submissionId: string;
  let projectId: string;
  try {
    projectId = uuid(form, "projectId");
    switch (field(form, "kind")) {
      case "fai_create":
        submissionId = uuid(form, "submissionId");
        await createFaiRecord(db, actor, submissionId);
        break;
      case "fai_observe":
        submissionId = uuid(form, "submissionId");
        await recordFaiObservation(db, actor, {
          submissionId,
          characteristicId: uuid(form, "characteristicId"),
          observedValue: field(form, "observedValue"),
          note: field(form, "note"),
        });
        break;
      case "fai_finalize":
        submissionId = uuid(form, "submissionId");
        await finalizeFaiRecord(db, actor, submissionId);
        break;
      case "share_grant": {
        submissionId = uuid(form, "submissionId");
        const expiresAt = new Date(field(form, "expiresAt"));
        await grantPpapAccess(db, actor, {
          submissionId,
          recipientEmail: field(form, "recipientEmail"),
          expiresAt,
          reason: field(form, "reason"),
        });
        break;
      }
      case "share_revoke":
        submissionId = uuid(form, "submissionId");
        await revokePpapAccess(db, actor, {
          grantId: uuid(form, "grantId"),
          reason: field(form, "reason"),
        });
        break;
      case "decision":
        submissionId = uuid(form, "submissionId");
        await recordPpapClientDecision(db, actor, {
          grantId: uuid(form, "grantId"),
          decision: field(form, "decision") as "acknowledged" | "changes_requested" | "rejected",
          comment: field(form, "comment"),
        });
        break;
      default:
        throw new ServiceError("invalid_ppap_input", 400);
    }
  } catch (error) {
    return { error: error instanceof ServiceError ? error.code : "errors.unknown" };
  }
  revalidatePath("/ppap");
  revalidatePath(`/ppap/projects/${projectId}/submissions/${submissionId}/fai`);
  revalidatePath(`/ppap/projects/${projectId}/submissions/${submissionId}/share`);
  if (field(form, "kind") === "decision") revalidatePath(`/ppap/shared/${uuid(form, "grantId")}`);
  return { success: "ppap16.saved" };
}
