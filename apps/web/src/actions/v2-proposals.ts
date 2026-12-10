"use server";

import { revalidatePath } from "next/cache";
import type { FormState } from "@/lib/form-state";
import { ServiceError } from "@/server/services";
import { requireRequestContext } from "@/server/session";
import {
  configurePpapTrigger,
  proposeFmeaSuggestion,
  reportPpapChange,
  reviewFmeaSuggestion,
  reviewPpapChange,
} from "@/server/v2-proposal-services";

const value = (form: FormData, key: string) => String(form.get(key) ?? "").trim();
const id = (form: FormData, key: string) => {
  const input = value(form, key);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(input))
    throw new ServiceError("v2_input_invalid", 400);
  return input;
};

export async function v2ProposalAction(_previous: FormState, form: FormData): Promise<FormState> {
  const { db, actor } = await requireRequestContext();
  try {
    switch (value(form, "operation")) {
      case "ai_create":
        await proposeFmeaSuggestion(db, actor, id(form, "fmeaId"));
        break;
      case "ai_review":
        await reviewFmeaSuggestion(db, actor, {
          id: id(form, "proposalId"),
          decision: value(form, "decision") as "accepted" | "rejected",
          reason: value(form, "reason"),
        });
        break;
      case "rule":
        await configurePpapTrigger(db, actor, {
          kind: value(form, "kind") as "process" | "site" | "supplier",
          enabled: value(form, "enabled") === "true",
          provenance: value(form, "provenance"),
        });
        break;
      case "ppap_report":
        await reportPpapChange(db, actor, {
          submissionId: id(form, "submissionId"),
          kind: value(form, "kind") as "process" | "site" | "supplier",
          description: value(form, "description"),
        });
        break;
      case "ppap_review":
        await reviewPpapChange(db, actor, {
          id: id(form, "proposalId"),
          decision: value(form, "decision") as "accepted" | "rejected",
          reason: value(form, "reason"),
        });
        break;
      default:
        throw new ServiceError("v2_input_invalid", 400);
    }
  } catch (error) {
    return { error: error instanceof ServiceError ? error.code : "unknown" };
  }
  revalidatePath("/v2/proposals");
  return { success: "v2.saved" };
}
