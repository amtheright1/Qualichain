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
      <div className="tenant-chip">
        <span className="tenant-chip-label">{label}</span>
        <strong>{tenantName}</strong>
      </div>
    );
  }

  return (
    <details className="tenant-switcher">
      <summary className="tenant-chip">
        <span className="tenant-chip-label">{label}</span>
        <strong>{tenantName}</strong>
      </summary>
      <form action={switchTenantAction} className="tenant-switcher-menu" aria-label={switchLabel}>
        {memberships.map((membership) => (
          <button
            type="submit"
            className="btn btn-ghost"
            key={membership.tenantId}
            name="tenantId"
            value={membership.tenantId}
            disabled={membership.tenantId === currentTenantId}
          >
            {membership.tenantName} · {membership.siteName ?? globalScopeLabel}
          </button>
        ))}
      </form>
    </details>
  );
}
