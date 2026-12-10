"use server";

import { revalidatePath } from "next/cache";
import type { FormState } from "@/lib/form-state";
import { createFmeaExport } from "@/server/fmea-export";
import { createFmeaProposal, reviewFmeaProposal, transitionFmea } from "@/server/fmea-workflow";
import { ServiceError } from "@/server/services";
import { requireRequestContext } from "@/server/session";

const value = (form: FormData, key: string) => String(form.get(key) ?? "").trim();

export async function fmeaReviewAction(_previous: FormState, form: FormData): Promise<FormState> {
  const { db, actor } = await requireRequestContext();
  const projectId = value(form, "projectId");
  const fmeaId = value(form, "fmeaId");
  try {
    switch (value(form, "kind")) {
      case "transition": {
        const action = value(form, "action");
        if (!["submitted", "approved", "changes_requested"].includes(action))
          throw new ServiceError("invalid_fmea_action", 400);
        await transitionFmea(db, actor, {
          fmeaId,
          action: action as "submitted" | "approved" | "changes_requested",
          comment: value(form, "comment"),
          confirmed: value(form, "confirmed") === "yes",
        });
        break;
      }
      case "proposal": {
        const kind = value(form, "sourceKind");
        if (kind !== "nonconformity" && kind !== "claim")
          throw new ServiceError("invalid_fmea_input", 400);
        await createFmeaProposal(db, actor, {
          fmeaId,
          chainId: value(form, "chainId"),
          kind,
          externalReference: value(form, "externalReference"),
          description: value(form, "description"),
          proposedEffect: value(form, "proposedEffect"),
          rationale: value(form, "rationale"),
        });
        break;
      }
      case "review": {
        const decision = value(form, "decision");
        if (decision !== "accepted" && decision !== "rejected")
          throw new ServiceError("invalid_fmea_input", 400);
        await reviewFmeaProposal(db, actor, {
          proposalId: value(form, "proposalId"),
          decision,
          comment: value(form, "comment"),
        });
        break;
      }
      case "export":
        await createFmeaExport(db, actor, {
          fmeaId,
          templateId: value(form, "templateId"),
        });
        break;
      default:
        throw new ServiceError("invalid_fmea_action", 400);
    }
  } catch (error) {
    return { error: error instanceof ServiceError ? error.code : "invalid_fmea_input" };
  }
  revalidatePath(`/fmea/projects/${projectId}`);
  revalidatePath(`/fmea/projects/${projectId}/${fmeaId}`);
  return { success: "fmea.saved" };
}
