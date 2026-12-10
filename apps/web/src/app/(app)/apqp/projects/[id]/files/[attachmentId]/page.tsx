import { hasPermission } from "@qualichain/domain";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AccessDenied, Badge, Card, EmptyState, PageHeader } from "@/components/ui";
import { createTranslator, getLocale, type MessageKey } from "@/lib/i18n";
import { getAttachmentPreview, listBomItems } from "@/server/attachment-services";
import { signedAttachmentUrl } from "@/server/attachment-storage";
import { ServiceError } from "@/server/services";
import { requireRequestContext } from "@/server/session";
import { BomImportForm } from "../../../../apqp-extra-forms";

export default async function ApqpAttachmentPreviewPage({
  params,
}: {
  params: Promise<{ id: string; attachmentId: string }>;
}) {
  const context = await requireRequestContext();
  const locale = await getLocale();
  const t = createTranslator(locale);
  const { id, attachmentId } = await params;
  if (!hasPermission(context.actor.role, "apqp:read")) {
    return (
      <AccessDenied
        title={t("common.forbiddenTitle")}
        body={t("common.forbiddenBody")}
        backLabel={t("common.backToDashboard")}
      />
    );
  }
  let preview: Awaited<ReturnType<typeof getAttachmentPreview>>;
  try {
    preview = await getAttachmentPreview(context.db, context.actor, attachmentId);
  } catch (error) {
    if (error instanceof ServiceError && error.code === "invalid_attachment") {
      notFound();
    }
    if (error instanceof ServiceError && error.code === "project_access_denied") {
      return (
        <AccessDenied
          title={t("common.forbiddenTitle")}
          body={t("common.forbiddenBody")}
          backLabel={t("common.backToDashboard")}
        />
      );
    }
    throw error;
  }
  if (preview.projectId !== id) {
    notFound();
  }
  const canManage = hasPermission(context.actor.role, "apqp:manage");
  const bomItems =
    preview.kind === "bom"
      ? await listBomItems(context.db, context.actor, id, preview.productRevisionId)
      : [];

  return (
    <>
      <PageHeader
        eyebrow={`${t("apqp.files.previewTitle")} · ${t("apqp.files.version", { version: preview.version })}`}
        title={preview.originalName}
        actions={
          <Link className="btn btn-secondary" href={`/apqp/projects/${id}/files`}>
            {t("apqp.files.backToFiles")}
          </Link>
        }
      />
      <Card title={t("apqp.files.previewTitle")}>
        <div className="inline-actions">
          <Badge tone="tone-sky">{t(`apqp.files.kind.${preview.kind}` as MessageKey)}</Badge>
          <a className="btn btn-secondary" href={signedAttachmentUrl(attachmentId)}>
            {t("apqp.files.download")}
          </a>
        </div>
        {preview.text ? (
          <pre className="attachment-preview">{preview.text}</pre>
        ) : (
          <p className="muted">{t("apqp.files.previewUnsupported")}</p>
        )}
        {canManage && preview.kind === "bom" ? (
          <BomImportForm projectId={id} attachmentId={attachmentId} locale={locale} />
        ) : null}
      </Card>
      {preview.kind === "bom" ? (
        <Card title={t("apqp.files.bomItems")}>
          {bomItems.length === 0 ? (
            <EmptyState title={t("apqp.files.bomEmpty")} />
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th scope="col">{t("apqp.files.itemCode")}</th>
                    <th scope="col">{t("apqp.files.itemDescription")}</th>
                    <th scope="col">{t("apqp.files.quantity")}</th>
                    <th scope="col">{t("apqp.files.unit")}</th>
                  </tr>
                </thead>
                <tbody>
                  {bomItems.map((item) => (
                    <tr key={item.id}>
                      <td>{item.itemCode}</td>
                      <td>{item.description}</td>
                      <td>{item.quantity}</td>
                      <td>{item.unit}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : null}
    </>
  );
}
