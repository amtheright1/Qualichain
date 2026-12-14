import { createHash } from "node:crypto";
import { writeRecordPdf } from "./industrial-catalogue-pdf";
import { writeIndustrialSpreadsheet } from "./industrial-spreadsheet";
import { getPpapSubmission } from "./ppap-services";
import { type Actor, type DbExecutor, recordAudit, ServiceError } from "./services";

const labels = {
  fr: {
    title: "Dossier PPAP signé",
    notice: "Générique, non normatif. Signature applicative sans valeur juridique.",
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
    notice: "Generic, non-normative. Application signature without legal effect.",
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
