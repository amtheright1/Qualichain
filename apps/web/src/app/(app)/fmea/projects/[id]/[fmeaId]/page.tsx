import {
  attachments,
  characteristics,
  fmeaActionEvidence,
  fmeaActions,
  fmeaFunctions,
  productRevisions,
} from "@qualichain/db/schema";
import { hasPermission } from "@qualichain/domain";
import { and, eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { IndustrialRoutingDiagram } from "@/components/industrial-routing-diagram";
import { ToolReferences } from "@/components/tool-references";
import { AccessDenied, Card, EmptyState, PageHeader } from "@/components/ui";
import { createTranslator, getLocale } from "@/lib/i18n";
import { translateDynamic } from "@/lib/i18n/dictionaries";
import { assertProjectModulePermission, canUseProjectModule } from "@/server/apqp-services";
import { getCoreToolReference, listCoreToolProjectReferences } from "@/server/core-tool-reference";
import { listFmeaExports, listFmeaExportTemplates } from "@/server/fmea-export";
import {
  FMEA_STEPS,
  getFmeaRouting,
  listFmeaActionOwners,
  listFmeaActions,
  listFmeaChains,
  listFmeaLibraries,
  listFmeaLibraryItems,
  listFmeaRatingProfiles,
  listFmeaSteps,
  listFmeaStructure,
  listFmeas,
} from "@/server/fmea-services";
import { listFmeaProposals } from "@/server/fmea-workflow";
import { requireRequestContext } from "@/server/session";
import { type FieldSpec, FmeaForm } from "../../../forms";

export default async function FmeaDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; fmeaId: string }>;
  searchParams: Promise<{ step?: string }>;
}) {
  const { id, fmeaId } = await params;
  const stepParam = (await searchParams).step;
  const step = FMEA_STEPS.find((value) => String(value) === stepParam) ?? 1;
  const { db, actor } = await requireRequestContext();
  const locale = await getLocale(),
    t = createTranslator(locale);
  if (!(await canUseProjectModule(db, actor, id, "fmea:read")))
    return (
      <AccessDenied
        title={t("common.forbiddenTitle")}
        body={t("common.forbiddenBody")}
        backLabel={t("common.backToDashboard")}
      />
    );
  const project = await assertProjectModulePermission(db, actor, id, "fmea:read", true);
  const canManage = await canUseProjectModule(db, actor, id, "fmea:manage");
  if (!project) notFound();
  const document = (await listFmeas(db, actor, id)).find((row) => row.id === fmeaId);
  if (!document) notFound();
  const reference = document.productRevisionId
    ? (await listCoreToolProjectReferences(db, actor, id, "fmea")).find(
        (row) => row.revisionId === document.productRevisionId,
      )
    : undefined;
  const actionOwners = canManage ? await listFmeaActionOwners(db, actor, fmeaId) : [];
  const [
    structure,
    functions,
    chains,
    actions,
    steps,
    profiles,
    libraries,
    canonical,
    files,
    evidence,
    routing,
  ] = await Promise.all([
    listFmeaStructure(db, actor, fmeaId),
    db
      .select()
      .from(fmeaFunctions)
      .where(and(eq(fmeaFunctions.tenantId, actor.tenantId), eq(fmeaFunctions.fmeaId, fmeaId))),
    listFmeaChains(db, actor, fmeaId),
    listFmeaActions(db, actor, fmeaId, new Date().toISOString().slice(0, 10)),
    listFmeaSteps(db, actor, fmeaId),
    listFmeaRatingProfiles(db, actor, id),
    hasPermission(actor.role, "fmea:read") ? listFmeaLibraries(db, actor) : Promise.resolve([]),
    reference
      ? getCoreToolReference(db, actor, {
          module: "fmea",
          projectId: id,
          contextId: reference.contextId,
        }).then((snapshot) => snapshot.specifications)
      : document.productRevisionId
        ? db
            .select({
              id: characteristics.id,
              code: characteristics.code,
              name: characteristics.name,
            })
            .from(characteristics)
            .innerJoin(productRevisions, eq(characteristics.productRevisionId, productRevisions.id))
            .where(
              and(
                eq(characteristics.tenantId, actor.tenantId),
                eq(productRevisions.tenantId, actor.tenantId),
                eq(productRevisions.projectId, id),
                eq(characteristics.productRevisionId, document.productRevisionId),
              ),
            )
        : Promise.resolve([]),
    document.productRevisionId
      ? db
          .select({ id: attachments.id, name: attachments.originalName })
          .from(attachments)
          .where(
            and(
              eq(attachments.tenantId, actor.tenantId),
              eq(attachments.projectId, id),
              eq(attachments.productRevisionId, document.productRevisionId),
            ),
          )
      : Promise.resolve([]),
    db
      .select({
        id: fmeaActionEvidence.id,
        actionId: fmeaActionEvidence.actionId,
        attachmentId: fmeaActionEvidence.attachmentId,
      })
      .from(fmeaActionEvidence)
      .innerJoin(fmeaActions, eq(fmeaActionEvidence.actionId, fmeaActions.id))
      .where(
        and(
          eq(fmeaActionEvidence.tenantId, actor.tenantId),
          eq(fmeaActions.tenantId, actor.tenantId),
          eq(fmeaActions.fmeaId, fmeaId),
        ),
      ),
    step === 2 ? getFmeaRouting(db, actor, fmeaId) : null,
  ]);
  const libraryItems = (
    await Promise.all(
      libraries
        .filter((lib) => !lib.processFamily || lib.processFamily === document.processFamily)
        .map((lib) => listFmeaLibraryItems(db, actor, lib.id)),
    )
  ).flat();
  const profile = profiles.find((row) => row.id === document.ratingProfileId);
  const [proposals, exports, templates] = await Promise.all([
    listFmeaProposals(db, actor, fmeaId),
    listFmeaExports(db, actor, fmeaId),
    listFmeaExportTemplates(db, actor, fmeaId),
  ]);
  const editable = canManage && document.status !== "approved" && document.status !== "archived";
  const hidden = { projectId: id, fmeaId };
  const option = (rows: { id: string; name?: string; text?: string; code?: string }[]) =>
    rows.map((row) => ({
      id: row.id,
      label: row.code ? `${row.code} — ${row.name}` : (row.name ?? row.text ?? row.id),
    }));
  const modeRows = chains.flatMap((chain) => chain.modes);
  const causeRows = modeRows.flatMap((mode) => mode.causes);
  const opts = (type: "cause" | "failure_mode") =>
    option(
      libraryItems
        .filter((item) => item.itemType === type)
        .map((item) => ({ id: item.id, text: item.text })),
    );
  const rating = (name: string, label: string): FieldSpec => ({
    name,
    label,
    type: "number",
    min: profile?.scaleMin ?? 1,
    max: profile?.scaleMax ?? 10,
    required: true,
  });
  const form = (kind: string, fields: FieldSpec[]) =>
    editable ? (
      <FmeaForm
        kind={kind}
        hidden={hidden}
        fields={fields}
        locale={locale}
        label={t("common.create")}
      />
    ) : null;
  return (
    <>
      <ToolReferences module="fmea" projectId={id} revisionId={document.productRevisionId} />
      <PageHeader
        eyebrow={`${project.code} / ${document.code}`}
        title={document.name}
        subtitle={`${document.type.toUpperCase()} · ${translateDynamic(locale, `fmea.${document.status}`)} · ${t("fmea.profile")}: ${profile?.code ?? t("fmea.none")}`}
        actions={
          <Link href={`/fmea/projects/${id}`} className="btn btn-secondary">
            {t("fmea.back")}
          </Link>
        }
      />
      <nav className="page-actions" aria-label={t("fmea.steps")}>
        {FMEA_STEPS.map((value) => (
          <Link
            key={value}
            href={`?step=${value}`}
            className={`btn ${value === step ? "btn-primary" : "btn-secondary"}`}
            aria-current={value === step ? "step" : undefined}
          >
            {value}. {t(`fmea.step${value}`)}
          </Link>
        ))}
      </nav>
      <p>
        {t("fmea.navigationOnly")} {profile?.isDemo ? t("fmea.demo") : ""}
      </p>
      {step === 1 ? (
        <Card title={t("fmea.step1")}>
          <p>
            {t("fmea.scope")}: {project.code} · {document.productRevisionId ?? t("fmea.none")}
          </p>
          <p>{t("fmea.profileHelp")}</p>
        </Card>
      ) : null}
      {step === 2 ? (
        <Card title={t("fmea.step2")}>
          {routing && (
            <IndustrialRoutingDiagram
              locale={locale}
              operations={routing.operations}
              edges={routing.edges}
              editable={false}
              version={{ routingVersionId: routing.id, expectedLock: "0" }}
            />
          )}
          <ul className="reference-list">
            {structure.map((node) => {
              const operation = routing?.operations.find(
                (row) => row.id === node.routingOperationId,
              );
              const elements =
                routing?.elements.filter((row) => row.stepId === node.processStepId) ?? [];
              return (
                <li key={node.id}>
                  {operation ? `${operation.code} · ${operation.name}` : node.name}
                  {node.currentStepCode ? ` · ${node.currentStepCode} ${node.currentStepName}` : ""}
                  {elements.length > 0 && (
                    <ul>
                      {elements.map((element) => (
                        <li key={element.id}>
                          {element.category} · {element.name}
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
          {!structure.length ? <EmptyState title={t("fmea.empty")} /> : null}
          {form("node", [
            { name: "name", label: t("fmea.name"), required: true },
            {
              name: "parentId",
              label: t("fmea.parent"),
              type: "select",
              options: option(structure),
            },
            {
              name: "processStepId",
              label: t("fmea.processStep"),
              type: "select",
              options: option(steps),
            },
          ])}
        </Card>
      ) : null}
      {step === 3 ? (
        <Card title={t("fmea.step3")}>
          {functions.map((fn) => (
            <p key={fn.id}>
              {fn.functionText} {fn.requirement ? `— ${fn.requirement}` : ""}
            </p>
          ))}
          {form("function", [
            {
              name: "structureNodeId",
              label: t("fmea.structure"),
              type: "select",
              required: true,
              options: option(structure),
            },
            { name: "functionText", label: t("fmea.function"), required: true },
            { name: "requirement", label: t("fmea.requirement") },
          ])}
        </Card>
      ) : null}
      {step === 4 ? (
        <Card title={t("fmea.step4")}>
          {chains.map((chain) => (
            <div key={chain.id}>
              <h3>
                {chain.effect} · S {chain.severity}
              </h3>
              {chain.modes.map((mode) => (
                <div key={mode.id}>
                  <p>
                    {t("fmea.mode")}: {mode.modeText}
                  </p>
                  {mode.causes.map((cause) => (
                    <p key={cause.id}>
                      {t("fmea.cause")}: {cause.causeText} · S/O/D {cause.severity}/
                      {cause.occurrence}/{cause.detection}
                      {profile?.showRpn !== false && (
                        <> · RPN {cause.rating?.rpn ?? t("fmea.none")}</>
                      )}{" "}
                      · AP {cause.rating?.actionPriority ?? t("fmea.unconfigured")}
                      {cause.characteristicId
                        ? ` · ${t("fmea.characteristic")}: ${canonical.find((c) => c.id === cause.characteristicId)?.code ?? cause.characteristicId}`
                        : ""}
                    </p>
                  ))}
                </div>
              ))}
            </div>
          ))}
          {profile ? (
            <>
              {form("chain", [
                {
                  name: "functionId",
                  label: t("fmea.function"),
                  type: "select",
                  required: true,
                  options: functions.map((fn) => ({ id: fn.id, label: fn.functionText })),
                },
                { name: "effect", label: t("fmea.effect"), required: true },
                rating("severity", "S"),
              ])}
              {form("mode", [
                {
                  name: "chainId",
                  label: t("fmea.effect"),
                  type: "select",
                  required: true,
                  options: chains.map((chain) => ({ id: chain.id, label: chain.effect })),
                },
                { name: "text", label: t("fmea.mode") },
                {
                  name: "libraryItemId",
                  label: t("fmea.libraryItem"),
                  type: "select",
                  options: opts("failure_mode"),
                },
              ])}
              {form("cause", [
                {
                  name: "modeId",
                  label: t("fmea.mode"),
                  type: "select",
                  required: true,
                  options: modeRows.map((mode) => ({ id: mode.id, label: mode.modeText })),
                },
                { name: "text", label: t("fmea.cause") },
                {
                  name: "libraryItemId",
                  label: t("fmea.libraryItem"),
                  type: "select",
                  options: opts("cause"),
                },
                {
                  name: "characteristicId",
                  label: t("fmea.characteristic"),
                  type: "select",
                  options: canonical.map((c) => ({ id: c.id, label: `${c.code} — ${c.name}` })),
                },
                {
                  name: "stepId",
                  label: t("fmea.processStep"),
                  type: "select",
                  options: option(steps),
                },
                rating("occurrence", "O"),
                rating("detection", "D"),
              ])}
            </>
          ) : (
            <p>{t("fmea.profileRequired")}</p>
          )}
        </Card>
      ) : null}
      {step === 5 ? (
        <Card title={t("fmea.step5")}>
          {actions.map((action) => (
            <p key={action.id}>
              {action.description} · {action.dueDate}
              {action.overdue ? ` · ${t("fmea.overdue")}` : ""} ·{" "}
              {translateDynamic(locale, `fmea.${action.status}`)}
              {evidence
                .filter((entry) => entry.actionId === action.id)
                .map((entry) => (
                  <span key={entry.id}>
                    {" "}
                    · {t("fmea.evidence")}:{" "}
                    {files.find((file) => file.id === entry.attachmentId)?.name ??
                      entry.attachmentId}
                  </span>
                ))}
            </p>
          ))}
          {form("action", [
            {
              name: "causeId",
              label: t("fmea.cause"),
              type: "select",
              required: true,
              options: causeRows.map((cause) => ({ id: cause.id, label: cause.causeText })),
            },
            { name: "description", label: t("fmea.action"), required: true },
            {
              name: "actionType",
              label: t("fmea.type"),
              type: "select",
              required: true,
              options: ["prevention", "detection", "both"].map((value) => ({
                id: value,
                label: translateDynamic(locale, `fmea.${value}`),
              })),
            },
            {
              name: "ownerUserId",
              label: t("fmea.owner"),
              type: "select",
              required: true,
              options: actionOwners,
            },
            { name: "dueDate", label: t("fmea.due"), type: "date", required: true },
          ])}
          {editable ? (
            <FmeaForm
              kind="status"
              hidden={hidden}
              fields={[
                {
                  name: "actionId",
                  label: t("fmea.action"),
                  type: "select",
                  required: true,
                  options: actions.map((action) => ({ id: action.id, label: action.description })),
                },
                {
                  name: "status",
                  label: t("fmea.status"),
                  type: "select",
                  required: true,
                  options: ["open", "in_progress", "completed", "cancelled"].map((value) => ({
                    id: value,
                    label: translateDynamic(locale, `fmea.${value}`),
                  })),
                },
              ]}
              locale={locale}
              label={t("common.save")}
            />
          ) : null}
          {editable && files.length ? (
            <FmeaForm
              kind="evidence"
              hidden={hidden}
              fields={[
                {
                  name: "actionId",
                  label: t("fmea.action"),
                  type: "select",
                  required: true,
                  options: actions.map((action) => ({ id: action.id, label: action.description })),
                },
                {
                  name: "attachmentId",
                  label: t("fmea.evidence"),
                  type: "select",
                  required: true,
                  options: files.map((file) => ({ id: file.id, label: file.name })),
                },
                { name: "description", label: t("fmea.comment") },
              ]}
              locale={locale}
              label={t("common.save")}
            />
          ) : null}
        </Card>
      ) : null}
      {step === 6 ? (
        <Card title={t("fmea.step6")}>
          <p>{t("fmea.rerateHelp")}</p>
          {actions.map((action) => (
            <p key={action.id}>
              {action.description} · {translateDynamic(locale, `fmea.${action.status}`)}
            </p>
          ))}
          {editable && profile ? (
            <FmeaForm
              kind="rate"
              hidden={hidden}
              fields={[
                {
                  name: "causeId",
                  label: t("fmea.cause"),
                  type: "select",
                  required: true,
                  options: causeRows.map((cause) => ({ id: cause.id, label: cause.causeText })),
                },
                rating("occurrence", "O"),
                rating("detection", "D"),
                {
                  name: "actionId",
                  label: t("fmea.action"),
                  type: "select",
                  options: actions.map((action) => ({ id: action.id, label: action.description })),
                },
                { name: "comment", label: t("fmea.comment"), required: true },
              ]}
              locale={locale}
              label={t("common.save")}
            />
          ) : null}
        </Card>
      ) : null}
      {step === 7 ? (
        <Card title={t("fmea.step7")}>
          <p>{t("fmea.step7Help")}</p>
          <p>
            {t("fmea.status")}: {translateDynamic(locale, `fmea.${document.status}`)} ·{" "}
            {t("fmea.action")}: {actions.length}
          </p>
          <Link href="/fmea/catalog">{t("fmea.catalog")}</Link>
          {(document.status === "draft" || document.status === "in_progress") && editable ? (
            <FmeaForm
              review
              kind="transition"
              hidden={{ ...hidden, action: "submitted" }}
              locale={locale}
              label={t("fmea.submitReview")}
              fields={[{ name: "comment", label: t("fmea.comment"), required: true }]}
            />
          ) : null}
          {document.status === "in_review" && actor.role === "quality_engineer" ? (
            <>
              <FmeaForm
                review
                kind="transition"
                hidden={{ ...hidden, action: "approved", confirmed: "yes" }}
                locale={locale}
                label={t("fmea.approve")}
                fields={[{ name: "comment", label: t("fmea.comment"), required: true }]}
              />
              <FmeaForm
                review
                kind="transition"
                hidden={{ ...hidden, action: "changes_requested" }}
                locale={locale}
                label={t("fmea.requestChanges")}
                fields={[{ name: "comment", label: t("fmea.comment"), required: true }]}
              />
            </>
          ) : null}
        </Card>
      ) : null}
      {step === 7 && document.status === "approved" ? (
        <>
          <Card title={t("fmea.exports")} description={t("fmea.exportHelp")}>
            <FmeaForm
              review
              kind="export"
              hidden={hidden}
              locale={locale}
              label={t("fmea.generateExport")}
              fields={[
                {
                  name: "templateId",
                  label: t("fmea.template"),
                  type: "select",
                  required: true,
                  options: templates.map((template) => ({
                    id: template.id,
                    label: `${template.code} v${template.version} — ${t("fmea.demo")}`,
                  })),
                },
              ]}
            />
            {exports.map((job) => (
              <p key={job.id}>
                <a href={`/api/fmea/exports/${job.id}`}>
                  {job.code} v{job.version} · {job.format.toUpperCase()}
                </a>
                {" · "}
                {job.sha256}
              </p>
            ))}
          </Card>
          <Card title={t("fmea.proposals")} description={t("fmea.proposalHelp")}>
            {proposals.map(({ proposal, nc }) => (
              <div key={proposal.id}>
                <h3>
                  {nc.externalReference} · {translateDynamic(locale, `fmea.${nc.kind}`)} ·{" "}
                  {translateDynamic(locale, `fmea.${proposal.status}`)}
                </h3>
                <p>{nc.description}</p>
                <p>
                  {t("fmea.oldEffect")}: {proposal.oldEffect}
                </p>
                <p>
                  {t("fmea.newEffect")}: {proposal.proposedEffect}
                </p>
                <p>
                  {t("fmea.comment")}: {proposal.rationale}
                </p>
                {proposal.newFmeaId ? (
                  <Link href={`/fmea/projects/${id}/${proposal.newFmeaId}`}>
                    {t("fmea.draftRevision")}
                  </Link>
                ) : null}
                {proposal.status === "pending" &&
                actor.role === "quality_engineer" &&
                proposal.createdByUserId !== actor.userId ? (
                  <>
                    <FmeaForm
                      review
                      kind="review"
                      hidden={{
                        ...hidden,
                        proposalId: proposal.id,
                        decision: "accepted",
                      }}
                      locale={locale}
                      label={t("fmea.acceptProposal")}
                      fields={[{ name: "comment", label: t("fmea.comment"), required: true }]}
                    />
                    <FmeaForm
                      review
                      kind="review"
                      hidden={{
                        ...hidden,
                        proposalId: proposal.id,
                        decision: "rejected",
                      }}
                      locale={locale}
                      label={t("fmea.rejectProposal")}
                      fields={[{ name: "comment", label: t("fmea.comment"), required: true }]}
                    />
                  </>
                ) : null}
              </div>
            ))}
            {editable ? null : canManage ? (
              <FmeaForm
                review
                kind="proposal"
                hidden={hidden}
                locale={locale}
                label={t("fmea.createProposal")}
                fields={[
                  {
                    name: "sourceKind",
                    label: t("fmea.type"),
                    type: "select",
                    required: true,
                    options: [
                      { id: "nonconformity", label: t("fmea.nonconformity") },
                      { id: "claim", label: t("fmea.claim") },
                    ],
                  },
                  { name: "externalReference", label: t("fmea.externalReference"), required: true },
                  {
                    name: "description",
                    label: t("fmea.description"),
                    type: "textarea",
                    required: true,
                  },
                  {
                    name: "chainId",
                    label: t("fmea.effect"),
                    type: "select",
                    required: true,
                    options: chains.map((chain) => ({ id: chain.id, label: chain.effect })),
                  },
                  { name: "proposedEffect", label: t("fmea.newEffect"), required: true },
                  { name: "rationale", label: t("fmea.comment"), required: true },
                ]}
              />
            ) : null}
          </Card>
        </>
      ) : null}
    </>
  );
}
