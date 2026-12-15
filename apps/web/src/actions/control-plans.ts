"use server";

import { revalidatePath } from "next/cache";
import type { FormState } from "@/lib/form-state";
import {
  advanceControlPlanPhase,
  createControlPlanFromPfmea,
  createPlanPhaseProfile,
  PLAN_PHASE_CODES,
  proposeControlPlanUpdate,
  recordPlanExitCriterion,
  reviewPlan,
  updateControlPlanLine,
  verifyControlPlanLine,
} from "@/server/control-plan-services";
import { ServiceError } from "@/server/services";
import { requireRequestContext } from "@/server/session";

const field = (form: FormData, key: string) => String(form.get(key) ?? "").trim();
const uuid = (form: FormData, key: string) => {
  const value = field(form, key);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value))
    throw new ServiceError("invalid_control_plan_input", 400);
  return value;
};

export async function controlPlanAction(_previous: FormState, form: FormData): Promise<FormState> {
  const { db, actor } = await requireRequestContext();
  const projectId = field(form, "projectId");
  const revisionId = field(form, "revisionId");
  try {
    switch (field(form, "kind")) {
      case "phase_profile": {
        const version = Number(field(form, "version"));
        const phases = [0, 1, 2, 3].map((index) => {
          const code = field(form, `phase${index}`);
          if (!PLAN_PHASE_CODES.some((item) => item === code))
            throw new ServiceError("control_plan_invalid_phase_profile", 400);
          return {
            code: code as (typeof PLAN_PHASE_CODES)[number],
            exitCriteria: field(form, `criteria${index}`)
              .split(/\r?\n/)
              .map((line) => line.trim())
              .filter(Boolean),
          };
        });
        await createPlanPhaseProfile(db, actor, {
          requirementId: field(form, "requirementId") || undefined,
          name: field(form, "name"),
          version,
          phases,
        });
        break;
      }
      case "generate":
        await createControlPlanFromPfmea(db, actor, {
          fmeaId: uuid(form, "fmeaId"),
          profileId: uuid(form, "profileId"),
          code: field(form, "code"),
          name: field(form, "name"),
        });
        break;
      case "line":
        await updateControlPlanLine(db, actor, {
          revisionId: uuid(form, "revisionId"),
          lineId: uuid(form, "lineId"),
          measurementMethod: field(form, "measurementMethod"),
          measurementMeans: field(form, "measurementMeans"),
          sample: field(form, "sample"),
          frequency: field(form, "frequency"),
          reactionPlan: field(form, "reactionPlan"),
        });
        break;
      case "verify_line":
        await verifyControlPlanLine(db, actor, {
          revisionId: uuid(form, "revisionId"),
          lineId: uuid(form, "lineId"),
          instrumentId: field(form, "instrumentId") ? uuid(form, "instrumentId") : undefined,
          workstationId: uuid(form, "workstationId"),
        });
        break;
      case "review":
        await reviewPlan(db, actor, {
          revisionId: uuid(form, "revisionId"),
          decision: field(form, "decision"),
          comment: field(form, "comment"),
          sequence: Number(field(form, "sequence")),
          digest: field(form, "digest"),
        });
        break;
      case "criterion": {
        const met = field(form, "met");
        if (met !== "true" && met !== "false")
          throw new ServiceError("invalid_control_plan_input", 400);
        await recordPlanExitCriterion(db, actor, {
          revisionId: uuid(form, "revisionId"),
          criterionId: uuid(form, "criterionId"),
          met: met === "true",
          comment: field(form, "comment"),
        });
        break;
      }
      case "advance":
        await advanceControlPlanPhase(db, actor, {
          revisionId: uuid(form, "revisionId"),
          comment: field(form, "comment"),
        });
        break;
      case "rebase":
        await proposeControlPlanUpdate(db, actor, {
          revisionId: uuid(form, "revisionId"),
          newFmeaId: uuid(form, "newFmeaId"),
          comment: field(form, "comment"),
        });
        break;
      default:
        throw new ServiceError("invalid_control_plan_input", 400);
    }
  } catch (error) {
    return { error: error instanceof ServiceError ? error.code : "invalid_control_plan_input" };
  }
  revalidatePath("/control-plans");
  if (projectId) revalidatePath(`/control-plans/projects/${projectId}`);
  if (revisionId && projectId)
    revalidatePath(`/control-plans/projects/${projectId}/revisions/${revisionId}`);
  revalidatePath("/control-plans/phases");
  return { success: "controlPlan.saved" };
}
