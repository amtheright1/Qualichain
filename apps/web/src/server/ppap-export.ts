import { createHash } from "node:crypto";
import { attachments } from "@qualichain/db/schema";
import { and, eq, inArray } from "drizzle-orm";
import JSZip from "jszip";
import { authorizeAttachmentDownload } from "./attachment-services";
import { sanitizeOriginalName } from "./attachment-storage";
import { writeRecordPdf } from "./industrial-catalogue-pdf";
import { writeIndustrialSpreadsheet } from "./industrial-spreadsheet";
import { getPpapSubmission } from "./ppap-services";
import { type Actor, type DbExecutor, recordAudit, ServiceError } from "./services";

const labels = {
  fr: {
    title: "Dossier PPAP signé",
    notice:
      "Export générique. Admissibilité industrielle non évaluée. Signature applicative sans valeur juridique.",
    dossier: "Dossier",
    revision: "Révision article",
    project: "Projet",
    site: "Site",
    profile: "Profil versionné",
    level: "Niveau",
    psw: "PSW applicatif",
    id: "Identifiant",
    signedAt: "Date de signature UTC",
    signer: "Signataire",
    role: "Rôle du signataire",
    statement: "Déclaration",
    intent: "Intention de signature",
    required: "Obligatoire",
    status: "Statut",
    source: "Source",
    sourceId: "Identifiant de la preuve",
    version: "Version de la preuve",
    note: "Observation",
    evidence: "Justificatifs",
    field: "Champ",
    value: "Valeur",
    yes: "Oui",
    no: "Non",
    available: "Disponible",
    draft: "Brouillon",
    missing: "Manquant",
    rejected: "Rejeté",
  },
  en: {
    title: "Signed PPAP dossier",
    notice:
      "Generic export. Industrial admissibility not assessed. Application signature without legal effect.",
    dossier: "Dossier",
    revision: "Item revision",
    project: "Project",
    site: "Site",
    profile: "Versioned profile",
    level: "Level",
    psw: "Application PSW",
    id: "Identifier",
    signedAt: "Signature date UTC",
    signer: "Signer",
    role: "Signer’s role",
    statement: "Statement",
    intent: "Signature intent",
    required: "Required",
    status: "Status",
    source: "Source",
    sourceId: "Evidence identifier",
    version: "Evidence version",
    note: "Note",
    evidence: "Evidence",
    field: "Field",
    value: "Value",
    yes: "Yes",
    no: "No",
    available: "Available",
    draft: "Draft",
    missing: "Missing",
    rejected: "Rejected",
  },
};

export async function exportSignedPpap(
  db: DbExecutor,
  actor: Actor,
  id: string,
  format: "pdf" | "xlsx",
  locale: "fr" | "en",
) {
  const dossier = await getPpapSubmission(db, actor, id);
  const { submission, revision, profile, levelRule, siteId, psw } = dossier;
  if (submission.status !== "psw_signed" || !psw || !revision) {
    throw new ServiceError("ppap_export_requires_signature", 409);
  }
  const tr = labels[locale];
  const summary = {
    title: tr.dossier,
    fields: [
      [tr.dossier, submission.code],
      [tr.id, submission.id],
      [tr.revision, `${revision.productCode} / ${revision.revision} · ${psw.productRevisionId}`],
      [tr.project, submission.projectId],
      [tr.site, siteId ?? ""],
      [tr.profile, `${profile.code} v${profile.version} · ${profile.id}`],
      [tr.level, `${psw.level} · ${levelRule.label} · ${levelRule.id}`],
      [tr.note, tr.notice],
    ] as const,
  };
  const signature = {
    title: tr.psw,
    fields: [
      [tr.id, psw.id],
      [tr.signedAt, psw.signedAt.toISOString()],
      [tr.signer, psw.signedByUserId],
      [tr.role, psw.signedByRole],
      [tr.statement, psw.statement],
      [tr.intent, psw.signatureIntent],
    ] as const,
  };
  const evidence = dossier.items.map((item) => ({
    title: `${item.sequence}. ${item.requirementCode}`,
    fields: [
      [tr.evidence, item.requirementLabel],
      [tr.required, item.required ? tr.yes : tr.no],
      [tr.status, tr[item.status]],
      [tr.source, [item.sourceKind, item.sourceLabel].filter(Boolean).join(" · ")],
      [tr.sourceId, item.sourceEntityId ?? ""],
      [tr.version, item.sourceVersion ?? ""],
      [tr.note, item.note ?? ""],
    ] as const,
  }));
  const records = [summary, signature, ...evidence];
  const bytes =
    format === "pdf"
      ? await writeRecordPdf(`QualiChain · ${tr.title}`, records)
      : await writeIndustrialSpreadsheet(
          [tr.title, tr.field, tr.value],
          records.flatMap((record) =>
            record.fields.map(([field, value]) => [record.title, field, value]),
          ),
        );
  await recordAudit(db, {
    tenantId: actor.tenantId,
    actorUserId: actor.userId,
    action: "ppap.dossier.exported",
    entityType: "ppap_submission",
    entityId: id,
    metadata: {
      pswId: psw.id,
      projectId: submission.projectId,
      format,
      locale,
      sha256: createHash("sha256").update(bytes).digest("hex"),
    },
  });
  return bytes;
}

