"use server";

import { isAttributeChartKind } from "@qualichain/quality";
import { revalidatePath } from "next/cache";
import type { FormState } from "@/lib/form-state";
import { ServiceError } from "@/server/services";
import { requireRequestContext } from "@/server/session";
import { createAnnotation } from "@/server/spc-annotation-services";
import {
  addReactionStep,
  createSpcRuleSet,
  deliverAlerts,
  evaluateChart,
  ingestAttributeSubgroup,
  ingestMeasurement,
  recordCapabilityStudy,
} from "@/server/spc-services";

const field = (form: FormData, key: string) => String(form.get(key) ?? "").trim();
const checkbox = (form: FormData, key: string) => form.get(key) === "on";
const uuid = (form: FormData, key: string) => {
  const value = field(form, key);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value))
    throw new ServiceError("invalid_spc_input", 400);
  return value;
};
const optionalUuid = (form: FormData, key: string) => {
  const value = field(form, key);
  if (!value) return undefined;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value))
    throw new ServiceError("invalid_spc_input", 400);
  return value;
};
const optionalNumber = (form: FormData, key: string) => {
  const value = field(form, key);
  return value === "" ? undefined : Number(value);
};
const optionalJson = (form: FormData, key: string) => {
  const value = field(form, key);
  if (!value) return undefined;
  try {
    return JSON.parse(value) as unknown;
  } catch {
    throw new ServiceError("invalid_spc_input", 400);
  }
};
const source = (form: FormData) => {
  const value = field(form, "source");
  if (value !== "manual" && value !== "offline_sync" && value !== "mobile" && value !== "api")
    throw new ServiceError("spc_invalid_source", 400);
  return value;
};
const reactionKind = (form: FormData) => {
  const value = field(form, "reactionKind");
  if (
    value !== "containment" &&
    value !== "investigation" &&
    value !== "corrective" &&
    value !== "verification" &&
    value !== "closure"
  )
    throw new ServiceError("spc_invalid_reaction", 400);
  return value;
};

export async function spcAction(_previous: FormState, form: FormData): Promise<FormState> {
  const { db, actor } = await requireRequestContext();
  const characteristicId = field(form, "characteristicId");
  let success = "spc.saved";
  try {
    switch (field(form, "kind")) {
      case "rule_set": {
        const chartKind = field(form, "chartKind");
        if (
          chartKind !== "xbar_r" &&
          chartKind !== "xbar_s" &&
          chartKind !== "individuals" &&
          !isAttributeChartKind(chartKind)
        )
          throw new ServiceError("spc_invalid_rule_set", 400);
        const constants = optionalJson(form, "constants");
        const rules = optionalJson(form, "rules");
        if (!constants || typeof constants !== "object" || Array.isArray(constants))
          throw new ServiceError("spc_invalid_rule_set", 400);
        if (!Array.isArray(rules)) throw new ServiceError("spc_invalid_rule_set", 400);
        await createSpcRuleSet(db, actor, {
          requirementId: field(form, "requirementId") || undefined,
          code: field(form, "code"),
          version: Number(field(form, "version")),
          chartKind,
          provenance: field(form, "provenance") || undefined,
          validated: checkbox(form, "validated"),
          constants: constants as Record<string, number>,
          rules: rules as never,
        });
        success = "spc.ruleSetSaved";
        break;
      }
      case "measurement": {
        const result = await ingestMeasurement(db, actor, {
          projectId: optionalUuid(form, "projectId"),
          controlPlanRevisionId: optionalUuid(form, "revisionId"),
          controlPlanLineId: optionalUuid(form, "lineId"),
          characteristicId: uuid(form, "characteristicId"),
          instrumentId: uuid(form, "instrumentId"),
          value: optionalNumber(form, "value") ?? Number.NaN,
          unit: field(form, "unit"),
          precision: Number(field(form, "precision")),
          lot: field(form, "lot"),
          measuredAt: field(form, "measuredAt"),
          source: source(form),
          deviceId: field(form, "deviceId") || undefined,
          clientMutationId: field(form, "clientMutationId"),
          metadata: { entry: "web" },
        });
        success = result.duplicate ? "spc.duplicateMeasurement" : "spc.measurementSaved";
        break;
      }
      case "assign":
        await deliverAlerts(db, actor, [uuid(form, "alertId")], uuid(form, "ownerId"));
        success = "spc.reactionSaved";
        break;
      case "evaluate": {
        await evaluateChart(db, actor, {
          ownerId: optionalUuid(form, "ownerId"),
          characteristicId: uuid(form, "characteristicId"),
          instrumentId: uuid(form, "instrumentId"),
          ruleSetId: uuid(form, "ruleSetId"),
          subgroupSize: optionalNumber(form, "subgroupSize"),
        });
        success = "spc.evaluationSaved";
        break;
      }
      case "attribute_subgroup": {
        const countKind = field(form, "countKind");
        if (countKind !== "nonconforming" && countKind !== "nonconformities")
          throw new ServiceError("spc_invalid_attribute_subgroup", 400);
        const result = await ingestAttributeSubgroup(db, actor, {
          characteristicId: uuid(form, "characteristicId"),
          instrumentId: uuid(form, "instrumentId"),
          countKind,
          count: optionalNumber(form, "count") ?? Number.NaN,
          sampleSize: optionalNumber(form, "sampleSize") ?? Number.NaN,
          lot: field(form, "lot"),
          measuredAt: field(form, "measuredAt"),
          clientMutationId: field(form, "clientMutationId"),
        });
        success = result.duplicate ? "spc.duplicateMeasurement" : "spc.attributeSaved";
        break;
      }
      case "capability": {
        await recordCapabilityStudy(db, actor, {
          projectId: optionalUuid(form, "projectId"),
          characteristicId: uuid(form, "characteristicId"),
          instrumentId: uuid(form, "instrumentId"),
          ruleSetId: optionalUuid(form, "ruleSetId"),
          lowerSpec: optionalNumber(form, "lowerSpec"),
          upperSpec: optionalNumber(form, "upperSpec"),
          d2: Number(field(form, "d2")),
        });
        success = "spc.capabilitySaved";
        break;
      }
      case "reaction": {
        await addReactionStep(db, actor, {
          alertId: uuid(form, "alertId"),
          kind: reactionKind(form),
          notes: field(form, "notes"),
        });
        success = "spc.reactionSaved";
        break;
      }
      case "annotation": {
        await createAnnotation(db, actor, {
          characteristicId: uuid(form, "characteristicId"),
          instrumentId: optionalUuid(form, "instrumentId"),
          measurementId: optionalUuid(form, "measurementId"),
          kind: field(form, "annotationKind"),
          label: field(form, "label"),
          notes: field(form, "notes") || undefined,
          annotatedAt: field(form, "annotatedAt"),
        });
        success = "spc.annotationSaved";
        break;
      }
      default:
        throw new ServiceError("invalid_spc_input", 400);
    }
  } catch (error) {
    return { error: error instanceof ServiceError ? error.code : "invalid_spc_input" };
  }
  revalidatePath("/spc");
  revalidatePath("/spc/alerts");
  revalidatePath("/control-plans/projects/[id]/revisions/[revisionId]", "page");
  if (characteristicId) {
    revalidatePath(`/spc/characteristics/${characteristicId}`);
    revalidatePath(`/spc/characteristics/${characteristicId}/annotations`);
  }
  return { success };
}
