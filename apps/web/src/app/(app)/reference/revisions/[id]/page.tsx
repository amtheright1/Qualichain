import { productRevisions, products, users } from "@qualichain/db/schema";
import { hasPermission } from "@qualichain/domain";
import { and, eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AccessDenied, Alert, Badge, Card, EmptyState, PageHeader } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { createTranslator, getLocale, type MessageKey } from "@/lib/i18n";
import { industrialLabels } from "@/lib/industrial-reference-labels";
import { refQuery, scopeKey } from "@/lib/reference-workspace";
import {
  getIndustrialRevisionContext,
  listVisibleRevisionContexts,
} from "@/server/industrial-reference";
import { getProductRevisionWorkflow } from "@/server/product-revision-workflow";
import { listCharacteristics, listProductRevisions } from "@/server/reference-services";
import { actorHasPermission } from "@/server/services";
import { requireRequestContext } from "@/server/session";
import { ReferenceBreadcrumb } from "../../industrial-ui";
import { IndustrialUsage, ScopedSpecifications } from "./industrial-usage";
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
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const context = await requireRequestContext();
  const locale = await getLocale();
  const t = createTranslator(locale);
  const tr = industrialLabels(locale);
  const { id } = await params;
  const query = await searchParams;
  if (!UUID_PATTERN.test(id)) notFound();
  const contexts = await listVisibleRevisionContexts(context.db, context.actor, id);
  const contextId = refQuery(query.context);
  const legacy =
    context.actor.industrialAccess !== false && actorHasPermission(context.actor, "reference:read");
  if (contextId && !contexts.some((entry) => entry.id === contextId)) notFound();
  if (!legacy && !contexts.length) {
    return (
      <AccessDenied
        title={t("common.forbiddenTitle")}
        body={t("common.forbiddenBody")}
        backLabel={t("common.backToDashboard")}
      />
    );
  }
  const revision =
    legacy && !contextId ? await getProductRevisionWorkflow(context.db, context.actor, id) : null;
  if (!revision && contexts.length > 0) {
    const selected = contexts.find((entry) => entry.id === contextId) ?? contexts[0];
    if (!selected) notFound();
    const data = await getIndustrialRevisionContext(context.db, context.actor, selected.id);
    const scope = `?scope=${scopeKey(selected)}`;
    return (
      <>
        <ReferenceBreadcrumb
          locale={locale}
          items={[
            { label: tr("articles"), href: `/reference/articles${scope}` },
            {
              label: data.revision.code,
              href: `/reference/articles/${selected.productId}${scope}`,
            },
            { label: data.revision.revision },
          ]}
        />
        <PageHeader
          title={`${data.revision.designation} · ${data.revision.revision}`}
          subtitle={`${selected.siteName} · ${selected.projectName ?? tr("siteScope")}`}
        />
        <div className="stack">
          <Badge>{t(`reference.status.${data.revision.status}` as MessageKey)}</Badge>
          {data.revision.label && <p>{data.revision.label}</p>}
          <ScopedSpecifications locale={locale} data={data} />
          <IndustrialUsage
            db={context.db}
            actor={context.actor}
            revisionId={id}
            locale={locale}
            selected={data}
            contexts={contexts}
          />
        </div>
      </>
    );
  }
  if (!revision) {
    notFound();
  }
  const [[metadata], revisions, specs] = await Promise.all([
    context.db
      .select({
        previousId: productRevisions.previousRevisionId,
        reason: productRevisions.changeReason,
        created: productRevisions.createdAt,
        author: users.displayName,
        articleStatus: products.status,
      })
      .from(productRevisions)
      .innerJoin(
        products,
        and(
          eq(products.tenantId, productRevisions.tenantId),
          eq(products.id, productRevisions.productId),
        ),
      )
      .leftJoin(users, eq(users.id, productRevisions.createdBy))
      .where(
        and(eq(productRevisions.tenantId, context.actor.tenantId), eq(productRevisions.id, id)),
      ),
    listProductRevisions(context.db, context.actor, { productId: revision.productId }),
    listCharacteristics(context.db, context.actor, { productRevisionId: id }),
  ]);
  const prior = revisions.find((item) => item.id === metadata?.previousId);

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
      <ReferenceBreadcrumb
        locale={locale}
        items={[
          { label: tr("articles"), href: "/reference/articles" },
          { label: revision.productCode, href: `/reference/articles/${revision.productId}` },
          { label: revision.revision },
        ]}
      />
      <PageHeader
        eyebrow={`${revision.productCode} · ${revision.revision}`}
        title={t("workflow.title")}
        subtitle={revision.label ?? t("workflow.subtitle")}
        actions={
          <Link className="btn btn-secondary" href={`/reference/articles/${revision.productId}`}>
            {t("workflow.back")}
          </Link>
        }
      />
      {query.saved && <Alert tone="success">{tr("saved")}</Alert>}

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
          <span className="muted">
            {locale === "fr" ? "Site du rattachement historique" : "Site of the legacy assignment"}
          </span>
          <strong>{revision.siteName ?? "—"}</strong>
        </div>
      </div>
      <div className="stack">
        {metadata && (
          <Card title={t("common.revision")}>
            <dl className="detail-list">
              <div>
                <dt>{tr("author")}</dt>
                <dd>
                  {metadata.author ?? "—"} · {formatDateTime(locale, metadata.created)}
                </dd>
              </div>
              {prior && (
                <div>
                  <dt>{tr("priorRevision")}</dt>
                  <dd>
                    <Link className="link" href={`/reference/revisions/${prior.id}`}>
                      {prior.revision}
                    </Link>
                  </dd>
                </div>
              )}
              {metadata.reason && (
                <div>
                  <dt>{tr("reason")}</dt>
                  <dd>{metadata.reason}</dd>
                </div>
              )}
            </dl>
          </Card>
        )}
        <Card title={tr("specifications")}>
          {specs.length ? (
            <ul className="reference-list">
              {specs.map((spec) => (
                <li key={spec.id}>
                  <Link className="link" href={`/reference/characteristics/${spec.id}`}>
                    {spec.code} · {spec.name} · V{spec.specificationVersion}
                  </Link>{" "}
                  {spec.classCode} · {tr(spec.nature)} ·{" "}
                  {spec.acceptanceCriterion ??
                    `${spec.nominalValue ?? "—"} [${spec.lowerLimit ?? "—"} – ${spec.upperLimit ?? "—"}] ${spec.unit ?? ""}`}
                  {" · "}
                  {spec.linkCount} {tr("operations").toLowerCase()}
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title={tr("noRows")} />
          )}
        </Card>
        <IndustrialUsage
          db={context.db}
          actor={context.actor}
          revisionId={id}
          locale={locale}
          contexts={contexts}
          archived={metadata?.articleStatus === "archived"}
        />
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
