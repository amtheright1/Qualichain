import Link from "next/link";
import { notFound } from "next/navigation";
import { IndustrialForm } from "@/components/industrial-form";
import { AccessDenied, Card, PageHeader } from "@/components/ui";
import { createTranslator, getLocale } from "@/lib/i18n";
import { industrialLabels } from "@/lib/industrial-reference-labels";
import { workLabels } from "@/lib/industrial-work-labels";
import { UUID_PATTERN } from "@/lib/reference-workspace";
import { analyzeIndustrialSpecification } from "@/server/industrial-impact";
import { hasOrganizationReferencePermission } from "@/server/industrial-reference";
import { listIndustrialTaskCandidates } from "@/server/industrial-work";
import { requireRequestContext } from "@/server/session";
import { ReferenceBreadcrumb } from "../../../industrial-ui";

export default async function ImpactPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID_PATTERN.test(id)) notFound();
  const { db, actor } = await requireRequestContext();
  const locale = await getLocale(),
    t = createTranslator(locale),
    ref = industrialLabels(locale),
    task = workLabels(locale);
  if (
    !hasOrganizationReferencePermission(actor, "reference:history") ||
    !hasOrganizationReferencePermission(actor, "reference:read")
  )
    return (
      <AccessDenied
        title={t("common.forbiddenTitle")}
        body={t("common.forbiddenBody")}
        backLabel={t("common.backToDashboard")}
      />
    );
  const impact = await analyzeIndustrialSpecification(db, actor, id);
  if (!impact) notFound();
  const french = locale === "fr";
  const labels = french
    ? {
        title: "Usages et impact",
        proof_changed: "Preuve MSA ou étalonnage à relier",
        capability_missing: "Capabilité absente ou limites différentes",
        change: "Changements de la spécification",
        issues: "Points de cohérence à examiner",
        uses: "Références de la version analysée",
        decision: "Décision de traitement par projet",
        dismiss: "Écarter avec justification",
        assign: "Affecter une tâche",
        empty: "Aucun élément pour ce périmètre.",
        mobile: "Paquets mobiles",
        done: "Décision enregistrée",
        note: "Les constats sont consultatifs. Les versions et preuves historiques gardent leurs références.",
        special_without_operation: "Caractéristique spéciale sans opération liée",
        missing_pfmea_control: "Contrôle PFMEA absent des révisions actives du PDS",
        instrument_not_linked: "Ligne PDS sans instrument associé",
        instrument_scope: "Instrument hors du périmètre vérifiable",
        instrument_withdrawn: "Instrument retiré",
        calibration_invalid: "Étalonnage absent, expiré ou non conforme",
        msa_unverified: "Étude MSA applicable absente ou non concluante",
      }
    : {
        title: "Usage and impact",
        proof_changed: "MSA or calibration evidence needs relinking",
        capability_missing: "Missing capability or different limits",
        change: "Specification changes",
        issues: "Consistency checks to review",
        uses: "References to the analyzed version",
        decision: "Decision by project",
        dismiss: "Dismiss with justification",
        assign: "Assign a task",
        empty: "There are no items in this scope.",
        mobile: "Mobile packages",
        done: "Decision recorded",
        note: "Checks are advisory. Historical versions and evidence retain their references.",
        special_without_operation: "Special characteristic with no linked operation",
        missing_pfmea_control: "PFMEA control missing from active control-plan revisions",
        instrument_not_linked: "Control-plan line without a linked instrument",
        instrument_scope: "Instrument outside the verifiable scope",
        instrument_withdrawn: "Withdrawn instrument",
        calibration_invalid: "Missing, expired or failed calibration",
        msa_unverified: "Applicable MSA study missing or inconclusive",
      };
  const people = new Map(
    await Promise.all(
      impact.projects
        .filter(
          (project) =>
            project.canManage &&
            impact.changes.length &&
            !impact.decisions.some((item) => item.projectId === project.id),
        )
        .map(
          async (project) =>
            [project.id, await listIndustrialTaskCandidates(db, actor, project.id)] as const,
        ),
    ),
  );
  const fields = {
    nominalValue: t("reference.form.characteristic.nominal"),
    lowerLimit: t("reference.form.characteristic.lower"),
    upperLimit: t("reference.form.characteristic.upper"),
    unit: ref("unit"),
    specificationMode: ref("specificationMode"),
    acceptanceCriterion: ref("criteria"),
    documentVersionId: ref("documents"),
    customerRequirementId: ref("requirement"),
    classId: ref("classification"),
    customerSymbolId: t("reference.form.characteristic.symbol"),
    description: t("reference.form.characteristic.description"),
    name: t("reference.form.characteristic.name"),
    sourceReference: french ? "Référence source" : "Source reference",
  };
  const groups = [
    {
      label: t("nav.apqp"),
      rows: impact.projects
        .filter((project) => impact.apqp.some((item) => item.projectId === project.id))
        .map((project) => ({
          id: project.id,
          label: `${project.code} · ${project.name}`,
          href: `/apqp/projects/${project.id}`,
        })),
    },
    {
      label: t("nav.fmea"),
      rows: [
        ...new Map(
          impact.fmea.map((item) => [
            item.id,
            { id: item.id, label: item.code, href: `/fmea/projects/${item.projectId}/${item.id}` },
          ]),
        ).values(),
      ],
    },
    {
      label: t("nav.controlPlans"),
      rows: [
        ...new Map(
          impact.pds.map((item) => [
            item.revisionId,
            {
              id: item.revisionId,
              label: `${t("common.revision")} · ${item.revisionId.slice(0, 8)}`,
              href: `/control-plans/projects/${item.projectId}/revisions/${item.revisionId}`,
            },
          ]),
        ).values(),
      ],
    },
    {
      label: t("nav.msa"),
      rows: impact.msa.map((item) => ({
        id: item.id,
        label: item.code,
        href: `/msa/studies/${item.id}`,
      })),
    },
    {
      label: t("nav.spc"),
      rows: impact.spc.map((item) => ({
        id: item.projectId ?? "spc",
        label: `${item.count} · ${t("nav.spc")}`,
        href: `/spc/characteristics/${impact.source.id}`,
      })),
    },
    {
      label: french ? "Études de capabilité" : "Capability studies",
      rows: impact.capabilities.map((item) => ({
        id: item.id,
        label: `SPC · ${item.id.slice(0, 8)}`,
        href: `/api/spc/capability/${item.id}?format=pdf`,
      })),
    },
    {
      label: french ? "Sous-groupes attributaires" : "Attribute subgroups",
      rows: impact.counts.map((item) => ({
        id: item.projectId,
        label: `${item.count} · ${t("nav.spc")}`,
        href: `/spc/characteristics/${impact.source.id}`,
      })),
    },
    {
      label: french ? "Versions processus" : "Process versions",
      rows: impact.processVersions.map((item) => ({
        id: item.id,
        label: `${item.name} v${item.version}`,
        href: `/reference/characteristics/${impact.source.id}`,
      })),
    },
    {
      label: t("nav.ppap"),
      rows: [
        ...new Map(
          impact.ppap.map((item) => [
            item.id,
            {
              id: item.id,
              label: item.code,
              href: `/ppap/projects/${item.projectId}/submissions/${item.id}`,
            },
          ]),
        ).values(),
      ],
    },
    {
      label: ref("routings"),
      rows: [
        ...new Map(
          impact.routing.map((item) => [
            item.id,
            { id: item.id, label: item.name, href: `/reference/routings/${item.versionId}` },
          ]),
        ).values(),
      ],
    },
    {
      label: ref("documents"),
      rows: impact.documents.map((item) => ({
        id: item.versionId,
        label: `V${item.version} · ${item.versionId.slice(0, 8)}`,
        href: `/reference/library/${item.documentId}`,
      })),
    },
    {
      label: labels.mobile,
      rows: impact.mobile.map((item) => ({
        id: item.id,
        label: `V${item.version} · ${item.id.slice(0, 8)}`,
        href: undefined,
      })),
    },
  ];
  return (
    <>
      <ReferenceBreadcrumb
        locale={locale}
        items={[
          { label: ref("specifications"), href: "/reference/characteristics" },
          { label: impact.selected.code, href: `/reference/characteristics/${id}` },
          { label: labels.title },
        ]}
      />
      <PageHeader title={labels.title} subtitle={labels.note} />
      <div className="stack">
        {impact.prior && (
          <Card title={labels.change}>
            <p>
              V{impact.prior.specificationVersion} → V{impact.selected.specificationVersion}
            </p>
            {impact.changes.length ? (
              <ul className="reference-list">
                {impact.changes.map((change) => (
                  <li key={change.field}>
                    {fields[change.field]} · {change.previous ?? "—"} → {change.next ?? "—"}
                  </li>
                ))}
              </ul>
            ) : (
              <p>{labels.empty}</p>
            )}
          </Card>
        )}
        <div className="split">
          <Card title={`${labels.uses} · V${impact.source.specificationVersion}`}>
            {groups.some((group) => group.rows.length) ? (
              groups
                .filter((group) => group.rows.length > 0)
                .map((group) => (
                  <section key={group.label}>
                    <h3>{group.label}</h3>
                    <ul className="reference-list">
                      {group.rows.map((row) => (
                        <li key={row.id}>
                          {row.href ? (
                            <Link className="link" href={row.href}>
                              {row.label}
                            </Link>
                          ) : (
                            row.label
                          )}
                        </li>
                      ))}
                    </ul>
                  </section>
                ))
            ) : (
              <p>{labels.empty}</p>
            )}
          </Card>
          <Card title={labels.issues}>
            {impact.issues.length ? (
              <ul className="reference-list">
                {impact.issues.map((issue) => (
                  <li key={`${issue.sourceId}-${issue.code}`}>
                    {labels[issue.code]} · {issue.sourceId.slice(0, 8)}
                  </li>
                ))}
              </ul>
            ) : (
              <p>{labels.empty}</p>
            )}
          </Card>
        </div>
        {impact.changes.length > 0 &&
          impact.projects.map((project) => {
            const decision = impact.decisions.find((item) => item.projectId === project.id);
            const options = (people.get(project.id) ?? []).map((person) => ({
              value: person.id,
              label: person.name,
            }));
            const hidden = { projectId: project.id, successorId: id };
            return (
              <Card key={project.id} title={`${labels.decision} · ${project.code}`}>
                {decision ? (
                  <p>
                    {labels.done} · {decision.reason}
                    {decision.taskId && (
                      <>
                        {" "}
                        ·{" "}
                        <Link
                          className="link"
                          href={`/my-work/${project.id}#task-${decision.taskId}`}
                        >
                          {task.tasks}
                        </Link>
                      </>
                    )}
                  </p>
                ) : (
                  project.canManage && (
                    <div className="split">
                      <IndustrialForm
                        operation="impactDecision"
                        locale={locale}
                        hidden={{ ...hidden, decision: "dismissed" }}
                        submitLabel={labels.dismiss}
                        fields={[
                          {
                            name: "impactReason",
                            label: task.reason,
                            type: "textarea",
                            required: true,
                          },
                        ]}
                      />
                      {options.length >= 2 && (
                        <IndustrialForm
                          operation="impactDecision"
                          locale={locale}
                          hidden={{ ...hidden, decision: "assigned" }}
                          submitLabel={labels.assign}
                          fields={[
                            {
                              name: "impactReason",
                              label: task.reason,
                              type: "textarea",
                              required: true,
                            },
                            {
                              name: "assigneeId",
                              label: task.assignee,
                              type: "select",
                              required: true,
                              options,
                            },
                            {
                              name: "approverId",
                              label: task.approver,
                              type: "select",
                              required: true,
                              options,
                            },
                            { name: "dueOn", label: task.due, type: "date" },
                          ]}
                        />
                      )}
                    </div>
                  )
                )}
              </Card>
            );
          })}
      </div>
    </>
  );
}
