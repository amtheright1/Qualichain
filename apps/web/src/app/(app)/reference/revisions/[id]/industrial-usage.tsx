import Link from "next/link";
import { notFound } from "next/navigation";
import { IndustrialForm, IndustrialPanel } from "@/components/industrial-form";
import { Badge, Card, EmptyState } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import type { Locale } from "@/lib/i18n/dictionaries";
import { industrialLabels } from "@/lib/industrial-reference-labels";
import { scopeKey } from "@/lib/reference-workspace";
import {
  getIndustrialRevisionContext,
  hasOrganizationReferencePermission,
  listIndustrialScopes,
  type listVisibleRevisionContexts,
} from "@/server/industrial-reference";
import type { Actor, DbExecutor } from "@/server/services";

type ContextData = Awaited<ReturnType<typeof getIndustrialRevisionContext>>;
type VisibleContext = Awaited<ReturnType<typeof listVisibleRevisionContexts>>[number];

export function ScopedSpecifications({ locale, data }: { locale: Locale; data: ContextData }) {
  const tr = industrialLabels(locale);
  return (
    <Card title={tr("specifications")}>
      {!data.specifications.length ? (
        <EmptyState title={tr("noRows")} />
      ) : (
        // biome-ignore lint/a11y/noNoninteractiveTabindex: focus supports keyboard scrolling of wide tables.
        <section className="table-wrap" tabIndex={0} aria-label={tr("specifications")}>
          <table className="table">
            <thead>
              <tr>
                <th>{tr("code")}</th>
                <th>{tr("designation")}</th>
                <th>{tr("nature")}</th>
                <th>{tr("limits")}</th>
                <th>{tr("operations")}</th>
              </tr>
            </thead>
            <tbody>
              {data.specifications.map((item) => (
                <tr key={item.id} id={`spec-${item.id}`}>
                  <td>
                    {item.code} · V{item.version}
                  </td>
                  <td>
                    {item.name} {item.classCode && <Badge>{item.classCode}</Badge>}
                    <details>
                      <summary>{tr("identity")}</summary>
                      <code>{item.identityId}</code>
                      <p>
                        {tr("exactId")} <code>{item.id}</code>
                      </p>
                    </details>
                  </td>
                  <td>
                    {tr(item.nature)} · {tr(item.kind)}
                  </td>
                  <td>
                    {item.acceptanceCriterion ??
                      `${item.nominalValue ?? "—"} · [${item.lowerLimit ?? "—"} – ${item.upperLimit ?? "—"}] ${item.unit ?? ""}`}
                  </td>
                  <td>
                    {item.operations.map((operation) => (
                      <div key={operation.id}>
                        {operation.code} · {operation.name}
                      </div>
                    ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </Card>
  );
}

export async function IndustrialUsage({
  db,
  actor,
  revisionId,
  locale,
  selected,
  contexts,
  archived,
}: {
  db: DbExecutor;
  actor: Actor;
  revisionId: string;
  locale: Locale;
  selected?: ContextData;
  contexts: VisibleContext[];
  archived?: boolean;
}) {
  const tr = industrialLabels(locale);
  const wantRelease =
    !selected && !archived && hasOrganizationReferencePermission(actor, "reference:reuse");
  const applyScopes = await listIndustrialScopes(db, actor, "reference:apply");
  const releaseScopes = wantRelease ? await listIndustrialScopes(db, actor, "reference:reuse") : [];
  const available = releaseScopes.filter(
    (scope) => !contexts.some((context) => scopeKey(context) === scopeKey(scope)),
  );
  const visible = selected ? contexts.filter((item) => item.id === selected.context.id) : contexts;
  if (selected && !visible.length) notFound();
  const today = new Date().toISOString().slice(0, 10);
  const loaded = selected
    ? [selected]
    : await Promise.all(visible.map((item) => getIndustrialRevisionContext(db, actor, item.id)));
  const contextLabel = (item: Pick<VisibleContext, "siteName" | "projectName">) =>
    `${item.siteName} · ${item.projectName ?? tr("siteScope")}`;
  return (
    <>
      {(available.length > 0 || visible.length > 0) && (
        <Card
          title={tr("contexts")}
          actions={
            available.length > 0 && (
              <IndustrialPanel title={tr("release")} locale={locale}>
                <IndustrialForm
                  operation="attach"
                  locale={locale}
                  hidden={{ revisionId }}
                  fields={[
                    {
                      name: "target",
                      label: tr("scope"),
                      type: "select",
                      required: true,
                      options: available.map((item) => ({
                        value: `${item.siteId}:${item.projectId ?? ""}`,
                        label: contextLabel(item),
                      })),
                    },
                  ]}
                />
              </IndustrialPanel>
            )
          }
        >
          {visible.length ? (
            <ul className="reference-list">
              {visible.map((item) => (
                <li key={item.id}>
                  <Link
                    className="link"
                    href={`/reference/revisions/${revisionId}?context=${item.id}`}
                  >
                    {contextLabel(item)}
                  </Link>{" "}
                  <Badge>{tr(item.origin)}</Badge>
                  <span className="muted">
                    {" "}
                    {formatDateTime(locale, item.createdAt)}
                    {item.author && ` · ${item.author}`}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title={tr("noRows")} />
          )}
        </Card>
      )}
      {loaded.length > 0 && (
        <Card title={tr("applicability")} description={tr("startsHint")}>
          <div className="stack">
            {loaded.map((data) => {
              const context = visible.find((row) => row.id === data.context.id);
              if (!context) return null;
              const canApply = applyScopes.some((scope) => scopeKey(scope) === scopeKey(context));
              return (
                <section className="stack" key={context.id}>
                  <div className="industrial-toolbar">
                    <h3>{contextLabel(context)}</h3>
                    {canApply &&
                      data.revision.status === "approved" &&
                      data.revision.articleStatus === "active" && (
                        <IndustrialPanel title={tr("schedule")} locale={locale}>
                          <p>{tr("siteHint")}</p>
                          <IndustrialForm
                            operation="schedule"
                            locale={locale}
                            hidden={{ contextId: context.id }}
                            fields={[
                              {
                                name: "startsOn",
                                label: tr("starts"),
                                type: "date",
                                min: today,
                                required: true,
                              },
                              { name: "endsOn", label: tr("ends"), type: "date" },
                              {
                                name: "reason",
                                label: tr("reason"),
                                type: "textarea",
                                required: true,
                              },
                            ]}
                          />
                        </IndustrialPanel>
                      )}
                  </div>
                  {!data.applicability.length ? (
                    <EmptyState title={tr("noRows")} />
                  ) : (
                    // biome-ignore lint/a11y/noNoninteractiveTabindex: focus supports keyboard scrolling of wide tables.
                    <section className="table-wrap" tabIndex={0} aria-label={tr("applicability")}>
                      <table className="table">
                        <thead>
                          <tr>
                            <th>{tr("starts")}</th>
                            <th>{tr("ends")}</th>
                            <th>{tr("status")}</th>
                            <th>{tr("author")}</th>
                            <th>{tr("reason")}</th>
                            <th>
                              <span className="sr-only">{tr("close")}</span>
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {data.applicability.map((entry) => {
                            const ends = entry.closedOn ?? entry.endsOn;
                            const status =
                              entry.closedOn === entry.startsOn
                                ? "cancelled"
                                : ends && ends <= today
                                  ? "ended"
                                  : entry.startsOn > today
                                    ? "planned"
                                    : "applicable";
                            return (
                              <tr key={entry.id}>
                                <td>{entry.startsOn}</td>
                                <td>{ends ?? "—"}</td>
                                <td>
                                  <Badge
                                    tone={status === "applicable" ? "tone-green" : "tone-slate"}
                                  >
                                    {tr(status)}
                                  </Badge>
                                </td>
                                <td>
                                  {entry.author}
                                  <br />
                                  <span className="muted">
                                    {formatDateTime(locale, entry.createdAt)}
                                  </span>
                                </td>
                                <td>
                                  {entry.reason}
                                  {entry.closureReason && (
                                    <p className="muted">
                                      {tr("closeDate")} {entry.closedOn} ·{" "}
                                      {entry.closedByName ?? "—"} · {entry.closureReason}
                                      {entry.closedAt && (
                                        <> · {formatDateTime(locale, entry.closedAt)}</>
                                      )}
                                      {entry.endsOn && (
                                        <>
                                          {" "}
                                          · {tr("ends")} {entry.endsOn}
                                        </>
                                      )}
                                    </p>
                                  )}
                                </td>
                                <td>
                                  {canApply &&
                                    !entry.closedOn &&
                                    (!entry.endsOn || entry.endsOn > today) && (
                                      <IndustrialPanel title={tr("close")} locale={locale}>
                                        <IndustrialForm
                                          operation="close"
                                          locale={locale}
                                          hidden={{
                                            applicabilityId: entry.id,
                                            expectedEndsOn: entry.endsOn ?? "",
                                          }}
                                          fields={[
                                            {
                                              name: "closesOn",
                                              label: tr("closeDate"),
                                              type: "date",
                                              min: [entry.startsOn, today].sort()[1],
                                              required: true,
                                            },
                                            {
                                              name: "reason",
                                              label: tr("reason"),
                                              type: "textarea",
                                              required: true,
                                            },
                                          ]}
                                        />
                                      </IndustrialPanel>
                                    )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </section>
                  )}
                </section>
              );
            })}
          </div>
        </Card>
      )}
    </>
  );
}
