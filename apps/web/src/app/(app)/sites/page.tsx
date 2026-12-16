import { sites } from "@qualichain/db/schema";
import { hasPermission } from "@qualichain/domain";
import { and, asc, eq, ilike, or } from "drizzle-orm";
import { SiteEditor } from "@/components/governance-editors";
import { Field, SelectField } from "@/components/governance-fields";
import { AccessDenied, Card, EmptyState, PageHeader } from "@/components/ui";
import { createTranslator, getLocale } from "@/lib/i18n";
import { listSiteManagers, readOrganization } from "@/server/organization-governance";
import { actorHasPermission } from "@/server/services";
import { requireRequestContext } from "@/server/session";

export default async function SitesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string }>;
}) {
  const context = await requireRequestContext();
  const [locale, query] = await Promise.all([getLocale(), searchParams]);
  const fr = locale === "fr";
  const t = createTranslator(locale);
  if (!actorHasPermission(context.actor, "site:read")) {
    return (
      <AccessDenied
        title={t("common.forbiddenTitle")}
        body={t("common.forbiddenBody")}
        backLabel={t("common.backToDashboard")}
      />
    );
  }
  const editable = hasPermission(context.actor.role, "site:create") && !context.actor.siteId;
  const q = typeof query.q === "string" ? query.q.slice(0, 120).trim() : "";
  const status =
    query.status === "active" || query.status === "inactive" || query.status === "archived"
      ? query.status
      : null;
  const labels = fr
    ? { active: "Actif", inactive: "Inactif", archived: "Archivé" }
    : { active: "Active", inactive: "Inactive", archived: "Archived" };
  const [rows, org, managers] = await Promise.all([
    context.db
      .select()
      .from(sites)
      .where(
        and(
          eq(sites.tenantId, context.actor.tenantId),
          ...(context.actor.siteId ? [eq(sites.id, context.actor.siteId)] : []),
          ...(status ? [eq(sites.status, status)] : []),
          ...(q ? [or(ilike(sites.name, `%${q}%`), ilike(sites.code, `%${q}%`))] : []),
        ),
      )
      .orderBy(asc(sites.code)),
    readOrganization(context.db, context.actor),
    editable ? listSiteManagers(context.db, context.actor) : Promise.resolve([]),
  ]);
  return (
    <div className="stack">
      <PageHeader title={fr ? "Sites industriels" : "Industrial sites"} subtitle={org.name} />
      <Card title={fr ? "Rechercher un site" : "Find a site"}>
        <form action="/sites" className="governance-filters">
          <Field
            name="q"
            type="search"
            label={fr ? "Nom ou code" : "Name or code"}
            defaultValue={q}
            maxLength={120}
          />
          <SelectField
            name="status"
            label={fr ? "Statut" : "Status"}
            defaultValue={status ?? ""}
            choices={[["", fr ? "Tous" : "All"], ...Object.entries(labels)]}
          />
          <button type="submit" className="btn btn-secondary">
            {fr ? "Filtrer" : "Filter"}
          </button>
        </form>
      </Card>
      {editable ? (
        <details className="governance-detail">
          <summary>{fr ? "Ajouter un site" : "Add site"}</summary>
          <SiteEditor
            locale={locale}
            defaults={org.profile}
            managers={managers.filter(({ siteId }) => siteId === null)}
          />
        </details>
      ) : null}
      {rows.map((site) => (
        <details key={site.id} className="governance-detail">
          <summary>
            <strong>
              {site.code} · {site.name}
            </strong>{" "}
            <span>{labels[site.status]}</span>
          </summary>
          <p>
            {[
              site.profile.city,
              site.profile.country,
              managers.find(({ id }) => id === site.profile.managerUserId)?.name ??
                site.profile.manager,
              site.profile.timeZone,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          {editable ? (
            <SiteEditor
              key={`${site.id}-${site.status}`}
              locale={locale}
              site={site}
              defaults={org.profile}
              managers={managers.filter(({ siteId }) => siteId === null || siteId === site.id)}
            />
          ) : (
            <p>{[site.profile.address, site.profile.description].filter(Boolean).join(" · ")}</p>
          )}
        </details>
      ))}
      {!rows.length ? (
        <EmptyState
          title={fr ? "Aucun site" : "No sites"}
          body={fr ? "Aucun site ne correspond à la recherche." : "No sites match the search."}
        />
      ) : null}
    </div>
  );
}
