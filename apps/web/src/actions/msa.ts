"use server";

import { revalidatePath } from "next/cache";
import type { FormState } from "@/lib/form-state";
import { studyGrid } from "@/lib/msa-grid";
import {
  addCalibration,
  createInstrument,
  createMsaRuleSet,
  grantInstrumentDerogation,
  recordMsaStudy,
  withdrawInstrument,
} from "@/server/msa-services";
import { ServiceError } from "@/server/services";
import { requireRequestContext } from "@/server/session";

const field = (form: FormData, key: string) => String(form.get(key) ?? "").trim();
const checkbox = (form: FormData, key: string) => form.get(key) === "on";
const uuid = (form: FormData, key: string, required = true) => {
  const value = field(form, key);
  if (!value && !required) return undefined;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value))
    throw new ServiceError("invalid_msa_input", 400);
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
    throw new ServiceError("invalid_msa_study", 400);
  }
};

export async function msaAction(_previous: FormState, form: FormData): Promise<FormState> {
  const { db, actor } = await requireRequestContext();
  const instrumentId = field(form, "instrumentId");
  try {
    switch (field(form, "kind")) {
      case "instrument":
        await createInstrument(db, actor, {
          siteId: uuid(form, "siteId") as string,
          code: field(form, "code"),
          name: field(form, "name"),
          resolution: Number(field(form, "resolution")),
          unit: field(form, "unit"),
        });
        break;
      case "calibration":
        await addCalibration(db, actor, {
          instrumentId: uuid(form, "instrumentId") as string,
          performedAt: field(form, "performedAt"),
          dueAt: field(form, "dueAt"),
          passed: field(form, "passed") === "true",
          certificate: field(form, "certificate"),
        });
        break;
      case "withdraw":
        await withdrawInstrument(
          db,
          actor,
          uuid(form, "instrumentId") as string,
          field(form, "reason"),
        );
        break;
      case "rule_set": {
        const validated = checkbox(form, "validated");
        await createMsaRuleSet(db, actor, {
          code: field(form, "code"),
          version: Number(field(form, "version")),
          provenance: field(form, "provenance"),
          validated,
          ndcFactor: Number(field(form, "ndcFactor")),
          maxPercentRr: optionalNumber(form, "maxPercentRr"),
          minKappa: optionalNumber(form, "minKappa"),
          allowDerogation: validated && checkbox(form, "allowDerogation"),
        });
        break;
      }
      case "study": {
        const kind = field(form, "kindValue");
        if (
          kind !== "anova" &&
          kind !== "average_range" &&
          kind !== "attribute" &&
          kind !== "bias" &&
          kind !== "linearity" &&
          kind !== "stability"
        )
          throw new ServiceError("invalid_msa_input", 400);
        const repeatability = kind === "anova" || kind === "average_range";
        const cells = (key: string) => form.getAll(key).map(String);
        const observations =
          repeatability && form.has("grid")
            ? studyGrid(
                cells("part"),
                cells("person"),
                Number(field(form, "trials")),
                cells("measurement"),
              )
            : optionalJson(form, "observations");
        if (repeatability || kind === "attribute") {
          if (!Array.isArray(observations)) throw new ServiceError("invalid_msa_study", 400);
        } else if (!observations || typeof observations !== "object" || Array.isArray(observations))
          throw new ServiceError("invalid_msa_study", 400);
        const constants = optionalJson(form, "rangeConstants");
        if (constants !== undefined && (typeof constants !== "object" || constants === null))
          throw new ServiceError("invalid_msa_study", 400);
        await recordMsaStudy(db, actor, {
          projectId: uuid(form, "projectId", false),
          instrumentId: uuid(form, "instrumentId") as string,
          characteristicId: uuid(form, "characteristicId", false),
          ruleSetId: uuid(form, "ruleSetId") as string,
          kind,
          observations: observations as never,
          rangeConstants: constants as never,
        });
        break;
      }
      case "derogation":
        await grantInstrumentDerogation(db, actor, {
          instrumentId: uuid(form, "instrumentId") as string,
          ruleSetId: uuid(form, "ruleSetId", false),
          reason: field(form, "reason"),
          expiresAt: new Date(field(form, "expiresAt")),
        });
        break;
      default:
        throw new ServiceError("invalid_msa_input", 400);
    }
  } catch (error) {
    return { error: error instanceof ServiceError ? error.code : "invalid_msa_input" };
  }
  revalidatePath("/msa");
  revalidatePath("/msa/rules");
  if (instrumentId) revalidatePath(`/msa/instruments/${instrumentId}`);
  return { success: "msa.saved" };
}
