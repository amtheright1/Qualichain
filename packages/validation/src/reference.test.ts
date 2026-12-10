import { describe, expect, it } from "vitest";
import {
  createCharacteristicSchema,
  createProductRevisionSchema,
  createProductSchema,
  linkCharacteristicSchema,
} from "./reference";

const REVISION_ID = "11111111-1111-4111-8111-111111111111";
const CLASS_ID = "22222222-2222-4222-8222-222222222222";

describe("reference validation", () => {
  it("normalises product codes and trims names", () => {
    const parsed = createProductSchema.parse({
      code: " demo-001 ",
      name: "  Support usiné  ",
    });

    expect(parsed.code).toBe("DEMO-001");
    expect(parsed.name).toBe("Support usiné");
  });

  it("rejects codes that would not be stable identifiers", () => {
    expect(createProductSchema.safeParse({ code: "A", name: "Trop court" }).success).toBe(false);
    expect(
      createProductSchema.safeParse({ code: "CODE AVEC ESPACE", name: "Espace" }).success,
    ).toBe(false);
    expect(createProductSchema.safeParse({ code: "CODE_OK", name: "x" }).success).toBe(false);
  });

  it("normalises product revision labels", () => {
    const parsed = createProductRevisionSchema.parse({
      productId: "33333333-3333-4333-8333-333333333333",
      revision: " b ",
    });

    expect(parsed.revision).toBe("B");
  });

  it("treats blank numeric fields as an attribute characteristic", () => {
    const parsed = createCharacteristicSchema.parse({
      productRevisionId: REVISION_ID,
      classId: CLASS_ID,
      code: "CH-001",
      name: "Présence du marquage",
      unit: "",
      nominalValue: "",
      lowerLimit: "",
      upperLimit: "",
    });

    expect(parsed.unit).toBe("");
    expect(parsed.nominalValue).toBeUndefined();
    expect(parsed.lowerLimit).toBeUndefined();
    expect(parsed.upperLimit).toBeUndefined();
  });

  it("refuses an inverted tolerance and invalid identifiers", () => {
    const inverted = createCharacteristicSchema.safeParse({
      productRevisionId: REVISION_ID,
      classId: CLASS_ID,
      code: "CH-002",
      name: "Tolérance inversée",
      lowerLimit: 12,
      upperLimit: 10,
    });
    expect(inverted.success).toBe(false);
    if (!inverted.success) {
      expect(inverted.error.issues[0]?.message).toBe("characteristic_limits_invalid");
    }

    expect(linkCharacteristicSchema.safeParse({ characteristicId: "abc" }).success).toBe(false);
  });
});
