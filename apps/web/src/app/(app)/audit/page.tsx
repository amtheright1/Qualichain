import { hasPermission } from "@qualichain/domain";
import Link from "next/link";
import { AccessDenied, Badge, Card, EmptyState, PageHeader } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { createTranslator, getLocale, translateDynamic } from "@/lib/i18n";
import { listAudit } from "@/server/services";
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
  searchParams: Promise<{ q?: string }>;
}) {
  const context = await requireRequestContext();
  const locale = await getLocale();
  const t = createTranslator(locale);
  const params = await searchParams;
  const query = typeof params.q === "string" ? params.q : "";

  if (!hasPermission(context.actor.role, "audit:read")) {
    return (
      <AccessDenied
        title={t("common.forbiddenTitle")}
        body={t("common.forbiddenBody")}
        backLabel={t("common.backToDashboard")}
      />
    );
  }

  const events = await listAudit(context.db, context.actor, {
    query,
    limit: 100,
  });

  return (
    <>
      <PageHeader
        eyebrow={t("nav.group.governance")}
        title={t("audit.title")}
        subtitle={t("audit.subtitle")}
        actions={<Badge tone="tone-slate">{t("audit.count", { count: events.length })}</Badge>}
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
                {events.map((event) => (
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
                      <code className="audit-meta" title={JSON.stringify(event.metadata)}>
                        {Object.keys(event.metadata).length > 0
                          ? JSON.stringify(event.metadata)
                          : "—"}
                      </code>
                    </td>
                    <td className="muted nowrap">{formatDateTime(locale, event.occurredAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
