import { describe, expect, it } from "vitest";
import { translateDynamic } from "./dictionaries";
import { en } from "./en";
import { fr } from "./fr";

describe("Core Tools · FR / EN", () => {
  it("preserves nonempty messages and every interpolation variable", () => {
    const variables = (message: string) => message.match(/\{\w+\}/g)?.sort() ?? [];
    expect(Object.keys(en).sort()).toEqual(Object.keys(fr).sort());
    for (const key of Object.keys(fr) as (keyof typeof fr)[]) {
      expect(fr[key].trim(), key).toBeTruthy();
      expect(en[key].trim(), key).toBeTruthy();
      expect(variables(en[key]), key).toEqual(variables(fr[key]));
    }
  });
  it("translates dynamic decision errors and action statuses", () => {
    for (const locale of ["fr", "en"] as const) {
      for (const key of [
        "fmea.open",
        "fmea.in_progress",
        "fmea.completed",
        "fmea.cancelled",
        "errors.msa_review_not_eligible",
        "errors.fmea_ap_rule_overlap",
        "errors.ppap_export_requires_signature",
        "errors.customer_rule_invalid",
        "errors.spc_import_columns",
        "controlPlan.issue.revision_not_applicable",
      ]) {
        expect(translateDynamic(locale, key)).not.toEqual(key);
      }
    }
  });
});
