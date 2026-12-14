import { createHash, randomUUID } from "node:crypto";
import { industrialImports, industrialParties, products } from "@qualichain/db/schema";
import {
  createProductSchema,
  type ExchangeCategory,
  industrialImportConfirmationSchema,
  industrialImportPreviewSchema,
  industrialPartySchema,
} from "@qualichain/validation";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { saveIndustrialParty } from "./industrial-catalogue";
import {
  assertOrganizationReferencePermission,
  updateIndustrialArticle,
} from "./industrial-reference";
import { readIndustrialSpreadsheet, writeIndustrialSpreadsheet } from "./industrial-spreadsheet";
import { createProduct } from "./reference-services";
import { type Actor, type DbExecutor, recordAudit, ServiceError } from "./services";

const fields = {
  article: ["code", "name", "description", "itemType"],
  customer: ["code", "name", "sector", "country", "externalReference"],
  supplier: ["code", "name", "sector", "country", "externalReference"],
} as const;

const aliases: Record<string, string[]> = {
  code: ["reference", "ref", "partnumber", "codearticle", "codeclient", "codefournisseur"],
  name: ["nom", "designation", "libelle", "raison sociale"],
  description: ["commentaire", "details"],
  itemType: ["type", "nature", "typearticle"],
  sector: ["secteur"],
  country: ["pays"],
  externalReference: ["referenceexterne"],
};

const normalize = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[^a-z0-9]/gi, "")
    .toLowerCase();
const typeLabels: Record<string, string> = {
  produitfini: "finished",
  sousensemble: "assembly",
  composant: "component",
  matierepremiere: "raw_material",
  intermediaire: "intermediate",
};

type Preview = {
  rows: {
    number: number;
    code: string;
    name: string;
    errors: string[];
    data?: Record<string, unknown>;
    target?: { id: string; updatedAt: string };
  }[];
  headers: string[];
  selectedSheet: string;
};

function owner(actor: Actor) {
  return and(
    eq(industrialImports.tenantId, actor.tenantId),
    eq(industrialImports.actorUserId, actor.userId),
  );
}

export async function prepareIndustrialImport(
  db: DbExecutor,
  actor: Actor,
  file: File,
  raw: unknown,
) {
  assertOrganizationReferencePermission(actor, "reference:define");
  const { category, sheet, mapping, update } = industrialImportPreviewSchema.parse(raw);
  if (file.size > 2 * 1024 * 1024) throw new ServiceError("industrial_import_file", 400);
  const buffer = Buffer.from(await file.arrayBuffer());
  const parsed = await readIndustrialSpreadsheet(file.name, buffer, sheet);
  const [header, ...incoming] = parsed.rows;
  if (!header || header.number !== 1 || header.unsupported || !incoming.length)
    throw new ServiceError("industrial_import_file", 400);
  const columns = fields[category];
  const detected = columns.map((field) =>
    header.values.findIndex((value) =>
      [field, ...(aliases[field] ?? [])].map(normalize).includes(normalize(value)),
    ),
  );
  const indices = mapping ? mapping.split(",").map((value) => Number(value.trim()) - 1) : detected;
  const used = indices.filter((index) => index >= 0);
  if (
    indices.length !== columns.length ||
    indices.some(
      (index) => !Number.isInteger(index) || index < -1 || index >= header.values.length,
    ) ||
    new Set(used).size !== used.length
  )
    throw new ServiceError("industrial_import_mapping", 400);
  const mappingMissing = indices[0] === -1 || indices[1] === -1;
  const candidates = incoming.map((row) => {
    const values = Object.fromEntries(
      columns.map((field, index) => [field, row.values[indices[index] ?? -1]?.trim() || undefined]),
    );
    if (values.itemType)
      values.itemType = typeLabels[normalize(values.itemType)] ?? values.itemType;
    const validated =
      category === "article"
        ? createProductSchema.safeParse(values)
        : industrialPartySchema.safeParse({ ...values, kind: category });
    const code = values.code?.slice(0, 80).toUpperCase() ?? "";
    const name = values.name?.slice(0, 160) ?? "";
    const errors = [
      ...new Set(validated.error?.issues.map((issue) => String(issue.path[0] ?? "row")) ?? []),
    ];
    if (row.unsupported) errors.unshift("cell");
    if (mappingMissing) errors.unshift("mapping");
    return { number: row.number, code, name, errors, data: validated.data };
  });
  const codes = candidates.map((row) => row.code).filter(Boolean);
  const counts = new Map<string, number>();
  for (const code of codes) counts.set(code, (counts.get(code) ?? 0) + 1);
  const existing = !codes.length
    ? []
    : category === "article"
      ? await db
          .select()
          .from(products)
          .where(and(eq(products.tenantId, actor.tenantId), inArray(products.code, codes)))
      : await db
          .select()
          .from(industrialParties)
          .where(
            and(
              eq(industrialParties.tenantId, actor.tenantId),
              eq(industrialParties.kind, category),
              inArray(industrialParties.code, codes),
            ),
          );
  const matches = new Map(existing.map((row) => [row.code, row]));
  const rows: Preview["rows"] = candidates.map(({ data, errors, ...row }) => {
    const prior = matches.get(row.code);
    if ((counts.get(row.code) ?? 0) > 1) errors.push("duplicate");
    if (prior && (!update || category !== "article" || prior.status !== "active"))
      errors.push("existing");
    if (errors.length || !data) return { ...row, errors };
    const target = prior ? { id: prior.id, updatedAt: prior.updatedAt.toISOString() } : undefined;
    const article = prior && "description" in prior ? createProductSchema.parse(data) : null;
    const merged =
      article && prior && "description" in prior
        ? {
            ...article,
            description: article.description ?? prior.description ?? undefined,
            itemType:
              article.itemType ?? (prior.itemType === "unclassified" ? undefined : prior.itemType),
          }
        : data;
    return { ...row, errors, data: merged, target };
  });
  const preview: Preview = { rows, headers: header.values, selectedSheet: parsed.sheet };
  if (mappingMissing)
    return {
      id: null,
      preview,
      sheets: parsed.sheets,
      mapping: indices.map((index) => index + 1).join(","),
      importedCount: null,
    };
  const digest = createHash("sha256")
    .update(buffer)
    .update(JSON.stringify([category, parsed.sheet, indices, update]))
    .digest("hex");
  const id = randomUUID();
  return db.transaction(async (tx) => {
    await tx
      .insert(industrialImports)
      .values({
        id,
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        category,
        digest,
        preview,
      })
      .onConflictDoNothing({
        target: [
          industrialImports.tenantId,
          industrialImports.actorUserId,
          industrialImports.digest,
        ],
      });
    const [saved] = await tx
      .select()
      .from(industrialImports)
      .where(and(owner(actor), eq(industrialImports.digest, digest)));
    if (!saved) throw new ServiceError("industrial_import_conflict", 409);
    return {
      id: saved.id,
      preview: saved.preview as Preview,
      sheets: parsed.sheets,
      mapping: indices.map((index) => index + 1).join(","),
      importedCount: saved.importedCount,
    };
  });
}

