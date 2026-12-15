"use server";

import {
  createFmeaRatingProfileSchema,
  createFmeaSchema,
  firstValidationError,
} from "@qualichain/validation";
import { revalidatePath } from "next/cache";
import type { FormState } from "@/lib/form-state";
import {
  addFmeaAction,
  addFmeaActionEvidence,
  addFmeaCause,
  addFmeaFailureChain,
  addFmeaFailureMode,
  addFmeaFunction,
  addFmeaLibraryItem,
  addFmeaStructureNode,
  createFmea,
  createFmeaLibrary,
  createFmeaRatingProfile,
  rateFmeaCause,
  setFmeaActionStatus,
} from "@/server/fmea-services";
import { ServiceError } from "@/server/services";
import { requireRequestContext } from "@/server/session";

const text = (data: FormData, key: string) => String(data.get(key) ?? "").trim();
const optional = (data: FormData, key: string) => text(data, key) || undefined;
const number = (data: FormData, key: string) => Number(text(data, key));
function choice<const T extends string>(value: string, values: readonly T[]): T {
  if (!values.includes(value as T)) throw new ServiceError("invalid_fmea_input", 400);
  return value as T;
}

export async function fmeaAction(_previous: FormState, data: FormData): Promise<FormState> {
  const context = await requireRequestContext();
  const { db, actor } = context;
  const kind = text(data, "kind");
  const fmeaId = text(data, "fmeaId");
  const projectId = text(data, "projectId");
  try {
    switch (kind) {
      case "profile": {
        const parsed = createFmeaRatingProfileSchema.safeParse({
          code: text(data, "code"),
          name: text(data, "name"),
          version: text(data, "version"),
          scaleMin: text(data, "scaleMin"),
          scaleMax: text(data, "scaleMax"),
          showRpn: text(data, "showRpn") !== "no",
          scales: JSON.parse(text(data, "scales") || "[]"),
          apRules: JSON.parse(text(data, "apRules") || "[]"),
        });
        if (!parsed.success) return { error: firstValidationError(parsed.error) };
        await createFmeaRatingProfile(db, actor, parsed.data);
        break;
      }
      case "document": {
        const parsed = createFmeaSchema.safeParse({
          processFamily: optional(data, "processFamily"),
          projectId,
          productRevisionId: optional(data, "productRevisionId") ?? null,
          routingVersionId: optional(data, "routingVersionId") ?? null,
          type: text(data, "type"),
          code: text(data, "code"),
          name: text(data, "name"),
          description: optional(data, "description") ?? null,
          ratingProfileId: optional(data, "ratingProfileId") ?? null,
        });
        if (!parsed.success) return { error: firstValidationError(parsed.error) };
        await createFmea(db, actor, parsed.data);
        break;
      }
      case "node":
        await addFmeaStructureNode(db, actor, {
          fmeaId,
          name: text(data, "name"),
          parentId: optional(data, "parentId"),
          processStepId: optional(data, "processStepId"),
        });
        break;
      case "function":
        await addFmeaFunction(db, actor, {
          fmeaId,
          structureNodeId: text(data, "structureNodeId"),
          functionText: text(data, "functionText"),
          requirement: optional(data, "requirement"),
        });
        break;
      case "chain":
        await addFmeaFailureChain(db, actor, {
          fmeaId,
          functionId: text(data, "functionId"),
          effect: text(data, "effect"),
          severity: number(data, "severity"),
        });
        break;
      case "mode":
        await addFmeaFailureMode(db, actor, {
          fmeaId,
          chainId: text(data, "chainId"),
          text: optional(data, "text"),
          libraryItemId: optional(data, "libraryItemId"),
        });
        break;
      case "cause":
        await addFmeaCause(db, actor, {
          fmeaId,
          modeId: text(data, "modeId"),
          text: optional(data, "text"),
          libraryItemId: optional(data, "libraryItemId"),
          characteristicId: optional(data, "characteristicId"),
          stepId: optional(data, "stepId"),
          occurrence: number(data, "occurrence"),
          detection: number(data, "detection"),
        });
        break;
      case "action":
        await addFmeaAction(db, actor, {
          fmeaId,
          causeId: text(data, "causeId"),
          description: text(data, "description"),
          ownerUserId: text(data, "ownerUserId"),
          dueDate: text(data, "dueDate"),
          actionType: choice(text(data, "actionType"), ["prevention", "detection", "both"]),
        });
        break;
      case "status":
        await setFmeaActionStatus(db, actor, {
          fmeaId,
          actionId: text(data, "actionId"),
          status: choice(text(data, "status"), ["open", "in_progress", "completed", "cancelled"]),
        });
        break;
      case "evidence":
        await addFmeaActionEvidence(db, actor, {
          fmeaId,
          actionId: text(data, "actionId"),
          attachmentId: text(data, "attachmentId"),
          description: optional(data, "description"),
        });
        break;
      case "rate":
        await rateFmeaCause(db, actor, {
          fmeaId,
          causeId: text(data, "causeId"),
          occurrence: number(data, "occurrence"),
          detection: number(data, "detection"),
          actionId: optional(data, "actionId"),
          comment: text(data, "comment"),
        });
        break;
      case "library":
        await createFmeaLibrary(db, actor, {
          code: text(data, "code"),
          name: text(data, "name"),
          processFamily: optional(data, "processFamily"),
        });
        break;
      case "item":
        await addFmeaLibraryItem(db, actor, {
          libraryId: text(data, "libraryId"),
          itemType: choice(text(data, "itemType"), ["cause", "failure_mode"]),
          text: text(data, "text"),
        });
        break;
      default:
        return { error: "invalid_fmea_action" };
    }
  } catch (error) {
    return { error: error instanceof ServiceError ? error.code : "invalid_fmea_input" };
  }
  revalidatePath("/fmea");
  if (projectId) revalidatePath(`/fmea/projects/${projectId}`);
  if (fmeaId) revalidatePath(`/fmea/projects/${projectId}/${fmeaId}`);
  return { success: "fmea.saved" };
}
