import { hasPermission } from "@qualichain/domain";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AccessDenied, Alert, Badge, Card, EmptyState, PageHeader } from "@/components/ui";
import { formatDate } from "@/lib/format";
import { createTranslator, getLocale, type MessageKey } from "@/lib/i18n";
import { workLabels } from "@/lib/industrial-work-labels";
import { UUID_PATTERN } from "@/lib/reference-workspace";
import {
  canManageApqpProject,
  getApqpProject,
  listApqpTemplates,
  listAssignableProjectMemberships,
  listProjectDeliverableDependencies,
} from "@/server/apqp-services";
import { getCoreToolReference, listCoreToolProjectReferences } from "@/server/core-tool-reference";
import { listIndustrialScopes } from "@/server/industrial-reference";
import { listLinkedPlanningTasks } from "@/server/industrial-work";
import { ServiceError } from "@/server/services";
import { requireRequestContext } from "@/server/session";
import {
  AssignProjectMemberForm,
  InitializeApqpProjectForm,
  ProjectDeliverableForm,
  ProjectDependencyForm,
  ProjectGateReviewForm,
  ProjectPhaseScheduleForm,
  ProjectPhaseStatusForm,
} from "../../apqp-forms";
import { ProjectRoles } from "./project-roles";

const PHASE_STATUS_TONES: Record<string, string> = {
  planned: "tone-slate",
  in_progress: "tone-amber",
  complete: "tone-green",
};
const DELIVERABLE_STATUS_TONES: Record<string, string> = {
  pending: "tone-slate",
  in_progress: "tone-amber",
  complete: "tone-green",
  blocked: "tone-red",
};

function ganttStyle(
  start: string | null,
  due: string | null,
  rangeStart: number | null,
  rangeEnd: number | null,
): { left: string; width: string } | null {
  if (!start || !due || rangeStart === null || rangeEnd === null || rangeEnd <= rangeStart) {
    return null;
  }
  const startTime = new Date(`${start}T00:00:00Z`).getTime();
  const dueTime = new Date(`${due}T00:00:00Z`).getTime();
  const span = rangeEnd - rangeStart;
  const left = Math.max(0, Math.min(100, ((startTime - rangeStart) / span) * 100));
  const width = Math.max(1, Math.min(100 - left, ((dueTime - startTime) / span) * 100));
  return { left: `${left}%`, width: `${width}%` };
}

