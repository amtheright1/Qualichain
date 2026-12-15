import Link from "next/link";
import { notFound } from "next/navigation";
import { type IndustrialField, IndustrialForm } from "@/components/industrial-form";
import { AccessDenied, Badge, Card, PageHeader } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { createTranslator, getLocale } from "@/lib/i18n";
import { workLabels } from "@/lib/industrial-work-labels";
import { UUID_PATTERN } from "@/lib/reference-workspace";
import { getIndustrialProjectWork, industrialTaskChoices } from "@/server/industrial-work";
import { ServiceError } from "@/server/services";
import { requireRequestContext } from "@/server/session";

export default async function ProjectWorkPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID_PATTERN.test(id)) notFound();
  const { actor, db } = await requireRequestContext();
  const locale = await getLocale(),
    t = createTranslator(locale),
    tr = workLabels(locale);
  const result = await getIndustrialProjectWork(db, actor, id).catch((error: unknown) => {
    if (error instanceof ServiceError && [403, 404].includes(error.status)) return null;
    throw error;
  });
  if (!result)
    return (
      <AccessDenied
        title={t("common.forbiddenTitle")}
        body={t("common.forbiddenBody")}
        backLabel={t("common.backToDashboard")}
      />
    );
  const { project, tasks, team, events, canManage, deliverables } = result;
  const people = team.map((person) => ({ value: person.id, label: person.name }));
  const mapper = (task?: (typeof tasks)[number]): IndustrialField[] => [
    { name: "title", label: tr.name, required: true, initial: task?.title },
    { name: "description", label: tr.description, type: "textarea", initial: task?.description },
    { name: "dueOn", label: tr.due, type: "date", initial: task?.dueOn ?? undefined },
    {
      name: "deliverableId",
      label: locale === "fr" ? "Livrable APQP associé" : "Linked APQP deliverable",
      type: "select",
      initial: task?.deliverableId ?? undefined,
      options: deliverables.map((deliverable) => ({
        value: deliverable.id,
        label: `${deliverable.code} · ${deliverable.title}`,
      })),
    },
    {
      name: "predecessorId",
      label: locale === "fr" ? "Tâche à clôturer au préalable" : "Task to close first",
      type: "select",
      initial: task?.predecessorId ?? undefined,
      options: tasks
        .filter((r) => r.id !== task?.id && r.status !== "obsolete")
        .map((r) => ({ value: r.id, label: r.title })),
    },
    {
      name: "gateReviewId",
      label: locale === "fr" ? "Réserve du jalon" : "Gate condition",
      type: "select",
      initial: task?.gateReviewId ?? undefined,
      options: result.gates.map((g) => ({
        value: g.id,
        label: `${formatDateTime(locale, g.date)} · ${g.comment}`,
      })),
    },
    {
      name: "priority",
      label: tr.priority,
      type: "select",
      required: true,
      initial: task?.priority ?? "normal",
      options: (["normal", "high", "urgent"] as const).map((value) => ({
        value,
        label: tr[value],
      })),
    },
    {
      name: "assigneeId",
      label: tr.assignee,
      type: "select",
      required: true,
      options: people,
      initial: task?.assigneeId,
    },
    {
      name: "verifierId",
      label: tr.verifier,
      type: "select",
      options: people,
      initial: task?.verifierId ?? undefined,
    },
    {
      name: "approverId",
      label: tr.approver,
      type: "select",
      required: true,
      options: people,
      initial: task?.approverId,
    },
    ...(["preliminaryFirst", "preliminarySecond"] as const).map(
      (name, index): IndustrialField => ({
        name,
        label:
          locale === "fr"
            ? `Approbation préalable ${index + 1} (facultative)`
            : `Preliminary approval ${index + 1} (optional)`,
        type: "select",
        options: people,
        initial: task?.preliminaryApprovers[index],
      }),
    ),
  ];
  return (
    <>
      <PageHeader
        title={`${project.code} · ${project.name}`}
        subtitle={tr.note}
        actions={
          <Link className="btn btn-secondary" href="/my-work">
            {tr.title}
          </Link>
        }
      />
      <div className="stack">
        {canManage && (
          <Card title={tr.add}>
            {people.length >= 2 ? (
              <IndustrialForm
                operation="workTask"
                locale={locale}
                hidden={{ projectId: id }}
                fields={mapper()}
              />
            ) : (
              <p>{tr.empty}</p>
            )}
          </Card>
        )}
        {!tasks.length && (
          <Card title={tr.tasks}>
            <p>{tr.empty}</p>
          </Card>
        )}
        {tasks.map((task) => {
          const choices = industrialTaskChoices(task, actor.userId, canManage);
          return (
            <section key={task.id} id={`task-${task.id}`}>
              <Card title={task.title} actions={<Badge>{tr[task.status]}</Badge>}>
                <p>{task.description}</p>
                <p>
                  {tr[task.priority]} · {task.dueOn ?? "—"}
                </p>
                {task.predecessorId && (
                  <p>
                    {locale === "fr" ? "Prérequis" : "Prerequisite"} ·{" "}
                    {tasks.find((r) => r.id === task.predecessorId)?.title ?? "—"}
                  </p>
                )}
                {task.gateReviewId && (
                  <p>
                    {locale === "fr" ? "Réserve" : "Condition"} ·{" "}
                    {result.gates.find((g) => g.id === task.gateReviewId)?.comment}
                  </p>
                )}
                {(task.deliverableId || task.gateReviewId || task.predecessorId) && (
                  <Link href={`/apqp/projects/${project.id}#planning-tasks`}>
                    {locale === "fr"
                      ? "Voir la tâche dans le planning APQP"
                      : "Find the task in the APQP schedule"}
                  </Link>
                )}
                {task.preparation && <p>{task.preparation}</p>}
                {task.status === "approval" && task.preliminaryApprovers.length > 0 && (
                  <p>
                    {tr.approval} · {task.approvalIndex + 1}/{task.preliminaryApprovers.length + 1}
                  </p>
                )}
                {canManage && task.status === "draft" && people.length >= 2 && (
                  <details>
                    <summary>{tr.edit}</summary>
                    <IndustrialForm
                      key={task.revision}
                      locale={locale}
                      operation="workTask"
                      hidden={{
                        projectId: id,
                        id: task.id,
                        expectedRevision: String(task.revision),
                      }}
                      fields={mapper(task)}
                    />
                  </details>
                )}
                {choices.length > 0 && project.status === "active" && (
                  <IndustrialForm
                    key={task.revision}
                    operation="workDecision"
                    locale={locale}
                    hidden={{ id: task.id, expectedRevision: String(task.revision) }}
                    fields={[
                      {
                        name: "decision",
                        label: tr.tasks,
                        type: "select",
                        required: true,
                        options: choices.map((value) => ({
                          value,
                          label:
                            value === "approve" &&
                            task.approvalIndex < task.preliminaryApprovers.length
                              ? locale === "fr"
                                ? "Approuver et transmettre"
                                : "Approve and forward"
                              : tr[value === "obsolete" ? "archive" : value],
                        })),
                      },
                      { name: "reason", label: tr.reason, type: "textarea", required: true },
                    ]}
                  />
                )}
                <details>
                  <summary>{tr.history}</summary>
                  <ul className="reference-list">
                    {events
                      .filter(({ event }) => event.taskId === task.id)
                      .map(({ event, author }) => (
                        <li key={event.id}>
                          V{event.revision} ·{" "}
                          {tr[event.decision as keyof typeof tr] ?? event.decision} · {author} ·{" "}
                          {formatDateTime(locale, event.createdAt)}
                          {event.reason ? ` · ${event.reason}` : ""}
                        </li>
                      ))}
                  </ul>
                </details>
              </Card>
            </section>
          );
        })}
      </div>
    </>
  );
}
