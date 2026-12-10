import { hasPermission } from "@qualichain/domain";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AccessDenied, Badge, Card, EmptyState, PageHeader } from "@/components/ui";
import { formatDate } from "@/lib/format";
import { createTranslator, getLocale, type MessageKey } from "@/lib/i18n";
import { getApqpProject } from "@/server/apqp-services";
import { listProjectAttachments, listProjectRevisionOptions } from "@/server/attachment-services";
import { ServiceError } from "@/server/services";
import { requireRequestContext } from "@/server/session";
import { BomImportForm, UploadAttachmentForm } from "../../../apqp-extra-forms";

const KIND_TONES: Record<string, string> = {
  drawing: "tone-sky",
  bom: "tone-amber",
  other: "tone-slate",
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} o`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} Ko`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
}

export default async function ApqpProjectFilesPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const context = await requireRequestContext();
  const locale = await getLocale();
  const t = createTranslator(locale);
  const { id } = await params;
  if (!hasPermission(context.actor.role, "apqp:read")) {
    return (
      <AccessDenied
        title={t("common.forbiddenTitle")}
        body={t("common.forbiddenBody")}
        backLabel={t("common.backToDashboard")}
      />
    );
  }
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    notFound();
  }

  let project: Awaited<ReturnType<typeof getApqpProject>>;
  let attachments: Awaited<ReturnType<typeof listProjectAttachments>>;
  let revisions: Awaited<ReturnType<typeof listProjectRevisionOptions>>;
  try {
    project = await getApqpProject(context.db, context.actor, id);
    attachments = await listProjectAttachments(context.db, context.actor, id);
    revisions = await listProjectRevisionOptions(context.db, context.actor, id);
  } catch (error) {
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
  if (!project) {
    notFound();
  }
  const canManage = hasPermission(context.actor.role, "apqp:manage");
  const revisionOptions = revisions.map((revision) => ({
    id: revision.id,
    label: `${revision.productCode} · ${revision.revision}${revision.label ? ` · ${revision.label}` : ""}`,
  }));

  return (
    <>
      <PageHeader
        eyebrow={`${project.code} · ${project.siteCode ?? t("common.notSet")}`}
        title={t("apqp.files.title")}
        subtitle={t("apqp.files.subtitle")}
        actions={
          <Link className="btn btn-secondary" href={`/apqp/projects/${project.id}`}>
            {t("apqp.files.backToProject")}
          </Link>
        }
      />

      <Card title={t("apqp.files.title")}>
        {attachments.length === 0 ? (
          <EmptyState title={t("apqp.files.empty")} />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">{t("apqp.files.choose")}</th>
                  <th scope="col">{t("apqp.files.kind")}</th>
                  <th scope="col">{t("apqp.files.revision")}</th>
                  <th scope="col">{t("apqp.files.size")}</th>
                  <th scope="col">{t("apqp.files.version")}</th>
                  <th scope="col">{t("apqp.risks.owner")}</th>
                  <th scope="col">{t("apqp.risks.dueDate")}</th>
                  <th scope="col">{t("common.actions")}</th>
                </tr>
              </thead>
              <tbody>
                {attachments.map((attachment) => (
                  <tr key={attachment.id}>
                    <td>
                      <strong>{attachment.originalName}</strong>
                      <div className="muted">{attachment.mimeType}</div>
                    </td>
                    <td>
                      <Badge tone={KIND_TONES[attachment.kind] ?? "tone-slate"}>
                        {t(`apqp.files.kind.${attachment.kind}` as MessageKey)}
                      </Badge>
                    </td>
                    <td>
                      {attachment.productCode} · {attachment.productRevision}
                    </td>
                    <td>{formatBytes(attachment.sizeBytes)}</td>
                    <td>{attachment.version}</td>
                    <td>{attachment.uploadedByName}</td>
                    <td>{formatDate(locale, attachment.createdAt)}</td>
                    <td>
                      <div className="inline-actions">
                        <a className="btn btn-secondary" href={attachment.downloadUrl}>
                          {t("apqp.files.download")}
                        </a>
                        <Link
                          className="btn btn-secondary"
                          href={`/apqp/projects/${project.id}/files/${attachment.id}`}
                        >
                          {t("apqp.files.preview")}
                        </Link>
                      </div>
                      {canManage && attachment.kind === "bom" ? (
                        <BomImportForm
                          projectId={project.id}
                          attachmentId={attachment.id}
                          locale={locale}
                        />
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {canManage ? (
        <Card title={t("apqp.files.upload")}>
          <UploadAttachmentForm
            projectId={project.id}
            revisions={revisionOptions}
            locale={locale}
          />
        </Card>
      ) : (
        <p className="muted">{t("apqp.files.storageNote")}</p>
      )}
    </>
  );
}