export default async function ApqpProjectDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ reference?: string; customer?: string }>;
}) {
  const context = await requireRequestContext();
  const locale = await getLocale();
  const t = createTranslator(locale);
  const { id } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    notFound();
  }

  let project: Awaited<ReturnType<typeof getApqpProject>>;
  try {
    project = await getApqpProject(context.db, context.actor, id);
  } catch (error) {
    if (error instanceof ServiceError && error.code === "project_access_denied") {
      return (
        <AccessDenied
          title={t("common.forbiddenTitle")}
          body={t("common.forbiddenBody")}
          backLabel={t("common.backToDashboard")}
        />
      );
    }
    throw error;
  }
  if (!project) {
    notFound();
  }

  const canManage = await canManageApqpProject(context.db, context.actor, project);
  const canInitialize = hasPermission(context.actor.role, "apqp:manage");
  const canDelegate = context.actor.role === "admin_client" && context.actor.siteId === null;
  const [templates, assignable, planningTasks] = await Promise.all([
    canInitialize ? listApqpTemplates(context.db, context.actor) : Promise.resolve([]),
    canDelegate && project.siteId
      ? listAssignableProjectMemberships(context.db, context.actor, project.siteId)
      : Promise.resolve([]),
    context.actor.industrialAccess === false
      ? []
      : listLinkedPlanningTasks(context.db, context.actor, project.id),
  ]);
  const work = workLabels(locale);
  const templateOptions = templates.map((template) => ({
    id: template.id,
    label: `${template.name} · v${template.version}`,
  }));
  const memberOptions = assignable.map((member) => ({
    id: member.membershipId,
    userId: member.userId,
    label: `${member.displayName} · ${t(`role.${member.role}` as MessageKey)}${member.siteName ? ` · ${member.siteName}` : ` · ${t("common.globalScope")}`}`,
  }));
  const teamOptions = project.teamMembers.map((member) => ({
    id: member.membershipId,
    userId: member.userId,
    label: `${member.displayName} · ${t(`role.${member.role}` as MessageKey)}`,
  }));
  const assignedMembershipIds = new Set(project.teamMembers.map((member) => member.membershipId));
  const unassignedMembers = memberOptions.filter((member) => !assignedMembershipIds.has(member.id));
  const timestamps = project.phases
    .flatMap((phase) => [
      phase.plannedStartDate ? new Date(`${phase.plannedStartDate}T00:00:00Z`).getTime() : null,
      phase.dueDate ? new Date(`${phase.dueDate}T00:00:00Z`).getTime() : null,
      ...phase.deliverables.map((item) =>
        item.dueDate ? new Date(`${item.dueDate}T00:00:00Z`).getTime() : null,
      ),
    ])
    .filter((value): value is number => value !== null && Number.isFinite(value));
  const rangeStart = timestamps.length > 0 ? Math.min(...timestamps) : null;
  const rangeEnd = timestamps.length > 0 ? Math.max(...timestamps) : null;
  const previousPhaseBySequence = new Map(
    project.phases.map((phase) => [phase.sequence + 1, phase]),
  );

  const referenceScope = (await listIndustrialScopes(context.db, context.actor)).find(
    (scope) => scope.projectId === project.id,
  );
  const referenceHref = referenceScope
    ? `/reference/articles?scope=project-${project.id}`
    : hasPermission(context.actor.role, "reference:read")
      ? "/reference"
      : null;
  const attachedRevisions = referenceScope
    ? await listCoreToolProjectReferences(context.db, context.actor, project.id, "apqp")
    : [];
  const selection = await searchParams;
  const chosen =
    attachedRevisions.find((item) => item.contextId === selection.reference) ??
    attachedRevisions[0];
  const technicalReference = chosen
    ? await getCoreToolReference(context.db, context.actor, {
        module: "apqp",
        projectId: project.id,
        contextId: chosen.contextId,
        customerId:
          selection.customer && UUID_PATTERN.test(selection.customer)
            ? selection.customer
            : undefined,
      }).catch((error: unknown) => {
        if (error instanceof ServiceError && (error.status === 403 || error.status === 404))
          return null;
        throw error;
      })
    : null;
  const deliverables = project.phases.flatMap((phase) => phase.deliverables);
  const deliverablesById = new Map(deliverables.map((item) => [item.id, item]));
  const dependencies = project.templateCode
    ? await listProjectDeliverableDependencies(context.db, context.actor, project.id)
    : [];
  const planOptions = deliverables.map((item) => ({
    id: item.id,
    label: `${item.code} · ${item.title}`,
  }));
  const today = new Date().toISOString().slice(0, 10);
  return (
    <>
      <PageHeader
        eyebrow={`${project.code} · ${project.siteCode ?? t("common.notSet")}`}
        title={project.name}
        subtitle={
          project.isNonNormative && project.templateName
            ? t("apqp.template.genericName")
            : (project.templateName ?? t("apqp.project.notInitialized"))
        }
        actions={
          <div className="industrial-toolbar">
            {referenceHref && (
              <Link className="btn btn-secondary" href={referenceHref}>
                {t("apqp.project.openReference")}
              </Link>
            )}
            <Link className="btn btn-secondary" href="/apqp">
              {t("apqp.project.backToList")}
            </Link>
          </div>
        }
      />

      {project.isNonNormative ? <Alert tone="warning">{t("apqp.template.demoNote")}</Alert> : null}

      {attachedRevisions.length > 0 && (
        <Card
          title={locale === "fr" ? "Révisions rattachées au projet" : "Project reference revisions"}
        >
          <ul className="catalog-list">
            {attachedRevisions.map((row) => (
              <li key={row.contextId}>
                <Link
                  className="link"
                  href={`/reference/revisions/${row.revisionId}?context=${row.contextId}`}
                >
                  <code>{row.code}</code> · {row.designation} · {row.revision}
                </Link>
                {chosen?.contextId !== row.contextId && (
                  <>
                    {" "}
                    ·{" "}
                    <Link href={`?reference=${row.contextId}#technical-reference`}>
                      {locale === "fr" ? "Voir les caractéristiques" : "View characteristics"}
                    </Link>
                  </>
                )}
              </li>
            ))}
          </ul>
          {technicalReference && (
            <div id="technical-reference" className="stack">
              <h3>
                {locale === "fr"
                  ? "Caractéristiques et exigences"
                  : "Characteristics and requirements"}{" "}
                · {technicalReference.revision.code} / {technicalReference.revision.revision}
              </h3>
              {technicalReference.availableCustomers.length > 0 && (
                <form
                  method="get"
                  action={`/apqp/projects/${id}#technical-reference`}
                  className="inline-actions"
                >
                  <input type="hidden" name="reference" value={technicalReference.contextId} />
                  <label className="field">
                    <span>{locale === "fr" ? "Client de l’article" : "Item customer"}</span>
                    <select name="customer" defaultValue={technicalReference.customer?.id ?? ""}>
                      <option value="">
                        {locale === "fr"
                          ? "Classifications du référentiel"
                          : "Reference classifications"}
                      </option>
                      {technicalReference.availableCustomers.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button className="btn btn-secondary" type="submit">
                    {locale === "fr" ? "Afficher" : "Show"}
                  </button>
                </form>
              )}
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>{locale === "fr" ? "Caractéristique" : "Characteristic"}</th>
                      <th>{locale === "fr" ? "Classe de référence" : "Reference class"}</th>
                      <th>
                        {locale === "fr" ? "Exigence liée à la version" : "Versioned requirement"}
                      </th>
                      {technicalReference.customer && <th>{technicalReference.customer.name}</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {technicalReference.specifications.map((specification) => (
                      <tr key={specification.id}>
                        <td>
                          {specification.code} · {specification.name} · v{specification.version}
                        </td>
                        <td>
                          {[specification.classCode, specification.customerSymbol]
                            .filter(Boolean)
                            .join(" · ")}
                        </td>
                        <td>
                          {specification.requirementCode
                            ? `${specification.requirementCode} v${specification.requirementVersion} · ${specification.requirementTitle}`
                            : "—"}
                        </td>
                        {technicalReference.customer && (
                          <td>
                            {technicalReference.classifications
                              .filter((item) => item.classId === specification.classId)
                              .map((item) =>
                                [`${item.code} v${item.version}`, item.label, item.symbol]
                                  .filter(Boolean)
                                  .join(" · "),
                              )
                              .join(" / ") || "—"}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {technicalReference.requirements.length > 0 && (
                <ul className="reference-list">
                  {technicalReference.requirements.map((item) => (
                    <li key={item.id}>
                      {item.code} v{item.version} · {item.title}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </Card>
      )}

      {!project.templateCode ? (
        <div className="split">
          <Card title={t("apqp.project.initializeTitle")}>
            {canInitialize && project.siteId ? (
              <InitializeApqpProjectForm
                projectId={project.id}
                templates={templateOptions}
                locale={locale}
              />
            ) : (
              <EmptyState title={t("apqp.project.notInitialized")} />
            )}
          </Card>
          <Card title={locale === "fr" ? "Équipe et responsabilités" : "Team and responsibilities"}>
            {!project.teamMembers.length && <EmptyState title={t("apqp.team.empty")} />}
            <ProjectRoles locale={locale} project={project} context={context} />
          </Card>
          <Card title={t("apqp.project.characteristics")}>
            <p className="prose">{t("apqp.project.characteristicsLinkHelp")}</p>
            {referenceHref && (
              <Link className="btn btn-secondary" href={referenceHref}>
                {t("apqp.project.openReference")}
              </Link>
            )}
          </Card>
        </div>
      ) : (
        <div className="stack">
          <div className="apqp-project-overview">
            <div>
              <span className="muted">{t("apqp.project.owner")}</span>
              <strong>{project.ownerName ?? "—"}</strong>
            </div>
            <div>
              <span className="muted">{t("apqp.project.phases")}</span>
              <strong>{project.phases.length} / 5</strong>
            </div>
            <div>
              <span className="muted">{t("apqp.project.deliverables")}</span>
              <strong>
                {project.phases.reduce((count, phase) => count + phase.deliverables.length, 0)}
              </strong>
            </div>
            <div>
              <span className="muted">{t("apqp.project.team")}</span>
              <strong>{project.teamMembers.length}</strong>
            </div>
          </div>

          {hasPermission(context.actor.role, "apqp:read") ? (
            <div className="inline-actions">
              <Link className="btn btn-secondary" href={`/apqp/projects/${project.id}/risks`}>
                {t("apqp.risks.open")}
              </Link>
              <Link className="btn btn-secondary" href={`/apqp/projects/${project.id}/files`}>
                {t("apqp.files.open")}
              </Link>
            </div>
          ) : null}

          <Card title={t("apqp.gantt.title")} description={t("apqp.gantt.subtitle")}>
            {project.phases.length === 0 ? (
              <EmptyState title={t("apqp.gantt.empty")} />
            ) : (
              <div className="apqp-gantt">
                {project.phases.map((phase) => {
                  const bar = ganttStyle(
                    phase.plannedStartDate,
                    phase.dueDate,
                    rangeStart,
                    rangeEnd,
                  );
                  return (
                    <div className="apqp-gantt-row" key={phase.id}>
                      <div className="apqp-gantt-label">
                        <strong>
                          {phase.sequence}. {phase.name}
                        </strong>
                        <Badge tone={PHASE_STATUS_TONES[phase.status] ?? "tone-slate"}>
                          {t(`apqp.phase.status.${phase.status}` as MessageKey)}
                        </Badge>
                      </div>
                      <div
                        className="apqp-gantt-track"
                        role="img"
                        aria-label={`${phase.name}: ${phase.plannedStartDate ?? "—"} – ${phase.dueDate ?? "—"}`}
                      >
                        {bar ? (
                          <span className="apqp-gantt-bar" style={bar} />
                        ) : (
                          <span className="apqp-gantt-unplanned">
                            {t("apqp.gantt.unscheduled")}
                          </span>
                        )}
                      </div>
                      <span className="apqp-gantt-dates">
                        {phase.plannedStartDate ? formatDate(locale, phase.plannedStartDate) : "—"}
                        {" – "}
                        {phase.dueDate ? formatDate(locale, phase.dueDate) : "—"}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
            {planningTasks.length > 0 && (
              <section className="stack" id="planning-tasks">
                <h3>
                  {locale === "fr" ? "Tâches liées aux livrables" : "Tasks linked to deliverables"}
                </h3>
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>{work.tasks}</th>
                        <th>{work.deliverables}</th>
                        <th>{work.due}</th>
                        <th>{locale === "fr" ? "Statut" : "Status"}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {planningTasks.map((task) => (
                        <tr key={task.id}>
                          <td>
                            <Link href={`/my-work/${id}#task-${task.id}`}>{task.title}</Link>
                          </td>
                          <td>
                            {task.deliverable ?? "—"}
                            {planningTasks
                              .filter((p) => p.id === task.predecessorId)
                              .map((p) => (
                                <div key={p.id}>
                                  {locale === "fr" ? "Après" : "After"} · {p.title} ·{" "}
                                  {work[p.status]}{" "}
                                  {p.dueOn &&
                                    task.dueOn &&
                                    p.dueOn > task.dueOn &&
                                    (locale === "fr"
                                      ? "⚠ Échéance incompatible"
                                      : "⚠ Due date conflict")}
                                </div>
                              ))}
                          </td>
                          <td>{task.dueOn ? formatDate(locale, task.dueOn) : "—"}</td>
                          <td>{work[task.status]}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
            {deliverables.length > 0 && (
              <section className="stack">
                <h3>{t("apqp.dependency.title")}</h3>
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>{t("apqp.phasesAndDeliverables")}</th>
                        <th>{t("apqp.dependency.predecessor")}</th>
                        <th>{t("apqp.dependency.due")}</th>
                        <th>{t("apqp.dependency.state")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {deliverables.map((item) => {
                        const predecessors = dependencies.filter(
                          (edge) => edge.successorId === item.id,
                        );
                        const waiting = predecessors.some(
                          (edge) => deliverablesById.get(edge.predecessorId)?.status !== "complete",
                        );
                        const overdue =
                          item.dueDate && item.dueDate < today && item.status !== "complete";
                        return (
                          <tr key={item.id}>
                            <td>
                              <strong>{item.code}</strong> · {item.title}
                            </td>
                            <td>
                              {predecessors.length
                                ? predecessors.map((edge) => (
                                    <div key={edge.predecessorId} className="industrial-toolbar">
                                      {deliverablesById.get(edge.predecessorId)?.code}
                                      {canManage && (
                                        <ProjectDependencyForm
                                          locale={locale}
                                          projectId={project.id}
                                          deliverables={[]}
                                          link={edge}
                                        />
                                      )}
                                    </div>
                                  ))
                                : "—"}
                            </td>
                            <td>{item.dueDate ? formatDate(locale, item.dueDate) : "—"}</td>
                            <td>
                              {waiting && (
                                <Badge tone="tone-amber">{t("apqp.dependency.waiting")}</Badge>
                              )}
                              {overdue && (
                                <Badge tone="tone-red">{t("apqp.dependency.overdue")}</Badge>
                              )}
                              {!waiting &&
                                !overdue &&
                                t(`apqp.deliverable.status.${item.status}` as MessageKey)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                {canManage && deliverables.length > 1 && (
                  <ProjectDependencyForm
                    locale={locale}
                    projectId={project.id}
                    deliverables={planOptions}
                  />
                )}
              </section>
            )}
          </Card>

          <Card title={t("apqp.phasesAndDeliverables")}>
            <div className="apqp-phases">
              {project.phases.map((phase) => {
                const previous = previousPhaseBySequence.get(phase.sequence);
                const previousGateStopped = previous?.latestGateDecision === "stop";
                const previousGateMissing =
                  phase.sequence > 1 && previous?.latestGateDecision === null;
                return (
                  <section className="apqp-phase" key={phase.id}>
                    <header className="apqp-phase-header">
                      <div>
                        <span className="step-sequence">{phase.sequence}</span>
                        <h3>{phase.name}</h3>
                        <Badge tone={PHASE_STATUS_TONES[phase.status] ?? "tone-slate"}>
                          {t(`apqp.phase.status.${phase.status}` as MessageKey)}
                        </Badge>
                        {phase.latestGateDecision ? (
                          <Badge
                            tone={phase.latestGateDecision === "stop" ? "tone-red" : "tone-teal"}
                          >
                            {t(`apqp.gate.decision.${phase.latestGateDecision}` as MessageKey)}
                          </Badge>
                        ) : null}
                      </div>
                    </header>
                    <div className="apqp-phase-content">
                      <div className="stack">
                        {canManage ? (
                          <ProjectPhaseScheduleForm
                            projectId={project.id}
                            phaseId={phase.id}
                            plannedStartDate={phase.plannedStartDate}
                            dueDate={phase.dueDate}
                            locale={locale}
                          />
                        ) : (
                          <p className="muted">
                            {t("apqp.gantt.start")}:{" "}
                            {phase.plannedStartDate
                              ? formatDate(locale, phase.plannedStartDate)
                              : "—"}
                            {" · "}
                            {t("apqp.gantt.due")}:{" "}
                            {phase.dueDate ? formatDate(locale, phase.dueDate) : "—"}
                          </p>
                        )}
                        {canManage && phase.status === "planned" ? (
                          previousGateStopped || previousGateMissing ? (
                            <Alert tone="warning">
                              {t(
                                previousGateStopped
                                  ? "apqp.phase.previousStopped"
                                  : "apqp.phase.previousGateRequired",
                              )}
                            </Alert>
                          ) : (
                            <ProjectPhaseStatusForm
                              projectId={project.id}
                              phaseId={phase.id}
                              nextStatus="in_progress"
                              locale={locale}
                            />
                          )
                        ) : null}
                        {canManage && phase.status === "in_progress" ? (
                          <ProjectPhaseStatusForm
                            projectId={project.id}
                            phaseId={phase.id}
                            nextStatus="complete"
                            locale={locale}
                          />
                        ) : null}
                        {canManage && phase.status === "complete" ? (
                          <ProjectGateReviewForm
                            projectId={project.id}
                            phaseId={phase.id}
                            locale={locale}
                          />
                        ) : null}
                      </div>
                      <div className="stack">
                        <h4>{t("apqp.project.deliverables")}</h4>
                        {phase.deliverables.length === 0 ? (
                          <EmptyState title={t("apqp.deliverables.empty")} />
                        ) : (
                          phase.deliverables.map((deliverable) => (
                            <article className="apqp-deliverable" key={deliverable.id}>
                              <div className="apqp-deliverable-heading">
                                <span className="code-pill">{deliverable.code}</span>
                                <strong>{deliverable.title}</strong>
                                <Badge
                                  tone={
                                    DELIVERABLE_STATUS_TONES[deliverable.status] ?? "tone-slate"
                                  }
                                >
                                  {t(`apqp.deliverable.status.${deliverable.status}` as MessageKey)}
                                </Badge>
                              </div>
                              {deliverable.description ? (
                                <p className="muted">{deliverable.description}</p>
                              ) : null}
                              {canManage ? (
                                <ProjectDeliverableForm
                                  projectId={project.id}
                                  phaseId={phase.id}
                                  deliverable={deliverable}
                                  members={teamOptions}
                                  locale={locale}
                                />
                              ) : (
                                <p className="muted">
                                  {deliverable.ownerName ?? t("apqp.deliverable.unassigned")}
                                  {" · "}
                                  {deliverable.dueDate
                                    ? formatDate(locale, deliverable.dueDate)
                                    : "—"}
                                </p>
                              )}
                            </article>
                          ))
                        )}
                      </div>
                    </div>
                  </section>
                );
              })}
            </div>
          </Card>

          <div className="split">
            <Card
              title={locale === "fr" ? "Équipe et responsabilités" : "Team and responsibilities"}
            >
              {!project.teamMembers.length && <EmptyState title={t("apqp.team.empty")} />}
              {canDelegate && project.siteId && unassignedMembers.length > 0 ? (
                <AssignProjectMemberForm
                  projectId={project.id}
                  memberships={unassignedMembers}
                  locale={locale}
                />
              ) : canDelegate && project.siteId ? (
                <p className="muted">{t("apqp.team.allAssigned")}</p>
              ) : null}
              <ProjectRoles locale={locale} project={project} context={context} />
            </Card>
            <Card
              title={t("apqp.project.characteristics")}
              description={t("apqp.project.characteristicsLinkHelp")}
            >
              {project.characteristics.length === 0 ? (
                <EmptyState title={t("apqp.project.characteristicsEmpty")} />
              ) : (
                <ul className="catalog-list">
                  {project.characteristics.map((characteristic) => (
                    <li key={characteristic.id}>
                      <Link
                        className="link"
                        href={`/reference/characteristics/${characteristic.id}`}
                      >
                        <code>{characteristic.code}</code> · {characteristic.name}
                      </Link>
                      <Badge>{characteristic.classCode}</Badge>
                      {characteristic.customerSymbolCode ? (
                        <span className="muted">{characteristic.customerSymbolCode}</span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>

          <Card title={t("apqp.gate.history")}>
            {project.gateReviews.length === 0 ? (
              <EmptyState title={t("apqp.gate.empty")} />
            ) : (
              <ol className="workflow-history">
                {project.gateReviews.map((review) => (
                  <li key={review.id}>
                    <div className="workflow-history-head">
                      <strong>
                        {t("apqp.phase.number", { sequence: review.phaseSequence })} ·{" "}
                        {t(`apqp.gate.decision.${review.decision}` as MessageKey)}
                      </strong>
                      <time dateTime={review.reviewedAt.toISOString()}>
                        {formatDate(locale, review.reviewedAt)}
                      </time>
                    </div>
                    <p>{review.comment}</p>
                    {review.decision === "go_with_conditions" && (
                      <div>
                        <Link href={`/my-work/${id}`}>
                          {locale === "fr" ? "Suivre les réserves" : "Track gate conditions"}
                        </Link>
                        {planningTasks
                          .filter((task) => task.gateReviewId === review.id)
                          .map((task) => (
                            <p key={task.id}>
                              <Link href={`/my-work/${id}#task-${task.id}`}>{task.title}</Link> ·{" "}
                              {task.assignee} · {task.dueOn ?? "—"} · {work[task.status]}
                            </p>
                          ))}
                      </div>
                    )}
                    <span className="muted">
                      {review.actorName} · {t(`role.${review.actorRole}` as MessageKey)}
                    </span>
                    <p className="muted">{t("apqp.gate.signatureIntent")}</p>
                    <ul className="apqp-gate-checklist-snapshot">
                      {review.checklistSnapshot.map((item) => (
                        <li key={item.deliverableId}>
                          {item.code} · {item.title} —{" "}
                          {t(`apqp.deliverable.status.${item.status}` as MessageKey)}
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ol>
            )}
          </Card>
        </div>
      )}
    </>
  );
}
