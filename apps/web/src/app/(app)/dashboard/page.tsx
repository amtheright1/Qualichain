import { hasPermission, ROLE_LABEL_KEYS } from "@qualichain/domain";
import Link from "next/link";
import { Badge, Card, PageHeader, StatCard } from "@/components/ui";
import { formatDateTime, formatNumber } from "@/lib/format";
import { createTranslator, getLocale, type MessageKey, translateDynamic } from "@/lib/i18n";
import { getOperationalDashboard } from "@/server/dashboard-services";
import { getReferenceOverview } from "@/server/reference-services";
import { type AuditRow, actorHasPermission, getTenantOverview, listAudit } from "@/server/services";
import { requireRequestContext } from "@/server/session";

const MODULES: Array<{ key: MessageKey; count: number }> = [
  { key: "module.apqp", count: 6 },
  { key: "module.amdec", count: 7 },
  { key: "module.pds", count: 5 },
  { key: "module.msa", count: 5 },
  { key: "module.spc", count: 6 },
  { key: "module.ppap", count: 6 },
  { key: "module.tra", count: 11 },
  { key: "module.mobile", count: 10 },
];

export default async function DashboardPage() {
  const context = await requireRequestContext();
  const locale = await getLocale();
  const t = createTranslator(locale);

  const overview = await getTenantOverview(context.db, context.actor);
  const operational = await getOperationalDashboard(context.db, context.actor);
  const canAudit = actorHasPermission(context.actor, "audit:read");
  const canCreateSite = hasPermission(context.actor.role, "site:create");
  const canCreateUser = hasPermission(context.actor.role, "user:create");
  const canReference = hasPermission(context.actor.role, "reference:read");
  const referenceOverview = canReference
    ? await getReferenceOverview(context.db, context.actor)
    : null;

  let recent: AuditRow[] = [];
  if (canAudit) {
    recent = await listAudit(context.db, context.actor, { limit: 5 });
  }

  const firstName = context.user.displayName.split(/\s+/)[0] ?? context.user.displayName;
  const roleLabel = t(ROLE_LABEL_KEYS[context.membership.role] as MessageKey);
  const scopeLabel = context.membership.siteName ?? t("common.globalScope");
  const demo = ["ramaqs-demo", "nova-aero-demo"].includes(context.membership.tenantSlug);
  const stepCurrent = 2;
  const stepTotal = 21;

  return (
    <>
      <PageHeader
        eyebrow={context.membership.tenantName}
        title={t("dashboard.greeting", { name: firstName })}
        subtitle={t("dashboard.subtitle")}
      />

      {context.actor.role === "collaborator" && !operational.projectLinks.length ? (
        <Card>
          <p>
            {locale === "fr"
              ? "Aucun projet ne vous est actuellement affecté. Vous serez notifié lors de votre affectation à un projet."
              : "You are not currently assigned to any project. You will be notified when you are assigned to a project."}
          </p>
        </Card>
      ) : null}
      {operational.projectLinks.length ? (
        <Card title={locale === "fr" ? "Projets accessibles" : "Accessible projects"}>
          <ul className="catalog-list">
            {operational.projectLinks.map((project) => (
              <li key={project.id}>
                <Link href={project.url}>
                  {project.code} · {project.name}
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
      {operational.myWork.length > 0 && (
        <Card title={locale === "fr" ? "Mes tâches et échéances" : "My tasks and due dates"}>
          <ul className="catalog-list">
            {operational.myWork.map((task) => (
              <li key={task.id}>
                <Link href={task.url}>{task.title}</Link>
                {task.dueDate ? <time dateTime={task.dueDate}>{task.dueDate}</time> : null}
              </li>
            ))}
          </ul>
        </Card>
      )}
      <div className="stat-grid">
        {overview.sites !== undefined ? (
          <StatCard
            label={t("dashboard.stats.sites")}
            value={formatNumber(locale, overview.sites)}
            hint={context.membership.tenantName}
            tone="teal"
          />
        ) : null}
        {overview.users !== undefined ? (
          <StatCard
            label={t("dashboard.stats.users")}
            value={formatNumber(locale, overview.users)}
            hint={scopeLabel}
            tone="indigo"
          />
        ) : null}
        {overview.auditEvents !== undefined ? (
          <StatCard
            label={t("dashboard.stats.audit")}
            value={formatNumber(locale, overview.auditEvents)}
            hint={t("audit.title")}
            tone="amber"
          />
        ) : null}
        {actorHasPermission(context.actor, "user:read") && (
          <StatCard
            label={t("dashboard.stats.roles")}
            value={formatNumber(locale, overview.roles)}
            hint={roleLabel}
          />
        )}
        {referenceOverview ? (
          <StatCard
            label={t("dashboard.stats.characteristics")}
            value={formatNumber(locale, referenceOverview.characteristics)}
            hint={t("reference.stats.linked", {
              count: referenceOverview.linkedCharacteristics,
            })}
            tone="teal"
          />
        ) : null}
      </div>

      {(operational.apqp || operational.fmea || operational.spc || operational.ppap) && (
        <Card
          title={t("dashboard17.title")}
          description={demo ? t("dashboard17.notice") : undefined}
        >
          <p className="muted">
            {t("dashboard17.scope", { date: operational.asOf, scope: scopeLabel })}
          </p>
          <div className="stat-grid">
            {operational.apqp ? (
              <StatCard
                label={t("dashboard17.apqp")}
                value={`${operational.apqp.deliverablesComplete} / ${operational.apqp.deliverablesTotal}`}
                hint={t("dashboard17.deliverables")}
              />
            ) : null}
            {operational.fmea ? (
              <StatCard
                label={t("dashboard17.fmea")}
                value={formatNumber(locale, operational.fmea.open)}
                hint={t("dashboard17.overdue", { count: operational.fmea.overdue })}
              />
            ) : null}
            {operational.spc ? (
              <StatCard
                label={t("dashboard17.spc")}
                value={formatNumber(locale, operational.spc.openAlerts)}
                hint={t("dashboard17.openAlerts")}
              />
            ) : null}
            {operational.ppap ? (
              <StatCard
                label={t("dashboard17.ppap")}
                value={`${operational.ppap.signed} / ${operational.ppap.total}`}
                hint={t("dashboard17.signed")}
              />
            ) : null}
          </div>
          {operational.apqp ? (
            <p>
              {t("dashboard17.phases", {
                complete: operational.apqp.phasesComplete,
                total: operational.apqp.phasesTotal,
              })}{" "}
              ·{" "}
              {t("dashboard17.lateDeliverables", {
                count: operational.apqp.deliverablesOverdue,
              })}
            </p>
          ) : null}
          {operational.spc ? (
            <>
              <h3>{t("dashboard17.capability")}</h3>
              <p className="muted">{t("dashboard17.capabilityNotice")}</p>
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>{t("dashboard17.characteristic")}</th>
                      <th>{t("dashboard17.openAlerts")}</th>
                      <th>Cpk</th>
                      <th>{t("dashboard17.studyDate")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {operational.spc.capability.map((row) => (
                      <tr key={row.code}>
                        <td>
                          {row.code} — {row.name}
                        </td>
                        <td>
                          {operational.spc?.alertsByCharacteristic.find(
                            (alert) => alert.code === row.code,
                          )?.count ?? 0}
                        </td>
                        <td>{row.cpk === null ? "—" : formatNumber(locale, row.cpk)}</td>
                        <td>{formatDateTime(locale, row.createdAt)}</td>
                      </tr>
                    ))}
                    {operational.spc.alertsByCharacteristic
                      .filter(
                        (alert) =>
                          !operational.spc?.capability.some((row) => row.code === alert.code),
                      )
                      .map((row) => (
                        <tr key={row.code}>
                          <td>
                            {row.code} — {row.name}
                          </td>
                          <td>{row.count}</td>
                          <td>—</td>
                          <td>—</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
              {!operational.spc.capability.length &&
              !operational.spc.alertsByCharacteristic.length ? (
                <p className="muted">{t("dashboard17.empty")}</p>
              ) : null}
            </>
          ) : null}
          {operational.ppap ? (
            <p>
              {t("dashboard17.ppapDraft", {
                count: operational.ppap.draft,
              })}
            </p>
          ) : null}
        </Card>
      )}

      <div className="dashboard-grid">
        <div className="stack">
          {demo && (
            <>
              <Card
                title={t("dashboard.coverage.title")}
                description={t("dashboard.coverage.subtitle")}
                actions={<Badge tone="tone-teal">{t("common.total")} 56</Badge>}
              >
                <div className="module-list">
                  {MODULES.map((module) => (
                    <div className="module-row" key={module.key}>
                      <span>{t(module.key)}</span>
                      <span className="module-count">{module.count}</span>
                    </div>
                  ))}
                </div>
                <div className="progress-block">
                  <div className="progress-copy">
                    <span>
                      {t("dashboard.coverage.step", { current: stepCurrent, total: stepTotal })}
                    </span>
                    <strong>{Math.round((stepCurrent / stepTotal) * 100)}%</strong>
                  </div>
                  <div
                    className="progress"
                    role="progressbar"
                    aria-valuenow={stepCurrent}
                    aria-valuemin={0}
                    aria-valuemax={stepTotal}
                  >
                    <span style={{ width: `${(stepCurrent / stepTotal) * 100}%` }} />
                  </div>
                </div>
              </Card>

              <Card title={t("dashboard.next.title")} description={t("dashboard.next.subtitle")}>
                <p className="prose">{t("dashboard.next.body")}</p>
                <div className="roadmap-strip" aria-hidden="true">
                  <span className="roadmap-node roadmap-done">1</span>
                  <span className="roadmap-line" />
                  <span className="roadmap-node">2</span>
                  <span className="roadmap-line" />
                  <span className="roadmap-node">3</span>
                  <span className="roadmap-line" />
                  <span className="roadmap-node">4</span>
                </div>
              </Card>
            </>
          )}
          {canAudit ? (
            <Card
              title={t("dashboard.recentAudit")}
              actions={
                <Link className="link" href="/audit">
                  {t("dashboard.viewAll")}
                </Link>
              }
            >
              {recent.length === 0 ? (
                <p className="muted">{t("dashboard.recentAuditEmpty")}</p>
              ) : (
                <ul className="activity-list">
                  {recent.map((event) => (
                    <li key={event.id}>
                      <span className="activity-dot" aria-hidden="true" />
                      <div className="activity-main">
                        <strong>{translateDynamic(locale, `audit.action.${event.action}`)}</strong>
                        <span>
                          {event.actorName ?? t("common.system")} · {event.entityType}
                        </span>
                      </div>
                      <time dateTime={event.occurredAt.toISOString()}>
                        {formatDateTime(locale, event.occurredAt)}
                      </time>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          ) : null}
        </div>

        <aside className="stack">
          <Card title={t("dashboard.access.title")}>
            <p className="prose">
              {t("dashboard.access.body", { role: roleLabel, scope: scopeLabel })}
            </p>
            <div className="access-badges">
              <Badge tone="tone-indigo">{roleLabel}</Badge>
              <Badge tone="tone-slate">{scopeLabel}</Badge>
            </div>
          </Card>

          <Card title={t("dashboard.quick.title")}>
            <div className="quick-list">
              {canCreateSite ? (
                <Link className="quick-link" href="/sites">
                  <span className="quick-icon">+</span>
                  {t("dashboard.quick.site")}
                </Link>
              ) : null}
              {canCreateUser ? (
                <Link className="quick-link" href="/users">
                  <span className="quick-icon">+</span>
                  {t("dashboard.quick.user")}
                </Link>
              ) : null}
              {canAudit ? (
                <Link className="quick-link" href="/audit">
                  <span className="quick-icon">⌕</span>
                  {t("dashboard.quick.audit")}
                </Link>
              ) : null}
              {canReference ? (
                <Link className="quick-link" href="/reference">
                  <span className="quick-icon">▤</span>
                  {t("dashboard.quick.reference")}
                </Link>
              ) : null}
              {demo &&
              (hasPermission(context.actor.role, "fmea:read") ||
                hasPermission(context.actor.role, "ppap:read")) ? (
                <Link className="quick-link" href="/v2/proposals">
                  <span className="quick-icon">◇</span>
                  {t("v2.title")}
                </Link>
              ) : null}
              {demo && (
                <Link className="quick-link" href="/v2/training">
                  <span className="quick-icon">◇</span>
                  {t("v2Training.title")}
                </Link>
              )}
              <Link className="quick-link" href="/settings">
                <span className="quick-icon">⚙</span>
                {t("dashboard.quick.settings")}
              </Link>
            </div>
          </Card>

          {demo && (
            <>
              <Card title={t("dashboard.isolation.title")}>
                <p className="prose">{t("dashboard.isolation.body")}</p>
                <div className="isolation-flow" aria-hidden="true">
                  <span>Tenant</span>
                  <i>→</i>
                  <span>{t("common.role")}</span>
                  <i>→</i>
                  <span>{t("common.site")}</span>
                </div>
              </Card>

              <Card title={t("dashboard.demo.title")}>
                <p className="prose">{t("dashboard.demo.body")}</p>
                <span className="badge tone-amber">{t("common.demoData")}</span>
              </Card>
            </>
          )}
        </aside>
      </div>
    </>
  );
}
