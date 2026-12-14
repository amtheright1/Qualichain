import Link from "next/link";
import { AccessDenied, Badge, Card, PageHeader } from "@/components/ui";
import { createTranslator, getLocale } from "@/lib/i18n";
import { workLabels } from "@/lib/industrial-work-labels";
import { industrialTaskChoices, listIndustrialWork } from "@/server/industrial-work";
import { requireRequestContext } from "@/server/session";

export default async function MyWorkPage() {
  const { db, actor } = await requireRequestContext();
  const locale = await getLocale(),
    t = createTranslator(locale),
    tr = workLabels(locale);
  if (actor.industrialAccess === false)
    return (
      <AccessDenied
        title={t("common.forbiddenTitle")}
        body={t("common.forbiddenBody")}
        backLabel={t("common.backToDashboard")}
      />
    );
  const work = await listIndustrialWork(db, actor);
  return (
    <>
      <PageHeader title={tr.title} />
      <div className="split">
        <div className="stack">
          <Card title={tr.tasks}>
            {work.tasks.length ? (
              <ul className="reference-list">
                {work.tasks.map((task) => (
                  <li key={task.id}>
                    <Link className="link" href={`/my-work/${task.projectId}#task-${task.id}`}>
                      {task.title}
                    </Link>{" "}
                    · {task.dueOn ?? "—"} · {tr[task.priority]}{" "}
                    <Badge
                      tone={
                        industrialTaskChoices(task, actor.userId, false).length
                          ? "tone-amber"
                          : "tone-slate"
                      }
                    >
                      {tr[task.status]}
                    </Badge>
                  </li>
                ))}
              </ul>
            ) : (
              <p>{tr.empty}</p>
            )}
          </Card>
          <Card title={tr.deliverables}>
            {work.deliverables.length ? (
              <ul className="reference-list">
                {work.deliverables.map((item) => (
                  <li key={item.id}>
                    <Link className="link" href={`/apqp/projects/${item.projectId}`}>
                      {item.title}
                    </Link>{" "}
                    · {item.dueDate ?? "—"}
                  </li>
                ))}
              </ul>
            ) : (
              <p>{tr.empty}</p>
            )}
          </Card>
          <Card title={tr.actions}>
            {work.actions.length ? (
              <ul className="reference-list">
                {work.actions.map(({ action, projectId }) => (
                  <li key={action.id}>
                    <Link className="link" href={`/fmea/projects/${projectId}/${action.fmeaId}`}>
                      {action.description}
                    </Link>{" "}
                    · {action.dueDate}
                  </li>
                ))}
              </ul>
            ) : (
              <p>{tr.empty}</p>
            )}
          </Card>
        </div>
        <Card title={tr.projects}>
          {work.projects.length ? (
            <ul className="reference-list">
              {work.projects.map((project) => (
                <li key={project.id}>
                  <Link className="link" href={`/my-work/${project.id}`}>
                    {project.code} · {project.name}
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p>{tr.empty}</p>
          )}
        </Card>
      </div>
    </>
  );
}
