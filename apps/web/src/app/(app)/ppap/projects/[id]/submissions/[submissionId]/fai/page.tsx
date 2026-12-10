import { hasPermission } from "@qualichain/domain";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AccessDenied, Alert, Badge, Card, EmptyState, PageHeader } from "@/components/ui";
import { createTranslator, getLocale } from "@/lib/i18n";
import { translateDynamic } from "@/lib/i18n/dictionaries";
import { getFaiRecord } from "@/server/ppap-increment16";
import { getPpapSubmission } from "@/server/ppap-services";
import { requireRequestContext } from "@/server/session";
import { Ppap16Form } from "../../../../../ppap16-form";

export default async function FaiPage({
  params,
}: {
  params: Promise<{ id: string; submissionId: string }>;
}) {
  const { id: projectId, submissionId } = await params;
  const { db, actor } = await requireRequestContext();
  const locale = await getLocale(),
    t = createTranslator(locale);
  if (!hasPermission(actor.role, "ppap:read"))
    return (
      <AccessDenied
        title={t("common.forbiddenTitle")}
        body={t("common.forbiddenBody")}
        backLabel={t("common.backToDashboard")}
      />
    );
  const submission = await getPpapSubmission(db, actor, submissionId);
  if (submission.submission.projectId !== projectId) notFound();
  const record = await getFaiRecord(db, actor, submissionId);
  const canManage = hasPermission(actor.role, "ppap:manage");
  const hidden = { projectId, submissionId };
  return (
    <>
      <PageHeader
        eyebrow={t("ppap.title")}
        title={t("ppap16.faiTitle")}
        subtitle={t("ppap16.faiSubtitle")}
        actions={
          <Link
            className="btn btn-secondary"
            href={`/ppap/projects/${projectId}/submissions/${submissionId}`}
          >
            {t("ppap.back")}
          </Link>
        }
      />
      <Alert tone="warning" title={t("ppap.demoTitle")}>
        {t("ppap16.faiDemo")}
      </Alert>
      {!record ? (
        <Card title={t("ppap16.faiEmpty")}>
          {submission.submission.status === "psw_signed" && canManage ? (
            <Ppap16Form
              kind="fai_create"
              hidden={hidden}
              locale={locale}
              fields={[]}
              label={t("ppap16.faiCreate")}
            />
          ) : (
            <EmptyState title={t("ppap16.faiSignedRequired")} />
          )}
        </Card>
      ) : (
        <>
          <Card title={t("ppap16.faiRecord")}>
            <p>
              {t("ppap16.template")}: {record.record.templateCode} v{record.record.templateVersion}
            </p>
            <p>
              {t("ppap.revision")}:{" "}
              <code className="inline-code">{record.record.productRevisionId}</code>
            </p>
            <Badge tone={record.record.status === "finalized" ? "tone-indigo" : "tone-amber"}>
              {translateDynamic(locale, `ppap16.faiStatus.${record.record.status}`)}
            </Badge>
          </Card>
          <Card title={t("ppap16.forms")} description={t("ppap16.formsHelp")}>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>{t("ppap16.form")}</th>
                    <th>{t("ppap16.source")}</th>
                    <th>{t("ppap.sourceVersion")}</th>
                  </tr>
                </thead>
                <tbody>
                  {record.forms.map((form) => (
                    <tr key={form.id}>
                      <td>
                        {t("ppap16.formNumber", { number: form.formNumber })} —{" "}
                        {translateDynamic(locale, `ppap16.form.${form.formNumber}`)}
                      </td>
                      <td>
                        <code className="inline-code">{form.sourceEntityId}</code>
                      </td>
                      <td>{form.sourceVersion}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
          <Card title={t("ppap16.characteristics")} description={t("ppap16.characteristicsHelp")}>
            {record.mapped.length ? (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>{t("ppap.elementCode")}</th>
                      <th>{t("ppap.elementLabel")}</th>
                      <th>{t("ppap16.observation")}</th>
                      <th>{t("ppap.note")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {record.mapped.map(({ entry, characteristic }) => (
                      <tr key={entry.id}>
                        <td>
                          {characteristic.code}
                          <br />
                          <code className="inline-code">{characteristic.id}</code>
                        </td>
                        <td>
                          {characteristic.name} ({characteristic.unit ?? "—"})
                        </td>
                        <td>{entry.observedValue ?? t("ppap16.notRecorded")}</td>
                        <td>{entry.note ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState title={t("ppap16.noCharacteristics")} />
            )}
            {canManage && record.record.status === "draft" && record.mapped.length ? (
              <Ppap16Form
                kind="fai_observe"
                locale={locale}
                hidden={hidden}
                label={t("ppap16.saveObservation")}
                fields={[
                  {
                    name: "characteristicId",
                    label: t("ppap16.characteristic"),
                    type: "select",
                    required: true,
                    options: record.mapped.map(({ characteristic }) => ({
                      value: characteristic.id,
                      label: `${characteristic.code} — ${characteristic.name}`,
                    })),
                  },
                  { name: "observedValue", label: t("ppap16.observation"), required: true },
                  { name: "note", label: t("ppap.note"), type: "textarea" },
                ]}
              />
            ) : null}
          </Card>
          {canManage && record.record.status === "draft" ? (
            <Card title={t("ppap16.finalize")}>
              <p>{t("ppap16.finalizeHelp")}</p>
              <Ppap16Form
                kind="fai_finalize"
                locale={locale}
                hidden={hidden}
                fields={[]}
                label={t("ppap16.finalize")}
              />
            </Card>
          ) : null}
        </>
      )}
    </>
  );
}