export async function archiveSignedPpap(
  db: DbExecutor,
  actor: Actor,
  id: string,
  locale: "fr" | "en",
) {
  const dossier = await getPpapSubmission(db, actor, id);
  const { submission, psw } = dossier;
  if (submission.status !== "psw_signed" || !psw) {
    throw new ServiceError("ppap_export_requires_signature", 409);
  }
  const recordedAttachments = dossier.items.flatMap((item) =>
    item.status === "available" &&
    (item.sourceKind === "attachment" || item.sourceKind === "manual")
      ? (item.sourceEntityId ?? [])
      : [],
  );
  const ids = [...new Set(recordedAttachments)];
  const files = await db
    .select({ id: attachments.id, hash: attachments.sha256, size: attachments.sizeBytes })
    .from(attachments)
    .where(
      and(
        eq(attachments.tenantId, actor.tenantId),
        eq(attachments.projectId, submission.projectId),
        eq(attachments.productRevisionId, submission.productRevisionId),
        inArray(attachments.id, ids),
      ),
    );
  if (files.length !== ids.length) throw new ServiceError("ppap_dossier_evidence_unavailable", 409);
  if (files.reduce((sum, file) => sum + file.size, 0) > 64 * 1024 * 1024)
    throw new ServiceError("ppap_dossier_archive_limit", 409);
  const archive = new JSZip();
  const manifest = new Map<string, { file: string; sha256: string }>();
  for (const file of files) {
    const { attachment, bytes } = await authorizeAttachmentDownload(db, actor, file.id);
    if (
      bytes.length !== file.size ||
      createHash("sha256").update(bytes).digest("hex") !== file.hash
    ) {
      throw new ServiceError("ppap_dossier_evidence_unavailable", 409);
    }
    const filename = sanitizeOriginalName(attachment.originalName).replace(/[\\/]/g, "_");
    const entry = `pieces/${file.id}-${filename}`;
    archive.file(entry, bytes);
    manifest.set(file.id, { file: entry, sha256: file.hash });
  }
  archive.file("dossier.pdf", await exportSignedPpap(db, actor, id, "pdf", locale));
  archive.file("dossier.xlsx", await exportSignedPpap(db, actor, id, "xlsx", locale));
  archive.file(
    "manifest.json",
    JSON.stringify(
      {
        submissionId: id,
        pswId: psw.id,
        projectId: submission.projectId,
        siteId: dossier.siteId,
        industrialAdmissibility: dossier.industrialAdmissibility,
        productRevisionId: submission.productRevisionId,
        profileId: submission.profileId,
        levelRuleId: submission.levelRuleId,
        customerRequirementId: dossier.profile.requirementId,
        classificationIds: dossier.profile.classificationIds,
        items: dossier.items.map((item) => ({
          code: item.requirementCode,
          required: item.required,
          status: item.status,
          sourceKind: item.sourceKind,
          sourceId: item.sourceEntityId,
          sourceVersion: item.sourceVersion,
          sourceLabel: item.sourceLabel,
          attachment: manifest.get(item.sourceEntityId ?? "") ?? null,
        })),
      },
      null,
      2,
    ),
  );
  const bytes = await archive.generateAsync({ type: "nodebuffer", compression: "STORE" });
  await recordAudit(db, {
    tenantId: actor.tenantId,
    actorUserId: actor.userId,
    action: "ppap.dossier.archived",
    entityType: "ppap_submission",
    entityId: id,
    metadata: {
      pswId: psw.id,
      attachments: ids,
      sha256: createHash("sha256").update(bytes).digest("hex"),
    },
  });
  return bytes;
}
