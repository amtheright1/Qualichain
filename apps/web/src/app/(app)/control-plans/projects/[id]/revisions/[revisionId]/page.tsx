import { randomUUID } from "node:crypto";
import {
  characteristics,
  controlPlanCriterionChecks,
  fmeaWorkflowEvents,
  processSteps,
} from "@qualichain/db/schema";
import { and, asc, eq, inArray } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SpcForm } from "@/app/(app)/spc/spc-form";
import { ToolReferences } from "@/components/tool-references";
import { AccessDenied, Card, EmptyState, PageHeader } from "@/components/ui";
import { createTranslator, getLocale } from "@/lib/i18n";
import { translateDynamic } from "@/lib/i18n/dictionaries";
import { canUseProjectModule } from "@/server/apqp-services";
import {
  analyzeControlPlanImpact,
  getControlPlanRevision,
  getDraftControlPlanWorkstations,
  listControlPlanIssues,
  listControlPlanVerificationOptions,
  listPlanExitCriteria,
  planReviewState,
} from "@/server/control-plan-services";
import { getFmeaRouting, listFmeas } from "@/server/fmea-services";
import { requireRequestContext } from "@/server/session";
import { PlanForm } from "../../../../plan-form";

export default async function ControlPlanRevisionPage({
  params,
}: {
  params: Promise<{ id: string; revisionId: string }>;
}) {
  const { id, revisionId } = await params;
  const { db, actor } = await requireRequestContext();
  const locale = await getLocale(),
    t = createTranslator(locale);
  if (!(await canUseProjectModule(db, actor, id, "control_plan:read")))
    return (
      <AccessDenied
        title={t("common.forbiddenTitle")}
        body={t("common.forbiddenBody")}
        backLabel={t("common.backToDashboard")}
      />
    );
  const detail = await getControlPlanRevision(db, actor, revisionId);
  if (detail.plan.projectId !== id) notFound();
  const [issues, criteria, checks, fmeas, approvals, canonical, steps, routing] = await Promise.all(
    [
      listControlPlanIssues(db, actor, revisionId),
      listPlanExitCriteria(db, actor, revisionId),
      db
        .select()
        .from(controlPlanCriterionChecks)
        .where(
          and(
            eq(controlPlanCriterionChecks.tenantId, actor.tenantId),
            eq(controlPlanCriterionChecks.revisionId, revisionId),
          ),
        )
        .orderBy(asc(controlPlanCriterionChecks.occurredAt), asc(controlPlanCriterionChecks.id)),
      listFmeas(db, actor, id),
      db
        .select({ fmeaId: fmeaWorkflowEvents.fmeaId })
        .from(fmeaWorkflowEvents)
        .where(
          and(
            eq(fmeaWorkflowEvents.tenantId, actor.tenantId),
            eq(fmeaWorkflowEvents.action, "approved"),
          ),
        ),
      detail.lines.some((line) => line.characteristicId)
        ? db
            .select({
              id: characteristics.id,
              code: characteristics.code,
              name: characteristics.name,
            })
            .from(characteristics)
            .where(
              and(
                eq(characteristics.tenantId, actor.tenantId),
                inArray(
                  characteristics.id,
                  detail.lines.flatMap((line) =>
                    line.characteristicId ? [line.characteristicId] : [],
                  ),
                ),
              ),
            )
        : Promise.resolve([]),
      detail.lines.some((line) => line.processStepId)
        ? db
            .select({ id: processSteps.id, code: processSteps.code, name: processSteps.name })
            .from(processSteps)
            .where(
              and(
                eq(processSteps.tenantId, actor.tenantId),
                inArray(
                  processSteps.id,
                  detail.lines.flatMap((line) => (line.processStepId ? [line.processStepId] : [])),
                ),
              ),
            )
        : Promise.resolve([]),
      detail.lines.some((line) => line.routingOperationId)
        ? getFmeaRouting(db, actor, detail.revision.sourceFmeaId)
        : null,
    ],
  );
  const source = fmeas.find((item) => item.id === detail.revision.sourceFmeaId);
  const family = source?.parentFmeaId ?? source?.id;
  const approvedIds = new Set(approvals.map((item) => item.fmeaId));
  const candidates = fmeas.filter(
    (item) =>
      item.type === "pfmea" &&
      item.status === "approved" &&
      approvedIds.has(item.id) &&
      (item.parentFmeaId ?? item.id) === family &&
      item.version > (source?.version ?? 0),
  );
  const impacts = await Promise.all(
    candidates.map(async (candidate) => ({
      candidate,
      impact: (await analyzeControlPlanImpact(db, actor, candidate.id)).find(
        (item) => item.revisionId === revisionId,
      ),
    })),
  );
  const editable =
    detail.revision.status === "draft" &&
    (await canUseProjectModule(db, actor, id, "control_plan:manage"));
  const { stations } = await getDraftControlPlanWorkstations(db, actor, revisionId);
  const verification = editable
    ? await listControlPlanVerificationOptions(db, actor, revisionId)
    : { instruments: [], workstations: [] };
  const latestChecks = new Map(checks.map((check) => [check.criterionId, check]));
  const base = { projectId: id, revisionId };
  const review = await planReviewState(db, actor, revisionId);
  const restrictedPpk =
    issues.some((issue) => issue.code === "ppk_unavailable") &&
    !(await canUseProjectModule(db, actor, id, "quality:read"));
  const canMeasure =
    detail.revision.status === "draft" &&
    (await canUseProjectModule(db, actor, id, "quality:measure"));
  const canCalculate =
    detail.revision.status === "draft" &&
    (await canUseProjectModule(db, actor, id, "quality:capability"));
  const fr = locale === "fr";
  const labels: Record<string, string> = {
    submitted: fr ? "Soumettre" : "Submit",
    accepted: fr ? "Accepter la revue web" : "Accept web review",
    rejected: fr ? "Demander des corrections" : "Request changes",
  };
  const nextPhase = detail.phase?.sequence !== 4;
  return (
    <>
      <ToolReferences
        module="control_plan"
        binding={review.snapshot.profile}
        projectId={id}
        revisionId={source?.productRevisionId}
      />
      <PageHeader
        eyebrow={t("controlPlan.title")}
        title={`${detail.plan.code} — ${detail.plan.name} · v${detail.revision.version}`}
        subtitle={`${translateDynamic(locale, `controlPlan.phase.${detail.phase?.phaseCode}`)} · ${t(`controlPlan.${detail.revision.status}`)}`}
        actions={
          <div className="inline-actions">
            <Link href={`/control-plans/projects/${id}`} className="btn btn-secondary">
              {t("controlPlan.back")}
            </Link>
            <a
              href={`/api/control-plan-report/${revisionId}?format=pdf`}
              className="btn btn-secondary"
            >
              PDF
            </a>
            <a
              href={`/api/control-plan-report/${revisionId}?format=xlsx`}
              className="btn btn-secondary"
            >
              Excel
            </a>
          </div>
        }
      />
      <Card title={t("controlPlan.provenance")}>
        <p>
          {t("controlPlan.source")}:{" "}
          {source ? (
            <Link href={`/fmea/projects/${id}/${source.id}`}>
              {source.code} — {source.name} · v{source.version}
            </Link>
          ) : (
            detail.revision.sourceFmeaId
          )}
        </p>
        <p>
          {t("controlPlan.phaseProfile")}: {detail.phase?.profileId}
        </p>
        <p>{t("controlPlan.publishBlocked")}</p>
        {stations.length > 0 && (
          <section className="stack">
            <h3>{t("controlPlan.draftPackages")}</h3>
            <ul className="reference-list">
              {stations.map((station) => (
                <li key={station.id}>
                  <a
                    className="link"
                    href={`/api/control-plan-package/${revisionId}?workstation=${station.id}`}
                  >
                    {station.code} · {station.name} · JSON
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}
      </Card>
      <Card title={t("controlPlan.lines")} description={t("controlPlan.linesHelp")}>
        {detail.lines.length ? (
          detail.lines.map((line, index) => {
            const characteristic = canonical.find((row) => row.id === line.characteristicId);
            const study =
              review.snapshot.capability[
                review.snapshot.lines.findIndex((item) => item.id === line.id)
              ];
            const step = steps.find((row) => row.id === line.processStepId);
            const operation = routing?.operations.find((row) => row.id === line.routingOperationId);
            return (
              <div key={line.id} className="card">
                <h3>
                  {t("controlPlan.lineNumber", { number: index + 1 })} ·{" "}
                  {translateDynamic(locale, `controlPlan.kind.${line.controlKind}`)}
                </h3>
                <p>
                  {t("controlPlan.sourceControl")}: {line.sourceControlText}
                </p>
                <p>
                  {t("controlPlan.sourceEntity")}:{" "}
                  {translateDynamic(locale, `controlPlan.sourceKind.${line.sourceKind}`)} ·{" "}
                  {line.sourceEntityId}
                </p>
                <p>
                  {t("controlPlan.characteristic")}:{" "}
                  {characteristic
                    ? `${characteristic.code} — ${characteristic.name}`
                    : t("controlPlan.none")}
                </p>
                <p>
                  {t("controlPlan.processStep")}:{" "}
                  {step ? `${step.code} — ${step.name}` : t("controlPlan.none")}
                </p>
                {line.characteristicId && (
                  <Link href={`/msa/projects/${id}`}>
                    {fr ? "Études du projet" : "Project studies"} · MSA
                  </Link>
                )}
                {study && (
                  <p>
                    <a href={`/api/spc/capability/${study.studyId}?format=pdf`}>
                      Ppk {fr ? "exploratoire" : "exploratory"} · {study.ppk} · PDF
                    </a>
                  </p>
                )}
                {(canMeasure || canCalculate) && line.characteristicId && line.instrumentId && (
                  <details>
                    <summary>
                      {fr
                        ? "Mesures et capabilité de ce projet"
                        : "Measurements and capability for this project"}
                    </summary>
                    {canMeasure && (
                      <SpcForm
                        kind="measurement"
                        label={fr ? "Enregistrer la mesure" : "Record measurement"}
                        locale={locale}
                        hidden={{
                          ...base,
                          lineId: line.id,
                          characteristicId: line.characteristicId,
                          instrumentId: line.instrumentId,
                          source: "manual",
                          clientMutationId: randomUUID(),
                        }}
                        fields={[
                          {
                            name: "value",
                            label: fr ? "Valeur" : "Value",
                            type: "number",
                            step: "any",
                            required: true,
                          },
                          { name: "unit", label: fr ? "Unité" : "Unit", required: true },
                          {
                            name: "precision",
                            label: fr ? "Précision" : "Precision",
                            type: "number",
                            step: "any",
                            required: true,
                          },
                          { name: "lot", label: "Lot", required: true },
                          {
                            name: "measuredAt",
                            type: "datetime-local",
                            label: fr ? "Date de mesure" : "Measurement time",
                            required: true,
                          },
                        ]}
                      />
                    )}
                    {canCalculate && (
                      <SpcForm
                        kind="capability"
                        locale={locale}
                        label={
                          fr
                            ? "Calculer la capabilité exploratoire"
                            : "Calculate exploratory capability"
                        }
                        hidden={{
                          projectId: id,
                          characteristicId: line.characteristicId,
                          instrumentId: line.instrumentId,
                        }}
                        fields={[
                          { name: "d2", type: "number", step: "any", label: "d2", required: true },
                        ]}
                      />
                    )}
                  </details>
                )}
                {operation && (
                  <p>
                    {t("controlPlan.routingOperation")} · {operation.code} · {operation.name}
                  </p>
                )}
                {editable &&
                  !line.characteristicId &&
                  line.controlKind === "prevention" &&
                  verification.workstations.length > 0 && (
                    <PlanForm
                      kind="verify_line"
                      locale={locale}
                      label={fr ? "Affecter le poste de prévention" : "Assign prevention station"}
                      hidden={{ ...base, lineId: line.id }}
                      fields={[
                        {
                          name: "workstationId",
                          label: t("controlPlan.workstation"),
                          type: "select",
                          required: true,
                          value: line.workstationId ?? undefined,
                          options: verification.workstations.map((row) => ({
                            id: row.id,
                            label: row.name,
                          })),
                        },
                      ]}
                    />
                  )}
                {editable &&
                  line.characteristicId &&
                  verification.instruments.length > 0 &&
                  verification.workstations.length > 0 && (
                    <PlanForm
                      kind="verify_line"
                      locale={locale}
                      label={t("controlPlan.verifyLine")}
                      hidden={{ ...base, lineId: line.id }}
                      fields={[
                        {
                          name: "instrumentId",
                          label: t("controlPlan.instrument"),
                          type: "select",
                          required: true,
                          value: line.instrumentId ?? undefined,
                          options: verification.instruments.map((row) => ({
                            id: row.id,
                            label: `${row.code} · ${row.name}`,
                          })),
                        },
                        {
                          name: "workstationId",
                          label: t("controlPlan.workstation"),
                          type: "select",
                          required: true,
                          value: line.workstationId ?? undefined,
                          options: verification.workstations.map((row) => ({
                            id: row.id,
                            label: `${row.code} · ${row.name}`,
                          })),
                        },
                      ]}
                    />
                  )}
                {editable ? (
                  <PlanForm
                    kind="line"
                    locale={locale}
                    label={t("controlPlan.saveLine")}
                    hidden={{ ...base, lineId: line.id }}
                    fields={[
                      {
                        name: "measurementMethod",
                        label: t("controlPlan.measurementMethod"),
                        required: true,
                        value: line.measurementMethod ?? "",
                      },
                      {
                        name: "measurementMeans",
                        label: t("controlPlan.measurementMeans"),
                        required: true,
                        value: line.measurementMeans ?? "",
                      },
                      {
                        name: "sample",
                        label: t("controlPlan.sample"),
                        required: true,
                        value: line.sample ?? "",
                      },
                      {
                        name: "frequency",
                        label: t("controlPlan.frequency"),
                        required: true,
                        value: line.frequency ?? "",
                      },
                      {
                        name: "reactionPlan",
                        label: t("controlPlan.reactionPlan"),
                        type: "textarea",
                        required: true,
                        value: line.reactionPlan ?? "",
                      },
                    ]}
                  />
                ) : (
                  <p>
                    {[
                      [t("controlPlan.measurementMethod"), line.measurementMethod],
                      [t("controlPlan.measurementMeans"), line.measurementMeans],
                      [t("controlPlan.sample"), line.sample],
                      [t("controlPlan.frequency"), line.frequency],
                      [t("controlPlan.reactionPlan"), line.reactionPlan],
                    ]
                      .map(([label, value]) => `${label}: ${value ?? t("controlPlan.none")}`)
                      .join(" · ")}
                  </p>
                )}
              </div>
            );
          })
        ) : (
          <EmptyState title={t("controlPlan.noLines")} />
        )}
      </Card>
      <Card title={fr ? "Revue de libération web" : "Web release review"}>
        <p>
          {fr
            ? "Publication mobile verrouillée. Les valeurs Ppk restent exploratoires."
            : "Mobile publication locked. Ppk values remain exploratory."}
        </p>
        {!review.criteriaMet && (
          <p>{fr ? "Critères de sortie à valider" : "Exit criteria pending"}</p>
        )}
        {!review.msaApproved && <p>{fr ? "Approbation MSA requise" : "MSA approval required"}</p>}
        {review.history.map((h) => (
          <p key={h.sequence}>
            {h.sequence} · {h.createdAt.toISOString()} · {labels[h.decision]} · {h.comment} ·{" "}
            {restrictedPpk
              ? fr
                ? "Validité à vérifier avec un accès SPC"
                : "SPC access required to check validity"
              : h.digest === review.digest && review.ready && h.sequence === review.history.length
                ? fr
                  ? "Actuel"
                  : "Current"
                : fr
                  ? "Historique"
                  : "Historical"}
          </p>
        ))}
        {editable &&
          review.ready &&
          review.current !== "accepted" &&
          (review.current !== "submitted" ||
            (actor.role === "quality_engineer" &&
              review.history.at(-1)?.actorId !== actor.userId)) && (
            <PlanForm
              kind="review"
              locale={locale}
              hidden={{ ...base, digest: review.digest, sequence: String(review.history.length) }}
              label={fr ? "Consigner la décision" : "Record decision"}
              fields={[
                {
                  name: "decision",
                  type: "select",
                  required: true,
                  label: fr ? "Décision" : "Decision",
                  options: (review.current === "submitted"
                    ? ["accepted", "rejected"]
                    : ["submitted"]
                  ).map((key) => ({ id: key, label: labels[key] ?? key })),
                },
                { name: "comment", label: fr ? "Motif" : "Reason", required: true },
              ]}
            />
          )}
      </Card>
      <Card title={t("controlPlan.issues")} description={t("controlPlan.issuesHelp")}>
        {issues.length ? (
          <ul>
            {issues.map((issue) => (
              <li
                key={`${issue.code}-${issue.lineId ?? issue.sourceEntityId}-${issue.controlKind ?? ""}-${issue.field ?? ""}`}
              >
                {restrictedPpk && issue.code === "ppk_unavailable"
                  ? fr
                    ? "Lecture SPC requise pour vérifier le Ppk"
                    : "SPC read access required to check Ppk"
                  : translateDynamic(locale, `controlPlan.issue.${issue.code}`)}
                {"lineId" in issue && issue.lineId
                  ? ` · ${t("controlPlan.lineNumber", {
                      number: detail.lines.findIndex((line) => line.id === issue.lineId) + 1,
                    })}`
                  : null}
                {"field" in issue && issue.field
                  ? ` · ${translateDynamic(locale, `controlPlan.${issue.field}`)}`
                  : null}
              </li>
            ))}
          </ul>
        ) : (
          <p>{t("controlPlan.noIssues")}</p>
        )}
      </Card>
      <Card title={t("controlPlan.exitCriteria")} description={t("controlPlan.exitHelp")}>
        {criteria.length ? (
          criteria.map((criterion) => {
            const check = latestChecks.get(criterion.id);
            return (
              <div key={criterion.id}>
                <h3>{criterion.description}</h3>
                <p>
                  {check
                    ? `${check.met ? t("controlPlan.met") : t("controlPlan.unmet")} · ${check.comment}`
                    : t("controlPlan.unchecked")}
                </p>
                {editable ? (
                  <PlanForm
                    kind="criterion"
                    locale={locale}
                    hidden={{ ...base, criterionId: criterion.id }}
                    label={t("controlPlan.recordCheck")}
                    fields={[
                      {
                        name: "met",
                        label: t("controlPlan.result"),
                        type: "select",
                        required: true,
                        options: [
                          { id: "true", label: t("controlPlan.met") },
                          { id: "false", label: t("controlPlan.unmet") },
                        ],
                      },
                      {
                        name: "comment",
                        label: t("controlPlan.comment"),
                        type: "textarea",
                        required: true,
                      },
                    ]}
                  />
                ) : null}
              </div>
            );
          })
        ) : (
          <EmptyState title={t("controlPlan.noCriteria")} />
        )}
        {editable && nextPhase ? (
          <PlanForm
            kind="advance"
            locale={locale}
            hidden={base}
            label={t("controlPlan.advance")}
            fields={[
              {
                name: "comment",
                label: t("controlPlan.comment"),
                type: "textarea",
                required: true,
              },
            ]}
          />
        ) : null}
      </Card>
      <Card title={t("controlPlan.impact")} description={t("controlPlan.impactHelp")}>
        {impacts.length ? (
          impacts.map(({ candidate, impact }) => (
            <div key={candidate.id}>
              <p>
                {candidate.code} · v{candidate.version} —{" "}
                {impact?.impacted ? t("controlPlan.impacted") : t("controlPlan.noImpact")}
              </p>
              {editable && impact?.impacted ? (
                <PlanForm
                  kind="rebase"
                  locale={locale}
                  hidden={{ ...base, newFmeaId: candidate.id }}
                  label={t("controlPlan.propose")}
                  fields={[
                    {
                      name: "comment",
                      label: t("controlPlan.comment"),
                      type: "textarea",
                      required: true,
                    },
                  ]}
                />
              ) : null}
            </div>
          ))
        ) : (
          <EmptyState title={t("controlPlan.noNewPfmea")} />
        )}
      </Card>
    </>
  );
}
