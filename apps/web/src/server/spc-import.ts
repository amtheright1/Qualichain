import { createHash } from "node:crypto";
import {
  spcImportCountsSchema,
  spcImportInputSchema,
  spcImportMeasurementsSchema,
} from "@qualichain/validation";
import { readIndustrialSpreadsheet } from "./industrial-spreadsheet";
import { type Actor, type DbExecutor, recordAudit, ServiceError } from "./services";
import { ingestAttributeSubgroup, ingestMeasurement, measurementProject } from "./spc-services";

export class SpcImportRowError extends ServiceError {
  constructor(
    public row: number,
    code: string,
    status = 400,
  ) {
    super(code, status);
  }
}

export async function importSpcCsv(db: DbExecutor, actor: Actor, file: File, raw: unknown) {
  const { characteristicId, instrumentId, kind } = spcImportInputSchema.parse(raw);
  const { id: projectId } = await measurementProject(db, actor, characteristicId);
  if (!file.name.toLowerCase().endsWith(".csv") || file.size > 256 * 1024) {
    throw new ServiceError("spc_import_file", 400);
  }
  const content = Buffer.from(await file.arrayBuffer());
  const { rows } = await readIndustrialSpreadsheet(file.name, content);
  const [header, ...data] = rows;
  const schema = kind === "variable" ? spcImportMeasurementsSchema : spcImportCountsSchema;
  const required = Object.keys(schema.shape);
  const headers = header?.values.map((value) => value.trim()) ?? [];
  if (
    !header ||
    !data.length ||
    data.length > 250 ||
    headers.length !== required.length ||
    new Set(headers).size !== required.length ||
    !required.every((key) => headers.includes(key))
  ) {
    throw new ServiceError("spc_import_columns", 400);
  }
  const seen = new Set<string>();
  const payloads = data.map(({ number, values }) => {
    if (values.length !== headers.length) throw new SpcImportRowError(number, "spc_import_columns");
    const raw = Object.fromEntries(headers.map((key, index) => [key, values[index]?.trim()]));
    const parsed = schema.safeParse(raw);
    if (!parsed.success) throw new SpcImportRowError(number, "spc_import_value");
    if (seen.has(parsed.data.id)) throw new SpcImportRowError(number, "spc_import_duplicate");
    seen.add(parsed.data.id);
    return { number, data: parsed.data };
  });
  return db.transaction(async (tx) => {
    let imported = 0;
    let duplicates = 0;
    for (const row of payloads) {
      const scope = { characteristicId, instrumentId };
      const clientMutationId = `csv-${createHash("sha256")
        .update(JSON.stringify([kind, scope, row.data.id]))
        .digest("hex")}`;
      const { id: sourceId, ...fields } = row.data;
      try {
        const result =
          "value" in fields
            ? await ingestMeasurement(tx, actor, {
                ...fields,
                ...scope,
                clientMutationId,
                source: "api",
                metadata: { entry: "csv", sourceId },
              })
            : await ingestAttributeSubgroup(tx, actor, { ...fields, ...scope, clientMutationId });
        if (result.duplicate) duplicates++;
        else imported++;
      } catch (error) {
        if (error instanceof ServiceError)
          throw new SpcImportRowError(row.number, error.code, error.status);
        throw error;
      }
    }
    if (imported)
      await recordAudit(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        action: "spc.series.imported",
        entityType: "characteristic",
        entityId: characteristicId,
        metadata: {
          instrumentId,
          projectId,
          kind,
          imported,
          duplicates,
          sha256: createHash("sha256").update(content).digest("hex"),
        },
      });
    return { imported, duplicates };
  });
}
