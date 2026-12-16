import { describe, expect, it } from "vitest";
import {
  PROJECT_PERMISSION_GROUPS,
  permissionName,
  roleCapabilities,
  scopedCapabilities,
  updatePermissionSelection,
} from "./permission-catalog";
import { hasPermission, PERMISSIONS, permissionsFor } from "./permissions";
import { isRole, ROLES } from "./roles";

describe("roles", () => {
  it("recognises only declared roles", () => {
    for (const role of ROLES) {
      expect(isRole(role)).toBe(true);
    }
    expect(isRole("super_admin")).toBe(false);
    expect(isRole(null)).toBe(false);
    expect(isRole(42)).toBe(false);
  });
});

describe("permissions", () => {
  it("selects and clears project team prerequisites without adding unrelated rights", () => {
    const catalog = PROJECT_PERMISSION_GROUPS.flatMap(({ capabilities }) => capabilities);
    const selected = updatePermissionSelection(
      ["fmea:read"],
      ["project:team_manage"],
      true,
      catalog,
    );
    expect(new Set(selected)).toEqual(new Set(["fmea:read", "apqp:read", "project:team_manage"]));
    expect(updatePermissionSelection(selected, ["apqp:read"], false, catalog)).toEqual([
      "fmea:read",
    ]);
    const plan = updatePermissionSelection([], ["control_plan:manage"], true, catalog);
    expect(new Set(plan)).toEqual(
      new Set(["control_plan:manage", "control_plan:read", "fmea:read"]),
    );
  });
  it("gives every role read access to its tenant", () => {
    for (const role of ROLES) {
      expect(hasPermission(role, "tenant:read")).toBe(true);
    }
  });

  it("keeps administration rights away from operators and auditors", () => {
    for (const role of ["operator", "auditor", "consultant"] as const) {
      expect(hasPermission(role, "user:create")).toBe(false);
      expect(hasPermission(role, "site:create")).toBe(false);
      expect(hasPermission(role, "membership:manage")).toBe(false);
    }
  });

  it("allows the client administrator to manage the workspace", () => {
    expect(hasPermission("admin_client", "user:create")).toBe(true);
    expect(hasPermission("admin_client", "site:create")).toBe(true);
    expect(hasPermission("admin_client", "audit:read")).toBe(true);
    expect(hasPermission("admin_client", "membership:manage")).toBe(true);
  });

  it("restricts quality writes to quality engineering and methods", () => {
    expect(hasPermission("quality_engineer", "quality:write")).toBe(true);
    expect(hasPermission("methods", "quality:write")).toBe(true);
    expect(hasPermission("operator", "quality:write")).toBe(false);
    expect(hasPermission("auditor", "quality:write")).toBe(false);
    expect(hasPermission("project_manager", "quality:write")).toBe(false);
  });

  it("exposes offline use only to field roles", () => {
    expect(hasPermission("operator", "mobile:use")).toBe(true);
    expect(hasPermission("workshop_manager", "mobile:use")).toBe(true);
    expect(hasPermission("admin_client", "mobile:use")).toBe(false);
    expect(hasPermission("auditor", "mobile:use")).toBe(false);
  });

  it("keeps report access read-only", () => {
    for (const role of [
      "admin_client",
      "project_manager",
      "quality_engineer",
      "workshop_manager",
      "auditor",
      "consultant",
    ] as const) {
      expect(hasPermission(role, "report:read")).toBe(true);
    }
    expect(hasPermission("operator", "report:read")).toBe(false);
    expect(hasPermission("methods", "report:read")).toBe(false);
    expect(PERMISSIONS).not.toContain("report:write");
  });

  it("scopes reference administration to tenant and quality owners", () => {
    expect(hasPermission("admin_client", "reference:admin")).toBe(true);
    expect(hasPermission("quality_engineer", "reference:admin")).toBe(true);
    expect(hasPermission("methods", "reference:write")).toBe(true);
    expect(hasPermission("methods", "reference:admin")).toBe(false);
    expect(hasPermission("auditor", "reference:read")).toBe(true);
    expect(hasPermission("auditor", "reference:write")).toBe(false);
    expect(hasPermission("workshop_manager", "reference:read")).toBe(true);
    expect(hasPermission("workshop_manager", "reference:write")).toBe(false);
    expect(hasPermission("consultant", "reference:read")).toBe(true);
    expect(hasPermission("consultant", "reference:write")).toBe(false);
    expect(hasPermission("operator", "reference:read")).toBe(false);
  });

  it("allows authorized roles to submit documents and reserves review for quality engineers", () => {
    expect(hasPermission("methods", "workflow:submit")).toBe(true);
    expect(hasPermission("project_manager", "workflow:submit")).toBe(true);
    expect(hasPermission("quality_engineer", "workflow:submit")).toBe(true);
    expect(hasPermission("quality_engineer", "workflow:review")).toBe(true);
    expect(hasPermission("admin_client", "workflow:review")).toBe(false);
    expect(hasPermission("methods", "workflow:review")).toBe(false);
    expect(hasPermission("auditor", "workflow:submit")).toBe(false);
    expect(hasPermission("operator", "workflow:review")).toBe(false);
  });

  it("limits APQP project mutations to project managers and client administrators", () => {
    expect(hasPermission("project_manager", "apqp:manage")).toBe(true);
    expect(hasPermission("admin_client", "apqp:manage")).toBe(true);
    expect(hasPermission("quality_engineer", "apqp:read")).toBe(true);
    expect(hasPermission("methods", "apqp:read")).toBe(true);
    expect(hasPermission("quality_engineer", "apqp:manage")).toBe(false);
    expect(hasPermission("methods", "apqp:manage")).toBe(false);
    expect(hasPermission("operator", "apqp:read")).toBe(false);
  });

  it("returns a stable permission list per role", () => {
    expect(permissionsFor("operator")).toEqual(["tenant:read", "project:read", "mobile:use"]);
  });
});

it("resolves a shared permission only once with its own scope prerequisites", () => {
  for (const scope of ["project", "organization"] as const) {
    const all = scopedCapabilities(scope);
    expect(new Set(all.map((c) => c.permission)).size).toBe(all.length);
    const list = roleCapabilities({
      scope,
      permissions: [
        "reference:apply",
        "reference:apply",
        "reference:reuse",
        "reference:context_read",
        "quality:measure",
        "msa:equipment",
      ],
    });
    expect(list).toHaveLength(4);
    expect(list.find((c) => c.permission === "reference:context_read")?.requires ?? []).toEqual(
      scope === "project" ? ["apqp:read"] : [],
    );
  }
  for (const p of PERMISSIONS)
    for (const locale of ["fr", "en"] as const) expect(permissionName(p, locale)).not.toEqual(p);
});