export async function confirmIndustrialImport(db: DbExecutor, actor: Actor, raw: unknown) {
  assertOrganizationReferencePermission(actor, "reference:define");
  const { id, numbers } = industrialImportConfirmationSchema.parse(raw);
  return db.transaction(async (tx) => {
    const [batch] = await tx
      .select()
      .from(industrialImports)
      .where(and(owner(actor), eq(industrialImports.id, id)))
      .for("update");
    if (!batch) throw new ServiceError("industrial_import_conflict", 404);
    if (batch.completedAt) return batch.importedCount ?? 0;
    const selected = new Set(numbers);
    const rows = (batch.preview as Preview).rows.filter(
      (row) => selected.has(row.number) && row.data && !row.errors.length,
    );
    if (rows.length !== selected.size) throw new ServiceError("industrial_import_conflict", 409);
    for (const row of rows) {
      if (batch.category !== "article") {
        await saveIndustrialParty(tx, actor, row.data);
        continue;
      }
      const input = createProductSchema.parse(row.data);
      if (!row.target) {
        await createProduct(tx, actor, input);
        continue;
      }
      await updateIndustrialArticle(tx, actor, {
        ...input,
        productId: row.target.id,
        expectedUpdatedAt: new Date(row.target.updatedAt),
      });
    }
    await tx
      .update(industrialImports)
      .set({ importedCount: rows.length, completedAt: new Date() })
      .where(and(owner(actor), eq(industrialImports.id, id)));
    await recordAudit(tx, {
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      action: "reference.import_confirmed",
      entityType: "industrial_import",
      entityId: id,
      metadata: { category: batch.category, rows: rows.map((row) => row.number) },
    });
    return rows.length;
  });
}

export async function listIndustrialImports(db: DbExecutor, actor: Actor) {
  assertOrganizationReferencePermission(actor, "reference:define");
  return db
    .select({
      id: industrialImports.id,
      category: industrialImports.category,
      completedAt: industrialImports.completedAt,
      createdAt: industrialImports.createdAt,
      importedCount: industrialImports.importedCount,
    })
    .from(industrialImports)
    .where(owner(actor))
    .orderBy(desc(industrialImports.createdAt))
    .limit(30);
}

export async function exportIndustrialCatalogue(
  db: DbExecutor,
  actor: Actor,
  category: ExchangeCategory,
  mode: "template" | "sample" | "catalogue",
) {
  assertOrganizationReferencePermission(actor, "reference:read");
  const rows: string[][] = [];
  if (mode === "sample")
    rows.push(
      ["MEGA-VALID", "Élément fictif valide"],
      ["MEGA-ERROR", ""],
      ["MEGA-DUP", "Doublon A"],
      ["MEGA-DUP", "Doublon B"],
    );
  if (mode === "catalogue") {
    if (category === "article") {
      const items = await db
        .select()
        .from(products)
        .where(and(eq(products.tenantId, actor.tenantId), eq(products.status, "active")))
        .orderBy(asc(products.code))
        .limit(10001);
      for (const row of items)
        rows.push([
          row.code,
          row.name,
          row.description ?? "",
          row.itemType === "unclassified" ? "" : row.itemType,
        ]);
    } else {
      const items = await db
        .select()
        .from(industrialParties)
        .where(
          and(
            eq(industrialParties.tenantId, actor.tenantId),
            eq(industrialParties.kind, category),
            eq(industrialParties.status, "active"),
          ),
        )
        .orderBy(asc(industrialParties.code))
        .limit(10001);
      for (const row of items)
        rows.push([
          row.code,
          row.name,
          row.sector ?? "",
          row.country ?? "",
          row.externalReference ?? "",
        ]);
    }
    if (rows.length > 10000) throw new ServiceError("industrial_export_limit", 409);
  }
  return writeIndustrialSpreadsheet(fields[category], rows);
}
