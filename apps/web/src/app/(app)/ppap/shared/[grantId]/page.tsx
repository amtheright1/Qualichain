import { notFound } from "next/navigation";
import { AccessDenied, Alert, Badge, Card, PageHeader } from "@/components/ui";
import { createTranslator, getLocale } from "@/lib/i18n";
import { translateDynamic } from "@/lib/i18n/dictionaries";
import { getSharedPpap } from "@/server/ppap-increment16";
import { ServiceError } from "@/server/services";
import { requireRequestContext } from "@/server/session";
import { Ppap16Form } from "../../ppap16-form";

export default async function SharedPpapPage({ params }: { params: Promise<{ grantId: string }> }) {
  const { grantId } = await params;
  const { db, actor } = await requireRequestContext();
  const locale = await getLocale(),
    t = createTranslator(locale);
  let shared: Awaited<ReturnType<typeof getSharedPpap>>;
  try {
    shared = await getSharedPpap(db, actor, grantId);
  } catch (error) {
    if (error instanceof ServiceError) {
      if (error.code === "ppap_share_unavailable")
        return (
          <AccessDenied
            title={t("common.forbiddenTitle")}
            body={t("ppap16.shareUnavailable")}
            backLabel={t("common.backToDashboard")}
          />
        );
      notFound();
    }
    throw error;
  }
  return (
    <>
      <PageHeader title={t("ppap16.sharedTitle")} subtitle={shared.submission.code} />
      <Alert tone="warning" title={t("ppap.demoTitle")}>
        {t("ppap16.shareDemo")}
      </Alert>
      <Card title={t("ppap16.sharedDossier")}>
        <p>
          {t("ppap.revision")}:{" "}
          <code className="inline-code">{shared.submission.productRevisionId}</code>
        </p>
        <p>
          {t("ppap.level")}: {shared.submission.level}
        </p>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>{t("ppap.elementCode")}</th>
                <th>{t("ppap.status")}</th>
                <th>{t("ppap.sourceKind")}</th>
                <th>{t("ppap.sourceId")}</th>
                <th>{t("ppap.sourceVersion")}</th>
              </tr>
            </thead>
            <tbody>
              {shared.items.map((item) => (
                <tr key={item.code}>
                  <td>{item.code}</td>
                  <td>
                    <Badge>{translateDynamic(locale, `ppap.status.${item.status}`)}</Badge>
                  </td>
                  <td>{translateDynamic(locale, `ppap.sourceKind.${item.sourceKind}`)}</td>
                  <td>
                    <code className="inline-code">{item.sourceEntityId ?? "—"}</code>
                  </td>
                  <td>{item.sourceVersion ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      {shared.fai ? (
        <Card title={t("ppap16.forms")}>
          <p>
            {shared.fai.record.templateCode} v{shared.fai.record.templateVersion}
          </p>
          {shared.fai.forms.map((form) => (
            <p key={form.id}>
              {t("ppap16.formNumber", { number: form.formNumber })}:{" "}
              {translateDynamic(locale, `ppap16.form.${form.formNumber}`)}
              {" — "}
              <code className="inline-code">{form.sourceEntityId}</code>
            </p>
          ))}
          <p>{t("ppap16.characteristics")}</p>
          {shared.fai.mapped.map(({ entry, characteristic }) => (
            <p key={entry.id}>
              {characteristic.code} ({characteristic.id}) : {entry.observedValue ?? "—"}
            </p>
          ))}
        </Card>
      ) : null}
      <Card title={t("ppap16.decision")}>
        {shared.decision ? (
          <p>
            {translateDynamic(locale, `ppap16.decision.${shared.decision.decision}`)}
            {" — "}
            {shared.decision.comment}
          </p>
        ) : (
          <Ppap16Form
            kind="decision"
            locale={locale}
            hidden={{
              projectId: shared.submission.projectId,
              submissionId: shared.submission.id,
              grantId,
            }}
            label={t("ppap16.recordDecision")}
            fields={[
              {
                name: "decision",
                label: t("ppap16.decision"),
                type: "select",
                required: true,
                options: (["acknowledged", "changes_requested", "rejected"] as const).map(
                  (value) => ({
                    value,
                    label: translateDynamic(locale, `ppap16.decision.${value}`),
                  }),
                ),
              },
              { name: "comment", label: t("ppap16.comment"), type: "textarea", required: true },
            ]}
          />
        )}
      </Card>
    </>
  );
}
