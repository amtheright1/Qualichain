import { hasPermission } from "@qualichain/domain";
import Link from "next/link";
import { AccessDenied, Alert, Badge, Card, EmptyState, PageHeader } from "@/components/ui";
import { createTranslator, getLocale } from "@/lib/i18n";
import { getProgramMetrics } from "@/server/apqp-risk-services";
import { listApqpProjectDrafts, listApqpProjects, listApqpTemplates } from "@/server/apqp-services";
import { canConfigureApqpTemplates } from "@/server/apqp-template-services";
import { scopedProjectIds } from "@/server/project-role-access";
import { listSites } from "@/server/services";
import { requireRequestContext } from "@/server/session";
import { CreateApqpProjectForm } from "./apqp-forms";

export default async function ApqpProjectsPage() {
  const context = await requireRequestContext();
  const locale = await getLocale();
  const t = createTranslator(locale);
  const legacyRead = hasPermission(context.actor.role, "apqp:read");
  if (!legacyRead && !(await scopedProjectIds(context.db, context.actor, "apqp:read")).length) {
    return (
      <AccessDenied
        title={t("common.forbiddenTitle")}
        body={t("common.forbiddenBody")}
        backLabel={t("common.backToDashboard")}
      />
    );
  }

  const canManage = hasPermission(context.actor.role, "apqp:manage");
  const [projects, templates, metrics, drafts] = await Promise.all([
    listApqpProjects(context.db, context.actor),
    legacyRead ? listApqpTemplates(context.db, context.actor) : Promise.resolve([]),
    legacyRead ? getProgramMetrics(context.db, context.actor) : Promise.resolve(null),
    canManage && context.actor.industrialAccess !== false
      ? listApqpProjectDrafts(context.db, context.actor)
      : [],
  ]);
  const sites = canManage ? await listSites(context.db, context.actor) : [];
  const templateOptions = templates.map((template) => ({
    id: template.id,
    label: `${template.isDemo ? t("apqp.template.genericName") : template.name} · v${template.version}`,
  }));
  const siteOptions = sites.map((site) => ({ id: site.id, label: `${site.code} · ${site.name}` }));

  return (
    <>
      <PageHeader
        eyebrow={t("nav.group.workspace")}
        title={t("apqp.title")}
        subtitle={t("apqp.subtitle")}
        actions={
          <div className="inline-actions">
            {canConfigureApqpTemplates(context.actor) && (
              <Link className="btn btn-secondary" href="/apqp/templates">
                {locale === "fr" ? "Modèles APQP" : "APQP templates"}
              </Link>
            )}
            {canManage && context.actor.industrialAccess !== false && (
              <Link className="btn btn-secondary" href="/apqp/drafts/new">
                {locale === "fr" ? "Préparer un projet" : "Prepare a project"}
              </Link>
            )}
          </div>
        }
      />
      {drafts.length > 0 && (
        <Card title={locale === "fr" ? "Mes projets en préparation" : "My project drafts"}>
          <ul className="reference-list">
            {drafts.map((draft) => (
              <li key={draft.id}>
                <Link className="link" href={`/apqp/drafts/${draft.id}`}>
                  {draft.name}
                </Link>
                {draft.code && <> · {draft.code}</>}
              </li>
            ))}
          </ul>
        </Card>
      )}
      {metrics ? (
        <Card title={t("apqp.risks.metrics")}>
          <div className="metric-grid">
            <div>
              <span className="muted">{t("apqp.metrics.projects")}</span>
              <strong>
                {metrics.projectsActive} / {metrics.projectsTotal}
              </strong>
            </div>
            <div>
              <span className="muted">{t("apqp.metrics.phases")}</span>
              <strong>
                {metrics.phasesComplete} / {metrics.phasesTotal}
              </strong>
            </div>
            <div>
              <span className="muted">{t("apqp.metrics.deliverables")}</span>
              <strong>
                {metrics.deliverablesComplete} / {metrics.deliverablesTotal}
              </strong>
            </div>
            <div>
              <span className="muted">{t("apqp.metrics.deliverablesOverdue")}</span>
              <strong>{metrics.deliverablesOverdue}</strong>
            </div>
            <div>
              <span className="muted">{t("apqp.metrics.gateStops")}</span>
              <strong>{metrics.gateStops}</strong>
            </div>
            <div>
              <span className="muted">{t("apqp.metrics.risks")}</span>
              <strong>{metrics.risksOpen}</strong>
            </div>
            <div>
              <span className="muted">{t("apqp.metrics.risksOverdue")}</span>
              <strong>{metrics.risksOverdue}</strong>
            </div>
            <div>
              <span className="muted">{t("apqp.metrics.averageRiskScore")}</span>
              <strong>
                {metrics.averageOpenRiskScore === null
                  ? "—"
                  : metrics.averageOpenRiskScore.toFixed(1)}
              </strong>
            </div>
          </div>
        </Card>
      ) : null}
      <div className={canManage ? "split" : "stack"}>
        <section className="stack">
          <Card title={t("apqp.projects.title")}>
            {projects.length === 0 ? (
              <EmptyState
                title={t("apqp.projects.empty")}
                body={
                  canManage
                    ? t("apqp.projects.emptyBody")
                    : locale === "fr"
                      ? "L’accès à ce module est ouvert. Aucun projet ne vous est affecté pour le moment."
                      : "You can access this module. No project is currently assigned to you."
                }
              />
            ) : (
              <ul className="apqp-project-list">
                {projects.map((project) => (
                  <li key={project.id}>
                    <div className="apqp-project-card">
                      <div className="apqp-project-main">
                        <Link className="link" href={`/apqp/projects/${project.id}`}>
                          <span className="code-pill">{project.code}</span>
                          <strong>{project.name}</strong>
                        </Link>
                        <span className="muted">
                          {project.siteCode ?? t("common.notSet")}
                          {project.templateName
                            ? ` · ${project.isNonNormative ? t("apqp.template.genericName") : project.templateName}`
                            : ` · ${t("apqp.project.notInitialized")}`}
                        </span>
                      </div>
                      <div className="apqp-project-meta">
                        <Badge tone={project.phaseCount === 5 ? "tone-teal" : "tone-slate"}>
                          {t("apqp.projects.phaseCount", { count: project.phaseCount })}
                        </Badge>
                        {project.isNonNormative ? (
                          <Badge tone="tone-amber">{t("common.demo")}</Badge>
                        ) : null}
                        <Link className="link" href={`/apqp/projects/${project.id}/risks`}>
                          {t("apqp.risks.open")}
                        </Link>
                        <Link className="link" href={`/apqp/projects/${project.id}/files`}>
                          {t("apqp.files.open")}
                        </Link>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </section>
        {canManage ? (
          <aside className="stack">
            <Card title={t("apqp.project.createTitle")} description={t("apqp.project.createBody")}>
              {templates.length === 0 ? (
                <EmptyState title={t("apqp.templates.empty")} />
              ) : sites.length === 0 ? (
                <EmptyState title={t("apqp.sites.required")} />
              ) : (
                <CreateApqpProjectForm
                  locale={locale}
                  sites={siteOptions}
                  templates={templateOptions}
                />
              )}
            </Card>
            <Alert tone="info">{t("apqp.template.demoNote")}</Alert>
          </aside>
        ) : null}
      </div>
    </>
  );
}
