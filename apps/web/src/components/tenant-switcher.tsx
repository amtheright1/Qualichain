"use client";

import { switchTenantAction } from "@/actions/auth";

export type TenantOption = {
  tenantId: string;
  tenantName: string;
  siteName: string | null;
};

export function TenantSwitcher({
  currentTenantId,
  tenantName,
  memberships,
  label,
  switchLabel,
  globalScopeLabel,
}: {
  currentTenantId: string;
  tenantName: string;
  memberships: TenantOption[];
  label: string;
  switchLabel: string;
  globalScopeLabel: string;
}) {
  if (memberships.length < 2) {
    return (
      <div className="tenant-chip" title={label}>
        <span className="tenant-chip-label">{label}</span>
        <strong>{tenantName}</strong>
      </div>
    );
  }

  return (
    <form action={switchTenantAction} className="tenant-switcher">
      <label className="sr-only" htmlFor="tenantId">
        {label}
      </label>
      <select
        id="tenantId"
        name="tenantId"
        defaultValue={currentTenantId}
        onChange={(event) => event.currentTarget.form?.requestSubmit()}
        aria-label={label}
      >
        {memberships.map((membership) => (
          <option key={membership.tenantId} value={membership.tenantId}>
            {membership.tenantName} · {membership.siteName ?? globalScopeLabel}
          </option>
        ))}
      </select>
      <button type="submit" className="sr-only">
        {switchLabel}
      </button>
    </form>
  );
}
