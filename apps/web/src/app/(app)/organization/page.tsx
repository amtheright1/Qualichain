import { hasPermission } from "@qualichain/domain";
import Link from "next/link";
import { CompanyMark } from "@/components/company-mark";
import { OrganizationForms } from "@/components/organization-forms";
import { Card, PageHeader } from "@/components/ui";
import { getLocale } from "@/lib/i18n";
import { readOrganization } from "@/server/organization-governance";
import { requireRequestContext } from "@/server/session";

export default async function OrganizationPage({
  searchParams,
}: {
  searchParams: Promise<{ section?: string }>;
}) {
  const context = await requireRequestContext();
  const [locale, org, query] = await Promise.all([
    getLocale(),
    readOrganization(context.db, context.actor),
    searchParams,
  ]);
  const fr = locale === "fr";
  const canManage = !context.actor.siteId && hasPermission(context.actor.role, "tenant:manage");
  const sections = {
    identity: fr ? "Identité et logo" : "Identity and logo",
    regional: fr ? "Paramètres régionaux" : "Regional settings",
    quality: fr ? "Qualité et référentiels" : "Quality and frameworks",
    notifications: "Notifications",
  } as const;
  const tabs = ["identity", "regional", "quality", "notifications"] as const;
  const section = tabs.find((item) => item === query.section) ?? "identity";
  return (
    <div className="stack">
      <PageHeader
        title={fr ? "Organisation" : "Organization"}
        subtitle={org.name}
        actions={
          hasPermission(context.actor.role, "audit:read") ? (
            <Link href="/audit?q=tenant" className="btn btn-secondary">
              {fr ? "Historique" : "History"}
            </Link>
          ) : undefined
        }
      />
      <div className="governance-identity">
        <CompanyMark name={org.name} logo={org.logo} />
        <span>{fr ? "Organisation active" : "Active organization"}</span>
      </div>
      {canManage ? (
        <>
          <nav
            className="toolbar"
            aria-label={fr ? "Paramètres de l’organisation" : "Organization settings"}
          >
            {tabs.map((tab) => (
              <Link
                key={tab}
                href={`/organization?section=${tab}`}
                aria-current={tab === section ? "page" : undefined}
                className={`btn ${tab === section ? "btn-primary" : "btn-secondary"}`}
              >
                {sections[tab]}
              </Link>
            ))}
          </nav>
          <Card title={sections[section]}>
            <OrganizationForms
              key={section}
              section={section}
              locale={locale}
              name={org.name}
              logo={org.logo}
              profile={org.profile}
            />
          </Card>
        </>
      ) : (
        <p>
          {[org.profile.tradeName, org.profile.city, org.profile.country, org.profile.contactEmail]
            .filter(Boolean)
            .join(" · ")}
        </p>
      )}
    </div>
  );
}
