import { hasPermission } from "@qualichain/domain";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ToolReferences } from "@/components/tool-references";
import { AccessDenied, Alert, Badge, Card, PageHeader, StatCard } from "@/components/ui";
import { createTranslator, getLocale } from "@/lib/i18n";
import { translateDynamic } from "@/lib/i18n/dictionaries";
import { canUseProjectModule } from "@/server/apqp-services";
import { clientInvitations } from "@/server/ppap-external";
import { getPpapSubmission, listPpapManualAttachments } from "@/server/ppap-services";
import { requireRequestContext } from "@/server/session";
import { type PpapField, PpapForm } from "../../../../ppap-form";

export default async function PpapSubmissionPage({
  params,
}: {
  params: Promise<{ id: string; submissionId: string }>;
}) {
  const { id: projectId, submissionId } = await params;
  const { db, actor } = await requireRequestContext();
  const locale = await getLocale();
  const t = createTranslator(locale);
  if (!(await canUseProjectModule(db, actor, projectId, "ppap:read")))
    return (
      <AccessDenied
        title={t("common.forbiddenTitle")}
        body={t("common.forbiddenBody")}
        backLabel={t("common.backToDashboard")}
      />
    );

  const submission = await getPpapSubmission(db, actor, submissionId);
  if (!submission || submission.submission.projectId !== projectId) notFound();

  const canSign = hasPermission(actor.role, "ppap:sign");
  const canManage = await canUseProjectModule(db, actor, projectId, "ppap:manage");
  const external =
    submission.submission.status === "psw_signed" &&
    (await canUseProjectModule(db, actor, projectId, "ppap:share"));
  const clients = external ? await clientInvitations(db, actor, submissionId) : [];
  const fr = locale === "fr";
  const reason: PpapField = { name: "reason", label: fr ? "Motif" : "Reason", required: true };
  const elementLabel = (code: string, fallback: string) => {
    const key = `ppap.element.${code}`;
    const translated = translateDynamic(locale, key);
    return translated === key ? fallback : translated;
  };

  const statusKey = `ppap.status.${submission.submission.status}`;
  const statusTone =
    submission.submission.status === "psw_signed"
      ? "tone-indigo"
      : submission.submission.status === "ready"
        ? "tone-teal"
        : "tone-slate";

  const missingItems = submission.items.filter(
    (item) => item.required && item.status === "missing",
  );
  const draftItems = submission.items.filter((item) => item.required && item.status === "draft");
  const rejectedItems = submission.items.filter(
    (item) => item.required && item.status === "rejected",
  );

  const manualItems = submission.items.filter((item) => item.sourceKind === "manual");
  const canSetManual =
    canManage && submission.submission.status !== "psw_signed" && manualItems.length > 0;
  const manualFiles = canSetManual ? await listPpapManualAttachments(db, actor, submissionId) : [];
  const fields: PpapField[] = [
    {
      name: "statement",
      label: t("ppap.pswStatement"),
      type: "textarea",
      required: true,
      placeholder: t("ppap.pswStatementPlaceholder"),
      help: t("ppap.pswStatementHelp"),
    },
    {
      name: "signatureIntent",
      label: t("ppap.signatureIntent"),
      required: true,
      placeholder: t("ppap.signatureIntentPlaceholder"),
    },
    {
      name: "confirmed",
      label: t("ppap.confirmSignature"),
      type: "checkbox",
      required: true,
      checked: false,
      help: t("ppap.confirmSignatureHelp"),
    },
  ];

  return (
    <>
      <PageHeader
        eyebrow={t("ppap.title")}
        title={submission.submission.code}
        subtitle={t("ppap.submissionSubtitle", {
          project: submission.submission.code,
          level: submission.submission.level,
        })}
        actions={
          <Link href={`/ppap/projects/${projectId}`} className="btn btn-secondary">
            {t("ppap.backToProject")}
          </Link>
        }
      />
      <ToolReferences
        module="ppap"
        binding={submission.profile}
        projectId={projectId}
        revisionId={submission.submission.productRevisionId}
      />
      {external && (
        <Card title={fr ? "Partage externe nominatif" : "Named external access"}>
          <p>
            {fr
              ? "Le destinataire reçoit un code à usage unique donnant accès à l’archive complète, pièces incluses, pendant une heure après connexion. La révocation empêche tout nouvel accès."
              : "A single-use code grants one hour of access to the complete archive including attachments. Revoking access prevents further downloads."}
          </p>
          <PpapForm
            kind="external"
            locale={locale}
            label={fr ? "Inviter le client" : "Invite customer"}
            hidden={{ projectId, submissionId }}
            fields={[
              { name: "email", label: "E-mail", required: true },
              {
                name: "days",
                type: "number",
                label: fr ? "Validité en jours (1–30)" : "Validity in days (1–30)",
                min: 1,
                required: true,
              },
              reason,
            ]}
          />
          {clients.map((c) => (
            <section key={c.id}>
              <p>
                {c.recipient} · {c.expiresAt.toISOString()} ·{" "}
                {c.decision ? t(`ppap.external.${c.decision}` as Parameters<typeof t>[0]) : "—"} ·{" "}
                {c.comment} {c.decidedAt?.toISOString()}
              </p>
              {c.revokedAt ? (
                fr ? (
                  "Révoqué"
                ) : (
                  "Revoked"
                )
              ) : c.expiresAt.getTime() <= Date.now() ? (
                fr ? (
                  "Expiré"
                ) : (
                  "Expired"
                )
              ) : (
                <PpapForm
                  kind="revoke"
                  label={fr ? "Révoquer" : "Revoke"}
                  locale={locale}
                  hidden={{ submissionId, projectId, id: c.id }}
                  fields={[reason]}
                />
              )}
            </section>
          ))}
        </Card>
      )}
      <Alert tone="warning" title={t("ppap.demoTitle")}>
        {t("ppap.demoNotice")}{" "}
        {locale === "fr"
          ? "Admissibilité industrielle non évaluée."
          : "Industrial admissibility not assessed."}
      </Alert>
      <div className="inline-actions">
        {submission.psw && submission.submission.status === "psw_signed" && (
          <>
            <a href={`/api/ppap/dossiers/${submissionId}?format=zip`} className="btn btn-secondary">
              {locale === "fr"
                ? "Télécharger le dossier et ses pièces"
                : "Download dossier and attachments"}
            </a>
            <a href={`/api/ppap/dossiers/${submissionId}?format=pdf`} className="btn btn-secondary">
              {locale === "fr" ? "Télécharger le dossier en PDF" : "Download dossier as PDF"}
            </a>
            <a
              href={`/api/ppap/dossiers/${submissionId}?format=xlsx`}
              className="btn btn-secondary"
            >
              {locale === "fr" ? "Télécharger le dossier en Excel" : "Download dossier as Excel"}
            </a>
          </>
        )}
        <Link
          href={`/ppap/projects/${projectId}/submissions/${submissionId}/fai`}
          className="btn btn-secondary"
        >
          {t("ppap16.faiTitle")}
        </Link>
        <Link
          href={`/ppap/projects/${projectId}/submissions/${submissionId}/share`}
          className="btn btn-secondary"
        >
          {t("ppap16.shareTitle")}
        </Link>
      </div>
      {submission.submission.status !== "psw_signed" && canManage ? (
        <PpapForm
          kind="assemble"
          locale={locale}
          label={t("ppap.reassemble")}
          hidden={{ submissionId, projectId }}
          fields={[]}
        />
      ) : null}
      <div className="stat-grid">
        <StatCard label={t("ppap.summary.total")} value={submission.summary.total} tone="default" />
        <StatCard
          label={t("ppap.summary.required")}
          value={submission.summary.required}
          tone="default"
        />
        <StatCard
          label={t("ppap.summary.available")}
          value={submission.summary.available}
          tone="teal"
        />
        <StatCard label={t("ppap.summary.draft")} value={submission.summary.draft} tone="amber" />
        <StatCard
          label={t("ppap.summary.missing")}
          value={submission.summary.missing}
          tone="amber"
        />
        <StatCard
          label={t("ppap.summary.rejected")}
          value={submission.summary.rejected}
          tone="amber"
        />
      </div>
      <Card title={t("ppap.submissionStatus")} description={t("ppap.submissionStatusHelp")}>
        <div className="status-row">
          <Badge tone={statusTone}>{translateDynamic(locale, statusKey)}</Badge>
          <span className="muted">
            {t("ppap.levelShort", { number: submission.submission.level })} —{" "}
            {submission.levelRule.label}
          </span>
        </div>
        <div className="stack">
          <div>
            <strong>{t("ppap.revision")}</strong>{" "}
            <code className="inline-code">
              {submission.revision?.productCode ?? translateDynamic(locale, "ppap.none")} ·{" "}
              {submission.revision?.revision ?? translateDynamic(locale, "ppap.none")} (
              {submission.revision?.status ?? translateDynamic(locale, "ppap.none")})
            </code>
          </div>
          <div>
            <strong>{t("ppap.profile")}</strong> {submission.profile.code} v
            {submission.profile.version}
            {submission.profile.demo ? (
              <Badge tone="tone-amber">{t("ppap.demoBadge")}</Badge>
            ) : null}
          </div>
          <div>
            <strong>{t("ppap.createdAt")}</strong>{" "}
            {submission.submission.createdAt.toISOString().slice(0, 16).replace("T", " ")}
          </div>
          <div>
            <strong>{t("ppap.createdBy")}</strong> {submission.submission.createdByUserId}
          </div>
        </div>
      </Card>
      <Card title={t("ppap.elements")} description={t("ppap.elementsHelp")}>
        {canSetManual && (
          <details className="stack">
            <summary>{t("ppap.manualEvidence")}</summary>
            <p className="muted">{t("ppap.manualHelp")}</p>
            <PpapForm
              kind="manual_attachment"
              locale={locale}
              label={t("ppap.manualSave")}
              hidden={{ projectId, submissionId }}
              fields={[
                {
                  name: "itemId",
                  label: t("ppap.elementLabel"),
                  type: "select",
                  required: true,
                  options: manualItems.map((item) => ({
                    id: item.id,
                    label: elementLabel(item.requirementCode, item.requirementLabel),
                  })),
                },
                {
                  name: "attachmentId",
                  label: t("ppap.manualEvidence"),
                  type: "select",
                  required: true,
                  options: [
                    ...manualFiles.map((file) => ({
                      id: file.id,
                      label: `${file.name} / V${file.version}`,
                    })),
                    { id: "remove", label: t("ppap.manualRemove") },
                  ],
                },
                { name: "reason", label: t("ppap.manualReason"), type: "textarea", required: true },
              ]}
            />
          </details>
        )}
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>{t("ppap.elementCode")}</th>
                <th>{t("ppap.elementLabel")}</th>
                <th>{t("ppap.required")}</th>
                <th>{t("ppap.status")}</th>
                <th>{t("ppap.sourceKind")}</th>
                <th>{t("ppap.sourceLabel")}</th>
                <th>{t("ppap.sourceVersion")}</th>
                <th>{t("ppap.sourceId")}</th>
                <th>{t("ppap.note")}</th>
              </tr>
            </thead>
            <tbody>
              {submission.items.map((item) => (
                <tr key={item.id} className={item.status === "missing" ? "muted-row" : ""}>
                  <td>
                    <code className="inline-code">{item.requirementCode}</code>
                  </td>
                  <td>{elementLabel(item.requirementCode, item.requirementLabel)}</td>
                  <td>{item.required ? t("ppap.yes") : t("ppap.no")}</td>
                  <td>
                    <Badge
                      tone={
                        item.status === "available"
                          ? "tone-teal"
                          : item.status === "draft"
                            ? "tone-amber"
                            : item.status === "rejected"
                              ? "tone-red"
                              : "tone-slate"
                      }
                    >
                      {translateDynamic(locale, `ppap.status.${item.status}`)}
                    </Badge>
                  </td>
                  <td>
                    <Badge tone="tone-slate">
                      {translateDynamic(locale, `ppap.sourceKind.${item.sourceKind}`)}
                    </Badge>
                  </td>
                  <td>{item.sourceLabel ?? translateDynamic(locale, "ppap.none")}</td>
                  <td>{item.sourceVersion ?? translateDynamic(locale, "ppap.none")}</td>
                  <td>
                    {item.sourceEntityId ? (
                      <code className="inline-code">{item.sourceEntityId}</code>
                    ) : (
                      translateDynamic(locale, "ppap.none")
                    )}
                  </td>
                  <td className="muted">{item.note ?? translateDynamic(locale, "ppap.none")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {missingItems.length > 0 && (
          <Alert tone="error" title={t("ppap.missingElementsTitle")}>
            {t("ppap.missingElementsBody", { count: missingItems.length })}
            <ul className="plain-list">
              {missingItems.map((item) => (
                <li key={item.id}>
                  <code className="inline-code">{item.requirementCode}</code>{" "}
                  {elementLabel(item.requirementCode, item.requirementLabel)}
                </li>
              ))}
            </ul>
          </Alert>
        )}
        {draftItems.length > 0 && (
          <Alert tone="warning" title={t("ppap.draftElementsTitle")}>
            {t("ppap.draftElementsBody", { count: draftItems.length })}
          </Alert>
        )}
        {rejectedItems.length > 0 && (
          <Alert tone="error" title={t("ppap.rejectedElementsTitle")}>
            {t("ppap.rejectedElementsBody", { count: rejectedItems.length })}
          </Alert>
        )}
      </Card>
      <Card title={t("ppap.pswTitle")} description={t("ppap.pswHelp")}>
        {submission.psw ? (
          <>
            <Alert tone="success" title={t("ppap.pswSigned")}>
              {t("ppap.pswSignedBody", {
                signedAt: submission.psw.signedAt.toISOString().slice(0, 16).replace("T", " "),
                signedBy: submission.psw.signedByUserId,
                role: submission.psw.signedByRole,
              })}
            </Alert>
            <div className="stack">
              <p>
                <strong>{t("ppap.pswStatement")}</strong>
                <br />
                {submission.psw.statement}
              </p>
              <p>
                <strong>{t("ppap.signatureIntent")}</strong>
                <br />
                {submission.psw.signatureIntent}
              </p>
              <p>
                <strong>{translateDynamic(locale, "ppap.signedBy")}</strong>
                {submission.psw.signedByUserId} ({submission.psw.signedByRole})
              </p>
              <p>
                <strong>{translateDynamic(locale, "ppap.signedAt")}</strong>
                {submission.psw.signedAt.toISOString().slice(0, 16).replace("T", " ")}
              </p>
            </div>
            <p className="muted">{t("ppap.pswImmutable")}</p>
          </>
        ) : (
          <>
            <p className="muted">{t("ppap.pswNotSigned")}</p>
            {canSign && submission.submission.status === "ready" ? (
              <PpapForm
                kind="sign"
                locale={locale}
                label={t("ppap.signPsw")}
                hidden={{ submissionId, projectId }}
                fields={fields}
              />
            ) : submission.submission.status !== "ready" ? (
              <Alert tone="error" title={t("ppap.pswBlocked")}>
                {submission.summary.missing > 0
                  ? t("ppap.pswBlockedMissing", { count: submission.summary.missing })
                  : rejectedItems.length
                    ? t("ppap.rejectedElementsBody", { count: rejectedItems.length })
                    : t("ppap.pswBlockedDraft", { count: draftItems.length })}
              </Alert>
            ) : (
              <p className="muted">{t("ppap.signForbidden")}</p>
            )}
          </>
        )}
      </Card>
    </>
  );
}
