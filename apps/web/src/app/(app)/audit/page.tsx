import Link from "next/link";
import { AccessDenied, Badge, Card, EmptyState, PageHeader } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { createTranslator, getLocale, translateDynamic } from "@/lib/i18n";
import { readOrganization } from "@/server/organization-governance";
import { actorHasPermission, listAudit } from "@/server/services";
import { requireRequestContext } from "@/server/session";

function actionTone(action: string): string {
  if (action.includes("failed")) {
    return "tone-red";
  }
  if (action.startsWith("auth.")) {
    return "tone-blue";
  }
  if (action.endsWith(".created")) {
    return "tone-teal";
  }
  return "tone-slate";
}

export default async function AuditPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; action?: string; page?: string; order?: string }>;
}) {
  const context = await requireRequestContext();
  const locale = await getLocale();
  const fr = locale === "fr";
  const t = createTranslator(locale);
  const params = await searchParams;
  const query = typeof params.q === "string" ? params.q.trim().slice(0, 120) : "";
  const action = typeof params.action === "string" ? params.action.slice(0, 100) : "";
  const order = params.order === "oldest" ? "oldest" : "";
  const number = Number(params.page);
  const page = Number.isSafeInteger(number) && number >= 1 && number <= 10000 ? number : 1;
  const pageSize = 25;
  const linkTo = (value: number) =>
    `/audit?${new URLSearchParams({ q: query, action, order, page: String(value) })}`;

  if (!actorHasPermission(context.actor, "audit:read")) {
    return (
      <AccessDenied
        title={t("common.forbiddenTitle")}
        body={t("common.forbiddenBody")}
        backLabel={t("common.backToDashboard")}
      />
    );
  }

  const organization = await readOrganization(context.db, context.actor);
  const events = await listAudit(context.db, context.actor, {
    query,
    limit: pageSize + 1,
    action: action || undefined,
    offset: (page - 1) * pageSize,
    oldestFirst: order === "oldest",
  });

  return (
    <>
      <PageHeader
        eyebrow={t("nav.group.governance")}
        title={t("audit.title")}
        subtitle={t("audit.subtitle")}
        actions={<Badge tone="tone-slate">Page {page}</Badge>}
      />

      <Card>
        <form className="toolbar" action="/audit" method="get">
          <label className="search-field">
            <span className="sr-only">{t("common.search")}</span>
            <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <circle cx="11" cy="11" r="6.5" />
              <path d="m16 16 4.5 4.5" />
            </svg>
            <input
              type="search"
              name="q"
              defaultValue={query}
              placeholder={t("audit.search")}
              autoComplete="off"
            />
          </label>
          <select name="action" aria-label="Action" defaultValue={action}>
            <option value="">{fr ? "Toutes les actions" : "All actions"}</option>
            {[
              "role.created",
              "role.updated",
              "project.role_assigned",
              "project.role_removed",
              "membership.sites_changed",
              "membership.organization_role_changed",
              "invitation.created",
              "invitation.accepted",
              "tenant.settings_updated",
              "platform.tenant.activate",
              "platform.tenant.suspend",
            ].map((value) => (
              <option key={value} value={value}>
                {translateDynamic(locale, `audit.action.${value}`)}
              </option>
            ))}
          </select>
          <select name="order" aria-label={fr ? "Tri" : "Sort"} defaultValue={order}>
            <option value="">{fr ? "Plus récentes" : "Newest first"}</option>
            <option value="oldest">{fr ? "Plus anciennes" : "Oldest first"}</option>
          </select>
          <button type="submit" className="btn btn-secondary">
            {t("audit.filter")}
          </button>
          {query ? (
            <Link className="btn btn-ghost" href="/audit">
              {t("common.reset")}
            </Link>
          ) : null}
        </form>

        {events.length === 0 ? (
          <EmptyState title={t("audit.empty")} />
        ) : (
          <div className="table-wrap">
            <table className="table table-audit">
              <thead>
                <tr>
                  <th>{t("audit.event")}</th>
                  <th>{t("audit.actor")}</th>
                  <th>{t("audit.entity")}</th>
                  <th>{t("audit.detail")}</th>
                  <th>{t("audit.when")}</th>
                </tr>
              </thead>
              <tbody>
                {events.slice(0, pageSize).map((event) => (
                  <tr key={event.id}>
                    <td>
                      <Badge tone={actionTone(event.action)}>
                        {translateDynamic(locale, `audit.action.${event.action}`)}
                      </Badge>
                    </td>
                    <td>
                      <div className="user-cell">
                        <strong>{event.actorName ?? t("common.system")}</strong>
                        {event.actorEmail ? (
                          <span className="muted">{event.actorEmail}</span>
                        ) : null}
                      </div>
                    </td>
                    <td>
                      <div className="entity-cell">
                        <span>{translateDynamic(locale, `audit.entity.${event.entityType}`)}</span>
                        {event.entityId ? (
                          <code className="entity-id">{event.entityId.slice(0, 8)}</code>
                        ) : null}
                      </div>
                    </td>
                    <td>
                      <details>
                        <summary>
                          {typeof event.metadata.reason === "string"
                            ? event.metadata.reason
                            : fr
                              ? "Détails"
                              : "Details"}
                        </summary>
                        <code>{event.action}</code>
                        <br />
                        {event.entityId && <code>{event.entityId}</code>}
                        {Object.keys(event.metadata).length > 0 && (
                          <pre className="audit-meta">
                            {JSON.stringify(event.metadata, null, 2)}
                          </pre>
                        )}
                      </details>
                    </td>
                    <td className="muted nowrap">
                      {formatDateTime(locale, event.occurredAt, organization.profile.timeZone)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {(page > 1 || events.length > pageSize) && (
          <nav className="toolbar" aria-label="Pagination">
            {page > 1 && <Link href={linkTo(page - 1)}>{fr ? "Précédente" : "Previous"}</Link>}
            {events.length > pageSize && (
              <Link href={linkTo(page + 1)}>{fr ? "Suivante" : "Next"}</Link>
            )}
          </nav>
        )}
      </Card>
    </>
  );
}
