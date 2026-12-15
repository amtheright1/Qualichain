import { createHash, randomUUID } from "node:crypto";
import {
  characteristics,
  fmeaActions,
  fmeaCauses,
  fmeaExportJobs,
  fmeaExportTemplates,
  fmeaFailureChains,
  fmeaFailureModes,
  fmeaFunctions,
  fmeaRatingHistory,
  fmeaRatingProfiles,
  fmeaStructureNodes,
  fmeaWorkflowEvents,
} from "@qualichain/db/schema";
import { and, asc, eq } from "drizzle-orm";
import ExcelJS from "exceljs";
import { PDFDocument, rgb, StandardFonts } from "pdf-lib";
import { accessibleFmea } from "./fmea-workflow";
import { type Actor, type DbExecutor, recordAudit, ServiceError } from "./services";

export async function listFmeaExportTemplates(db: DbExecutor, actor: Actor, fmeaId: string) {
  await accessibleFmea(db, actor, fmeaId);
  return db.select().from(fmeaExportTemplates);
}

function safeExcel(value: string): string {
  return /^[\s]*[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

async function exportRows(
  db: DbExecutor,
  actor: Actor,
  fmeaId: string,
  templateCode: string,
  templateVersion: number,
) {
  const document = await accessibleFmea(db, actor, fmeaId);
  if (document.status !== "approved") throw new ServiceError("fmea_approval_required", 409);
  const [approval] = await db
    .select()
    .from(fmeaWorkflowEvents)
    .where(
      and(
        eq(fmeaWorkflowEvents.tenantId, actor.tenantId),
        eq(fmeaWorkflowEvents.fmeaId, fmeaId),
        eq(fmeaWorkflowEvents.action, "approved"),
      ),
    )
    .limit(1);
  if (!approval) throw new ServiceError("fmea_approval_required", 409);
  const [profile] = document.ratingProfileId
    ? await db
        .select()
        .from(fmeaRatingProfiles)
        .where(
          and(
            eq(fmeaRatingProfiles.tenantId, actor.tenantId),
            eq(fmeaRatingProfiles.id, document.ratingProfileId),
          ),
        )
        .limit(1)
    : [];
  const scope = (
    table:
      | typeof fmeaStructureNodes
      | typeof fmeaFunctions
      | typeof fmeaFailureChains
      | typeof fmeaFailureModes
      | typeof fmeaCauses
      | typeof fmeaActions
      | typeof fmeaRatingHistory,
  ) => and(eq(table.tenantId, actor.tenantId), eq(table.fmeaId, fmeaId));
  const [nodes, functions, chains, modes, causes, actions, ratings, characteristicRows] =
    await Promise.all([
      db.select().from(fmeaStructureNodes).where(scope(fmeaStructureNodes)),
      db.select().from(fmeaFunctions).where(scope(fmeaFunctions)),
      db.select().from(fmeaFailureChains).where(scope(fmeaFailureChains)),
      db.select().from(fmeaFailureModes).where(scope(fmeaFailureModes)),
      db.select().from(fmeaCauses).where(scope(fmeaCauses)),
      db.select().from(fmeaActions).where(scope(fmeaActions)),
      db
        .select()
        .from(fmeaRatingHistory)
        .where(scope(fmeaRatingHistory))
        .orderBy(asc(fmeaRatingHistory.createdAt), asc(fmeaRatingHistory.id)),
      document.productRevisionId
        ? db
            .select()
            .from(characteristics)
            .where(
              and(
                eq(characteristics.tenantId, actor.tenantId),
                eq(characteristics.productRevisionId, document.productRevisionId),
              ),
            )
        : Promise.resolve([]),
    ]);
  const metadata = [
    ["Document", document.code, document.name, document.type],
    [
      "Provenance",
      `FMEA ${document.id}`,
      `version ${document.version}`,
      `project ${document.projectId}`,
    ],
    ["Approval", approval.actorUserId, approval.occurredAt.toISOString(), approval.comment],
    [
      "Profile",
      profile?.code ?? "",
      String(profile?.version ?? ""),
      profile?.isDemo ? "DEMO - NON NORMATIVE" : "",
    ],
    ["Template", templateCode, String(templateVersion), "GENERIC - NON NORMATIVE"],
  ];
  const rows: string[][] = [
    [
      "Structure",
      "Function",
      "Requirement",
      "Effect",
      "S",
      "Mode",
      "Prevention control",
      "Cause",
      "O",
      "Detection control",
      "D",
      "RPN",
      "AP",
      "Canonical characteristic ID",
      "Characteristic",
      "Process step ID",
      "Work element ID",
      "Action",
      "Owner",
      "Due",
      "Status",
    ],
  ];
  for (const chain of chains) {
    const fn = functions.find((row) => row.id === chain.functionId);
    const node = nodes.find((row) => row.id === fn?.structureNodeId);
    const linkedModes = modes.filter((row) => row.failureChainId === chain.id);
    if (!linkedModes.length)
      rows.push([
        node?.name ?? "",
        fn?.functionText ?? "",
        fn?.requirement ?? "",
        chain.effect,
        String(chain.severity),
      ]);
    for (const mode of linkedModes) {
      const linkedCauses = causes.filter((row) => row.failureModeId === mode.id);
      if (!linkedCauses.length)
        rows.push([
          node?.name ?? "",
          fn?.functionText ?? "",
          fn?.requirement ?? "",
          chain.effect,
          String(chain.severity),
          mode.modeText,
        ]);
      for (const cause of linkedCauses) {
        const current = ratings.filter((row) => row.causeId === cause.id).at(-1);
        const linked = actions.filter((row) => row.causeId === cause.id);
        const characteristic = characteristicRows.find((row) => row.id === cause.characteristicId);
        for (const action of linked.length ? linked : [null])
          rows.push([
            node?.name ?? "",
            fn?.functionText ?? "",
            fn?.requirement ?? "",
            chain.effect,
            String(chain.severity),
            mode.modeText,
            cause.preventionControl ?? mode.preventionControl ?? "",
            cause.causeText,
            String(cause.occurrence),
            cause.detectionControl ?? mode.detectionControl ?? "",
            String(cause.detection),
            profile?.showRpn === false
              ? ""
              : String(current?.rpn ?? chain.severity * cause.occurrence * cause.detection),
            current?.actionPriority ?? "",
            cause.characteristicId ?? "",
            characteristic?.code ?? "",
            cause.processStepId ?? "",
            cause.workElementId ?? "",
            action?.description ?? "",
            action?.ownerUserId ?? "",
            action?.dueDate ?? "",
            action?.status ?? "",
          ]);
      }
    }
  }
  for (const fn of functions.filter(
    (row) => !chains.some((chain) => chain.functionId === row.id),
  )) {
    rows.push([
      nodes.find((row) => row.id === fn.structureNodeId)?.name ?? "",
      fn.functionText,
      fn.requirement ?? "",
    ]);
  }
  for (const node of nodes.filter(
    (row) => !functions.some((fn) => fn.structureNodeId === row.id),
  )) {
    rows.push([node.name]);
  }
  return { metadata, rows };
}

async function xlsxBytes(metadata: string[][], rows: string[][]) {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet("FMEA");
  for (const row of [...metadata, [], ...rows]) sheet.addRow(row.map(safeExcel));
  sheet.getRow(metadata.length + 2).font = { bold: true };
  sheet.columns.forEach((column) => {
    column.width = 25;
  });
  sheet.views = [{ state: "frozen", ySplit: metadata.length + 2 }];
  return Buffer.from(await book.xlsx.writeBuffer());
}

async function pdfBytes(metadata: string[][], rows: string[][]) {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  let page = pdf.addPage([842, 595]),
    y = 565;
  const line = (value: string) => {
    // WinAnsi supports FR/EN accents; unsupported glyphs are visibly replaced.
    const printable = [...value]
      .map((char) => {
        try {
          font.encodeText(char);
          return char;
        } catch {
          return "?";
        }
      })
      .join("");
    for (let start = 0; start < printable.length; start += 115) {
      if (y < 35) {
        page = pdf.addPage([842, 595]);
        y = 565;
      }
      page.drawText(printable.slice(start, start + 115), {
        x: 30,
        y,
        font,
        size: 8,
        color: rgb(0.1, 0.15, 0.2),
      });
      y -= 13;
    }
  };
  for (const row of metadata) line(row.join(" | "));
  y -= 15;
  for (const row of rows) line(row.join(" | "));
  return Buffer.from(await pdf.save());
}

export async function createFmeaExport(
  db: DbExecutor,
  actor: Actor,
  input: { fmeaId: string; templateId: string },
) {
  const [template] = await db
    .select()
    .from(fmeaExportTemplates)
    .where(eq(fmeaExportTemplates.id, input.templateId))
    .limit(1);
  if (!template) throw new ServiceError("invalid_fmea_export_template", 404);
  const { metadata, rows } = await exportRows(
    db,
    actor,
    input.fmeaId,
    template.code,
    template.version,
  );
  const bytes =
    template.format === "xlsx" ? await xlsxBytes(metadata, rows) : await pdfBytes(metadata, rows);
  if (bytes.length > 10_000_000) throw new ServiceError("fmea_export_too_large", 413);
  const id = randomUUID(),
    sha256 = createHash("sha256").update(bytes).digest("hex");
  await db.transaction(async (tx) => {
    // Recheck authorization and approval before persisting the immutable artifact.
    await exportRows(tx, actor, input.fmeaId, template.code, template.version);
    await tx.insert(fmeaExportJobs).values({
      id,
      tenantId: actor.tenantId,
      fmeaId: input.fmeaId,
      templateId: template.id,
      requestedByUserId: actor.userId,
      contentBase64: bytes.toString("base64"),
      sha256,
    });
    await recordAudit(tx, {
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      action: "fmea.export.created",
      entityType: "fmea_export_job",
      entityId: id,
      metadata: {
        fmeaId: input.fmeaId,
        templateCode: template.code,
        templateVersion: template.version,
        format: template.format,
        sha256,
      },
    });
  });
  return { id, sha256 };
}

export async function listFmeaExports(db: DbExecutor, actor: Actor, fmeaId: string) {
  await accessibleFmea(db, actor, fmeaId);
  return db
    .select({
      id: fmeaExportJobs.id,
      createdAt: fmeaExportJobs.createdAt,
      sha256: fmeaExportJobs.sha256,
      code: fmeaExportTemplates.code,
      version: fmeaExportTemplates.version,
      format: fmeaExportTemplates.format,
    })
    .from(fmeaExportJobs)
    .innerJoin(fmeaExportTemplates, eq(fmeaExportJobs.templateId, fmeaExportTemplates.id))
    .where(and(eq(fmeaExportJobs.tenantId, actor.tenantId), eq(fmeaExportJobs.fmeaId, fmeaId)));
}

export async function downloadFmeaExport(db: DbExecutor, actor: Actor, jobId: string) {
  const [row] = await db
    .select({ job: fmeaExportJobs, template: fmeaExportTemplates })
    .from(fmeaExportJobs)
    .innerJoin(fmeaExportTemplates, eq(fmeaExportJobs.templateId, fmeaExportTemplates.id))
    .where(and(eq(fmeaExportJobs.id, jobId), eq(fmeaExportJobs.tenantId, actor.tenantId)))
    .limit(1);
  if (!row) throw new ServiceError("invalid_fmea_export", 404);
  await accessibleFmea(db, actor, row.job.fmeaId);
  const bytes = Buffer.from(row.job.contentBase64, "base64");
  if (createHash("sha256").update(bytes).digest("hex") !== row.job.sha256)
    throw new ServiceError("fmea_export_corrupt", 500);
  await recordAudit(db, {
    tenantId: actor.tenantId,
    actorUserId: actor.userId,
    action: "fmea.export.downloaded",
    entityType: "fmea_export_job",
    entityId: jobId,
    metadata: { fmeaId: row.job.fmeaId, sha256: row.job.sha256 },
  });
  return {
    bytes,
    format: row.template.format,
    code: row.template.code,
    version: row.template.version,
  };
}
