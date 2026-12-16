import type { OrganizationStatus } from "@qualichain/db/schema";

export const ORGANIZATION_DECISIONS = [
  "activate",
  "reject",
  "reconsider",
  "suspend",
  "reactivate",
  "archive",
  "restore",
  "resend",
] as const;
export type OrganizationDecision = (typeof ORGANIZATION_DECISIONS)[number];

export function organizationDecisions(organization: {
  status: OrganizationStatus;
  verifiedAt: Date | null;
  requestedBy: string | null;
}): OrganizationDecision[] {
  switch (organization.status) {
    case "pending":
      return [
        ...(organization.requestedBy
          ? ([organization.verifiedAt ? "activate" : "resend"] as const)
          : []),
        "reject",
        "archive",
      ];
    case "active":
      return ["suspend"];
    case "rejected":
      return ["reconsider", "archive"];
    case "suspended":
      return ["reactivate", "archive"];
    case "archived":
      return ["restore"];
  }
}
