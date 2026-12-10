import { hasPermission } from "@qualichain/domain";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AccessDenied, Alert, Badge, Card, EmptyState, PageHeader } from "@/components/ui";
import { createTranslator, getLocale } from "@/lib/i18n";
import { translateDynamic } from "@/lib/i18n/dictionaries";
import { listPpapGrants } from "@/server/ppap-increment16";
import { getPpapSubmission } from "@/server/ppap-services";
import { requireRequestContext } from "@/server/session";
import { Ppap16Form } from "../../../../../ppap16-form";

export default async function SharePage({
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
  const grants = await listPpapGrants(db, actor, submissionId);
  const hidden = { projectId, submissionId };
  const canManage = hasPermission(actor.role, "ppap:manage");
  return (
    <>
      <PageHeader
        eyebrow={t("ppap.title")}
        title={t("ppap16.shareTitle")}
        subtitle={t("ppap16.shareSubtitle")}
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
        {t("ppap16.shareDemo")}
      </Alert>
      <Card title={t("ppap16.grants")}>
        {grants.length ? (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>{t("ppap16.recipient")}</th>
                  <th>{t("ppap16.expiry")}</th>
                  <th>{t("ppap.status")}</th>
                  <th>{t("ppap16.decision")}</th>
                  <th>{t("ppap16.recipientPath")}</th>
                </tr>
              </thead>
              <tbody>
                {grants.map((grant) => {
                  const active = !grant.revokedAt && grant.expiresAt > new Date();
                  return (
                    <tr key={grant.id}>
                      <td>{grant.recipientEmail}</td>
                      <td>{grant.expiresAt.toISOString()}</td>
                      <td>
                        <Badge tone={active ? "tone-teal" : "tone-slate"}>
                          {grant.revokedAt
                            ? t("ppap16.revoked")
                            : active
                              ? t("ppap16.active")
                              : t("ppap16.expired")}
                        </Badge>
                      </td>
                      <td>
                        {grant.decision ? (
                          <>
                            {translateDynamic(locale, `ppap16.decision.${grant.decision.decision}`)}
                            {" — "}
                            {grant.decision.comment}
                          </>
                        ) : (
                          t("ppap16.noDecision")
                        )}
                      </td>
                      <td>
                        {active ? (
                          <code className="inline-code">/ppap/shared/{grant.id}</code>
                        ) : (
                          "—"
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title={t("ppap16.noGrants")} />
        )}
        {canManage
          ? grants
              .filter((grant) => !grant.revokedAt)
              .map((grant) => (
                <Card key={grant.id} title={`${t("ppap16.revoke")} — ${grant.recipientEmail}`}>
                  <Ppap16Form
                    kind="share_revoke"
                    locale={locale}
                    hidden={{ ...hidden, grantId: grant.id }}
                    label={t("ppap16.revoke")}
                    fields={[{ name: "reason", label: t("ppap16.reason"), required: true }]}
                  />
                </Card>
              ))
          : null}
      </Card>
      {canManage && submission.submission.status === "psw_signed" ? (
        <Card title={t("ppap16.grant")} description={t("ppap16.grantHelp")}>
          <Ppap16Form
            kind="share_grant"
            locale={locale}
            hidden={hidden}
            label={t("ppap16.grant")}
            fields={[
              { name: "recipientEmail", label: t("ppap16.recipient"), required: true },
              {
                name: "expiresAt",
                label: t("ppap16.expiry"),
                type: "datetime-local",
                required: true,
              },
              { name: "reason", label: t("ppap16.reason"), required: true },
            ]}
          />
        </Card>
      ) : null}
    </>
  );
}
