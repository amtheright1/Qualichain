import { hasPermission } from "@qualichain/domain";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AccessDenied, Alert, Badge, Card, EmptyState, PageHeader } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { createTranslator, getLocale, type MessageKey } from "@/lib/i18n";
import { getProductRevisionWorkflow } from "@/server/product-revision-workflow";
import { requireRequestContext } from "@/server/session";
import {
  ReviewRevisionForms,
  SubmitRevisionForm,
  UpdateRevisionDraftForm,
  WithdrawRevisionForm,
} from "./workflow-forms";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STATUS_TONES: Record<string, string> = {
  draft: "tone-slate",
  in_review: "tone-amber",
  approved: "tone-green",
  superseded: "tone-indigo",
  withdrawn: "tone-slate",
};

export default async function ProductRevisionWorkflowPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const context = await requireRequestContext();
  const locale = await getLocale();
  const t = createTranslator(locale);
  const { id } = await params;

  if (!hasPermission(context.actor.role, "reference:read")) {
    return (
      <AccessDenied
        title={t("common.forbiddenTitle")}
        body={t("common.forbiddenBody")}
        backLabel={t("common.backToDashboard")}
      />
    );
  }
  if (!UUID_PATTERN.test(id)) {
    notFound();
  }

  const revision = await getProductRevisionWorkflow(context.db, context.actor, id);
  if (!revision) {
    notFound();
  }

  const latestSubmission = [...revision.events]
    .reverse()
    .find((event) => event.action === "submitted");
  const canSubmit = hasPermission(context.actor.role, "workflow:submit");
  const canReview =
    hasPermission(context.actor.role, "workflow:review") &&
    latestSubmission?.actorUserId !== context.actor.userId;
  const canWithdraw = canSubmit && (revision.status === "draft" || revision.status === "in_review");
  const canRequestReview = canSubmit && revision.status === "draft";
  const canReviewNow = canReview && revision.status === "in_review";
  const hasImpact =
    revision.impact.processes.length > 0 ||
    revision.impact.processSteps.length > 0 ||
    revision.impact.workElements.length > 0 ||
    revision.impact.characteristics.length > 0;

  return (
    <>
      <PageHeader
        eyebrow={`${revision.productCode} · ${revision.revision}`}
        title={t("workflow.title")}
        subtitle={revision.label ?? t("workflow.subtitle")}
        actions={
          <Link className="btn btn-secondary" href="/reference">
            {t("workflow.back")}
          </Link>
        }
      />

      <div className="workflow-summary">
        <div>
          <span className="muted">{t("common.product")}</span>
          <strong>
            {revision.productCode} · {revision.productName}
          </strong>
        </div>
        <div>
          <span className="muted">{t("common.revision")}</span>
          <strong>{revision.revision}</strong>
        </div>
        <div>
          <span className="muted">{t("workflow.status")}</span>
          <Badge tone={STATUS_TONES[revision.status] ?? "tone-slate"}>
            {t(`reference.status.${revision.status}` as MessageKey)}
          </Badge>
        </div>
        <div>
          <span className="muted">{t("common.site")}</span>
          <strong>{revision.siteName ?? "—"}</strong>
        </div>
      </div>

      <div className="split workflow-layout">
        <div className="stack">
          <Card title={t("workflow.impact.title")} description={t("workflow.impact.body")}>
            {!hasImpact ? (
              <EmptyState title={t("workflow.impact.empty")} />
            ) : (
              <div className="workflow-impact">
                <section>
                  <h3>{t("workflow.impact.processes")}</h3>
                  {revision.impact.processes.length === 0 ? (
                    <p className="muted">0</p>
                  ) : (
                    <ul>
                      {revision.impact.processes.map((item) => (
                        <li key={item.id}>
                          <code>{item.code}</code> · {item.name}
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
                <section>
                  <h3>{t("workflow.impact.steps")}</h3>
                  <ul>
                    {revision.impact.processSteps.map((item) => (
                      <li key={item.id}>
                        {item.sequence} · <code>{item.code}</code> · {item.name}
                      </li>
                    ))}
                  </ul>
                </section>
                <section>
                  <h3>{t("workflow.impact.workElements")}</h3>
                  <ul>
                    {revision.impact.workElements.map((item) => (
                      <li key={item.id}>
                        <Badge>{item.categoryCode}</Badge> {item.name}
                      </li>
                    ))}
                  </ul>
                </section>
                <section>
                  <h3>{t("workflow.impact.characteristics")}</h3>
                  <ul>
                    {revision.impact.characteristics.map((item) => (
                      <li key={item.id}>
                        <Link className="link" href={`/reference/characteristics/${item.id}`}>
                          <code>{item.code}</code> · {item.name}
                        </Link>
                      </li>
                    ))}
                  </ul>
                  <p className="muted">
                    {t("workflow.impact.links")}: {revision.impact.characteristicLinks}
                  </p>
                </section>
              </div>
            )}
            <Alert tone="info">{t("workflow.downstreamPending")}</Alert>
          </Card>

          <Card title={t("workflow.history.title")}>
            {revision.events.length === 0 ? (
              <EmptyState title={t("workflow.history.empty")} />
            ) : (
              <ol className="workflow-history">
                {revision.events.map((event) => (
                  <li key={event.id}>
                    <div className="workflow-history-head">
                      <strong>{t(`workflow.event.${event.action}` as MessageKey)}</strong>
                      <time dateTime={event.occurredAt.toISOString()}>
                        {formatDateTime(locale, event.occurredAt)}
                      </time>
                    </div>
                    <p>{event.comment}</p>
                    <span className="muted">
                      {event.actorName} · {t(`role.${event.actorRole}` as MessageKey)}
                    </span>
                    {event.signatureIntent ? (
                      <p className="muted">{t("workflow.approvalIntent")}</p>
                    ) : null}
                  </li>
                ))}
              </ol>
            )}
          </Card>
        </div>

        <aside className="stack">
          {canSubmit && revision.status === "draft" ? (
            <Card title={t("workflow.editDraft")}>
              <UpdateRevisionDraftForm
                productRevisionId={revision.id}
                currentLabel={revision.label}
                locale={locale}
              />
            </Card>
          ) : null}
          {canRequestReview ? (
            <Card title={t("workflow.actions.title")}>
              <SubmitRevisionForm productRevisionId={revision.id} locale={locale} />
            </Card>
          ) : null}
          {canReviewNow ? (
            <Card title={t("workflow.review.title")}>
              <ReviewRevisionForms productRevisionId={revision.id} locale={locale} />
            </Card>
          ) : null}
          {canWithdraw ? (
            <Card title={t("workflow.withdraw")}>
              <WithdrawRevisionForm productRevisionId={revision.id} locale={locale} />
            </Card>
          ) : null}
          {revision.status === "in_review" &&
          latestSubmission?.actorUserId === context.actor.userId ? (
            <Alert tone="info">{t("workflow.waitingForReviewer")}</Alert>
          ) : null}
          {revision.status === "approved" ? (
            <Alert tone="success">{t("workflow.approvedLocked")}</Alert>
          ) : null}
        </aside>
      </div>
    </>
  );
}
