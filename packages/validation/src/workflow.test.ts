import { describe, expect, it } from "vitest";
import { approveProductRevisionSchema, productRevisionWorkflowActionSchema } from "./workflow";

describe("product revision workflow validation", () => {
  it("requires a revision UUID and a non-empty comment", () => {
    expect(
      productRevisionWorkflowActionSchema.safeParse({
        productRevisionId: "not-a-uuid",
        comment: "   ",
      }).success,
    ).toBe(false);
    expect(
      productRevisionWorkflowActionSchema.safeParse({
        productRevisionId: "f9dcfe18-cf67-4eb6-a3a6-c3fc9ffca5d5",
        comment: "Reviewed the revision.",
      }).success,
    ).toBe(true);
  });

  it("requires explicit approval confirmation", () => {
    const base = {
      productRevisionId: "f9dcfe18-cf67-4eb6-a3a6-c3fc9ffca5d5",
      comment: "Reviewed the revision.",
    };
    expect(approveProductRevisionSchema.safeParse({ ...base, confirmed: false }).success).toBe(
      false,
    );
    expect(approveProductRevisionSchema.safeParse({ ...base, confirmed: true }).success).toBe(true);
  });
});
