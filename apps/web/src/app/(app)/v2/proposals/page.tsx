import { fmeas, ppapSubmissions, v2AiSuggestions, v2PpapChangeEvents } from "@qualichain/db/schema";
import { hasPermission } from "@qualichain/domain";
import { and, desc, eq, inArray } from "drizzle-orm";
import Link from "next/link";
import { AccessDenied, Alert, Card, EmptyState, PageHeader } from "@/components/ui";
import { createTranslator, getLocale, translateDynamic } from "@/lib/i18n";
import { listApqpProjects } from "@/server/apqp-services";
import { requireRequestContext } from "@/server/session";
import { listPpapTriggerRules } from "@/server/v2-proposal-services";
import { V2Form } from "./form";

export default async function V2ProposalsPage() {
  const { db, actor } = await requireRequestContext();
  const locale = await getLocale(),
    t = createTranslator(locale);
  const canFmea = hasPermission(actor.role, "fmea:read");
  const canPpap = hasPermission(actor.role, "ppap:read");
  if (!canFmea && !canPpap)
    return (
      <AccessDenied
        title={t("common.forbiddenTitle")}
        body={t("common.forbiddenBody")}
        backLabel={t("common.backToDashboard")}
      />
    );
  const projects = await listApqpProjects(db, actor);
  const ids = projects.map((project) => project.id);
  const documents =
    canFmea && ids.length
      ? await db
          .select({
            id: fmeas.id,
            code: fmeas.code,
            version: fmeas.version,
          })
          .from(fmeas)
          .where(and(eq(fmeas.tenantId, actor.tenantId), inArray(fmeas.projectId, ids)))
      : [];
  const submissions =
    canPpap && ids.length
      ? await db
          .select({
            id: ppapSubmissions.id,
            code: ppapSubmissions.code,
            status: ppapSubmissions.status,
          })
          .from(ppapSubmissions)
          .where(
            and(
              eq(ppapSubmissions.tenantId, actor.tenantId),
              inArray(ppapSubmissions.projectId, ids),
            ),
          )
      : [];
  const suggestions =
    canFmea && ids.length
      ? await db
          .select()
          .from(v2AiSuggestions)
          .where(
            and(
              eq(v2AiSuggestions.tenantId, actor.tenantId),
              inArray(v2AiSuggestions.projectId, ids),
            ),
          )
          .orderBy(desc(v2AiSuggestions.createdAt))
      : [];
  const events =
    canPpap && ids.length
      ? await db
          .select()
          .from(v2PpapChangeEvents)
          .where(
            and(
              eq(v2PpapChangeEvents.tenantId, actor.tenantId),
              inArray(v2PpapChangeEvents.projectId, ids),
            ),
          )
          .orderBy(desc(v2PpapChangeEvents.createdAt))
      : [];
  const rules = canPpap ? await listPpapTriggerRules(db, actor) : [];
  const latest = new Map(rules.map((rule) => [rule.kind, rule]));
  // Rules are ordered latest first, so retain the first version of each kind.
  for (const rule of rules) {
    if (!latest.has(rule.kind) || (latest.get(rule.kind)?.version ?? 0) < rule.version)
      latest.set(rule.kind, rule);
  }
  const kinds = (["process", "site", "supplier"] as const).map((kind) => ({
    value: kind,
    label: t(`v2.kind.${kind}`),
  }));
  const decisions = (["accepted", "rejected"] as const).map((decision) => ({
    value: decision,
    label: t(`v2.status.${decision}`),
  }));
  const canFmeaManage = hasPermission(actor.role, "fmea:manage");
  const canPpapManage = hasPermission(actor.role, "ppap:manage");
  return (
    <>
      <PageHeader
        eyebrow="V2"
        title={t("v2.title")}
        subtitle={t("v2.subtitle")}
        actions={
          <Link className="btn btn-secondary" href="/dashboard">
            {t("common.backToDashboard")}
          </Link>
        }
      />
      <Alert tone="warning">{t("v2.warning")}</Alert>
      {canFmea ? (
        <Card title={t("v2.aiTitle")} description={t("v2.aiHelp")}>
          {canFmeaManage && documents.length ? (
            <V2Form
              operation="ai_create"
              locale={locale}
              label={t("v2.propose")}
              fields={[
                {
                  name: "fmeaId",
                  label: t("v2.fmea"),
                  required: true,
                  options: documents.map((document) => ({
                    value: document.id,
                    label: `${document.code} v${document.version}`,
                  })),
                },
              ]}
            />
          ) : null}
          {suggestions.length ? (
            suggestions.map((suggestion) => (
              <div key={suggestion.id}>
                <p>
                  <strong>{documents.find((doc) => doc.id === suggestion.fmeaId)?.code}</strong>
                  {" — "}
                  {t(`v2.status.${suggestion.status}`)}
                </p>
                <p>{suggestion.proposal}</p>
                <p className="muted">
                  {suggestion.adapter} · {suggestion.reviewReason ?? t("v2.pending")}
                </p>
                {suggestion.status === "draft" &&
                canFmeaManage &&
                suggestion.createdByUserId !== actor.userId ? (
                  <V2Form
                    operation="ai_review"
                    hidden={{ proposalId: suggestion.id }}
                    locale={locale}
                    label={t("v2.review")}
                    fields={[
                      {
                        name: "decision",
                        label: t("v2.decision"),
                        required: true,
                        options: decisions,
                      },
                      { name: "reason", label: t("v2.reason"), required: true },
                    ]}
                  />
                ) : null}
              </div>
            ))
          ) : (
            <EmptyState title={t("v2.empty")} />
          )}
        </Card>
      ) : null}
      {canPpap ? (
        <>
          <Card title={t("v2.rules")} description={t("v2.rulesHelp")}>
            {kinds.map(({ value, label }) => (
              <p key={value}>
                {label} :{" "}
                {latest.get(value)
                  ? `${latest.get(value)?.enabled ? t("v2.enabled") : t("v2.disabled")} · v${latest.get(value)?.version}`
                  : t("v2.unconfigured")}
              </p>
            ))}
            {actor.role === "admin_client" && actor.siteId === null ? (
              <V2Form
                operation="rule"
                locale={locale}
                label={t("v2.configure")}
                fields={[
                  { name: "kind", label: t("v2.kind"), required: true, options: kinds },
                  {
                    name: "enabled",
                    label: t("v2.active"),
                    required: true,
                    options: [
                      { value: "true", label: t("v2.enabled") },
                      { value: "false", label: t("v2.disabled") },
                    ],
                  },
                  { name: "provenance", label: t("v2.provenance"), required: true },
                ]}
              />
            ) : null}
          </Card>
          <Card title={t("v2.ppapTitle")} description={t("v2.ppapHelp")}>
            {canPpapManage && submissions.some((row) => row.status === "psw_signed") ? (
              <V2Form
                operation="ppap_report"
                locale={locale}
                label={t("v2.report")}
                fields={[
                  {
                    name: "submissionId",
                    label: t("v2.source"),
                    required: true,
                    options: submissions
                      .filter((row) => row.status === "psw_signed")
                      .map((row) => ({
                        value: row.id,
                        label: row.code,
                      })),
                  },
                  { name: "kind", label: t("v2.kind"), required: true, options: kinds },
                  { name: "description", label: t("v2.description"), required: true },
                ]}
              />
            ) : null}
            {events.length ? (
              events.map((event) => (
                <div key={event.id}>
                  <p>
                    <strong>
                      {submissions.find((row) => row.id === event.sourceSubmissionId)?.code}
                    </strong>
                    {" — "}
                    {translateDynamic(locale, `v2.kind.${event.kind}`)}
                    {" — "}
                    {translateDynamic(locale, `v2.status.${event.status}`)}
                  </p>
                  <p>{event.description}</p>
                  {event.reviewReason ? <p className="muted">{event.reviewReason}</p> : null}
                  {event.status === "draft" &&
                  canPpapManage &&
                  event.createdByUserId !== actor.userId ? (
                    <V2Form
                      operation="ppap_review"
                      hidden={{ proposalId: event.id }}
                      locale={locale}
                      label={t("v2.review")}
                      fields={[
                        {
                          name: "decision",
                          label: t("v2.decision"),
                          required: true,
                          options: decisions,
                        },
                        { name: "reason", label: t("v2.reason"), required: true },
                      ]}
                    />
                  ) : null}
                </div>
              ))
            ) : (
              <EmptyState title={t("v2.empty")} />
            )}
          </Card>
        </>
      ) : null}
    </>
  );
}
