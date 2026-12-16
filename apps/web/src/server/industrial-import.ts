import { createHash, randomUUID } from "node:crypto";
import {
  industrialFamilies,
  industrialImports,
  industrialParties,
  industrialResources,
  industrialUnits,
  products,
  sites,
} from "@qualichain/db/schema";
import {
  createProductSchema,
  type ExchangeCategory,
  industrialExchangeColumns,
  industrialFamilySchema,
  industrialImportConfirmationSchema,
  industrialImportPreviewSchema,
  industrialPartySchema,
  industrialResourceSchema,
  industrialUnitSchema,
} from "@qualichain/validation";
import { and, asc, desc, eq, inArray, ne } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import {
  confirmBomExchangeRows,
  exportBomExchangeRows,
  prepareBomExchangeRows,
} from "./industrial-bom-exchange";
import { createIndustrialFamily, saveIndustrialParty } from "./industrial-catalogue";
import { writeIndustrialCataloguePdf } from "./industrial-catalogue-pdf";
import {
  assertOrganizationReferencePermission,
  updateIndustrialArticle,
} from "./industrial-reference";
import { createIndustrialResource } from "./industrial-routing";
import {
  confirmRoutingExchangeRows,
  exportRoutingExchangeRows,
  prepareRoutingExchangeRows,
} from "./industrial-routing-exchange";
import { createIndustrialUnit } from "./industrial-specification";
import {
  confirmSpecificationExchangeRows,
  exportSpecificationExchangeRows,
  prepareSpecificationExchangeRows,
} from "./industrial-specification-exchange";
import { readIndustrialSpreadsheet, writeIndustrialSpreadsheet } from "./industrial-spreadsheet";
import { createProduct } from "./reference-services";
import { type Actor, type DbExecutor, recordAudit, ServiceError } from "./services";

const aliases: Record<string, string[]> = {
  code: ["reference", "ref", "partnumber", "codearticle", "codeclient", "codefournisseur"],
  name: ["nom", "designation", "libelle", "raison sociale"],
  description: ["commentaire", "details"],
  itemType: ["type", "nature", "typearticle"],
  sector: ["secteur"],
  country: ["pays"],
  externalReference: ["referenceexterne"],
  parentCode: ["parent", "codeparent"],
  symbol: ["symbole"],
  dimension: ["grandeur"],
  scaleToBase: ["facteur", "facteurconversion"],
  siteCode: ["site", "codesite"],
  kind: ["type", "nature"],
  details: ["description", "commentaire"],
  parentRevision: ["revisionparente"],
  bomVersion: ["versionnomenclature"],
  componentCode: ["composant", "codecomposant"],
  quantity: ["quantite"],
  unitCode: ["unite", "codeunite"],
  componentRevision: ["revisioncomposant"],
  childBomVersion: ["versionnomenclatureenfant"],
  articleCode: ["article", "codearticle"],
  revision: ["revisionarticle"],
  classCode: ["classe", "codeclasse"],
  specificationMode: ["modespecification", "tolerance"],
  routingCode: ["gamme", "codegamme"],
  routingVersion: ["versiongamme"],
  rowType: ["typeligne"],
  operationCode: ["operation", "codeoperation"],
  workstationCode: ["poste", "codeposte"],
  fromCode: ["depuis", "codedepart"],
  toCode: ["vers", "codearrivee"],
  edgeKind: ["typetransition"],
};

const exchanges = {
  bom: {
    required: 7,
    prepare: prepareBomExchangeRows,
    confirm: confirmBomExchangeRows,
    export: exportBomExchangeRows,
  },
  specification: {
    required: 5,
    prepare: prepareSpecificationExchangeRows,
    confirm: confirmSpecificationExchangeRows,
    export: exportSpecificationExchangeRows,
  },
  routing: {
    required: 5,
    prepare: prepareRoutingExchangeRows,
    confirm: confirmRoutingExchangeRows,
    export: exportRoutingExchangeRows,
  },
};

type StructuralCategory = keyof typeof exchanges;
type CatalogueCategory = Exclude<ExchangeCategory, StructuralCategory>;

function isStructuralCategory(category: ExchangeCategory): category is StructuralCategory {
  return Object.hasOwn(exchanges, category);
}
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

async function lookupImportReferences(
  db: DbExecutor,
  tenantId: string,
  category: CatalogueCategory,
) {
  if (category === "family") {
    const families = await db
      .select({ id: industrialFamilies.id, code: industrialFamilies.code })
      .from(industrialFamilies)
      .where(
        and(eq(industrialFamilies.tenantId, tenantId), eq(industrialFamilies.archived, false)),
      );
    return new Map(families.map((row) => [row.code, row.id]));
  }
  if (category === "resource") {
    const locations = await db
      .select({ id: sites.id, code: sites.code })
      .from(sites)
      .where(and(eq(sites.tenantId, tenantId), eq(sites.status, "active")));
    return new Map(locations.map((row) => [row.code, row.id]));
  }
  return new Map<string, string>();
}

function validateImportRow(
  category: CatalogueCategory,
  values: Record<string, string | undefined>,
  references: Map<string, string>,
) {
  switch (category) {
    case "article":
      return createProductSchema.safeParse(values);
    case "family":
      return industrialFamilySchema.safeParse({
        ...values,
        parentId: values.parentCode ? references.get(values.parentCode.toUpperCase()) : undefined,
      });
    case "unit":
      return industrialUnitSchema.safeParse(values);
    case "resource":
      return industrialResourceSchema.safeParse({
        ...values,
        siteId: references.get(values.siteCode?.toUpperCase() ?? ""),
      });
    default:
      return industrialPartySchema.safeParse({ ...values, kind: category });
  }
}

async function matchingImportRows(
  db: DbExecutor,
  tenantId: string,
  category: CatalogueCategory,
  codes: string[],
): Promise<{ code: string; article?: typeof products.$inferSelect }[]> {
  if (!codes.length) return [];
  switch (category) {
    case "article":
      return (
        await db
          .select()
          .from(products)
          .where(and(eq(products.tenantId, tenantId), inArray(products.code, codes)))
      ).map((article) => ({ code: article.code, article }));
    case "family":
      return db
        .select({ code: industrialFamilies.code })
        .from(industrialFamilies)
        .where(
          and(eq(industrialFamilies.tenantId, tenantId), inArray(industrialFamilies.code, codes)),
        );
    case "unit":
      return db
        .select({ code: industrialUnits.code })
        .from(industrialUnits)
        .where(and(eq(industrialUnits.tenantId, tenantId), inArray(industrialUnits.code, codes)));
    case "resource":
      return db
        .select({ code: industrialResources.code })
        .from(industrialResources)
        .where(
          and(eq(industrialResources.tenantId, tenantId), inArray(industrialResources.code, codes)),
        );
    default:
      return db
        .select({ code: industrialParties.code })
        .from(industrialParties)
        .where(
          and(
            eq(industrialParties.tenantId, tenantId),
            eq(industrialParties.kind, category),
            inArray(industrialParties.code, codes),
          ),
        );
  }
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
  if (header?.number !== 1 || header.unsupported || !incoming.length)
    throw new ServiceError("industrial_import_file", 400);
  const columns = industrialExchangeColumns[category];
  const headerNames = header.values.map(normalize);
  const detected = columns.map((field) => {
    const exact = headerNames.indexOf(normalize(field));
    if (exact >= 0) return exact;
    const alternatives = (aliases[field] ?? [])
      .map(normalize)
      .filter((name) => field !== "code" || category !== "specification" || name !== "codearticle");
    return headerNames.findIndex((name) => alternatives.includes(name));
  });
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
  const requiredCount = isStructuralCategory(category)
    ? exchanges[category].required
    : category === "unit" || category === "resource"
      ? 4
      : 2;
  const mappingMissing = indices.slice(0, requiredCount).includes(-1);
  const valuesByRow = incoming.map((row) =>
    Object.fromEntries(
      columns.map((field, index) => [
        field,
        row.unsupported && isStructuralCategory(category)
          ? undefined
          : row.values[indices[index] ?? -1]?.trim() || undefined,
      ]),
    ),
  );
  let rows: Preview["rows"];
  if (isStructuralCategory(category)) {
    const prepared = await exchanges[category].prepare(db, actor, valuesByRow);
    rows = prepared.map((candidate, index) => {
      const source = incoming[index];
      if (!source) throw new ServiceError("industrial_import_file", 400);
      const errors = [...candidate.errors];
      if (source.unsupported) errors.unshift("cell");
      if (mappingMissing) errors.unshift("mapping");
      return {
        ...candidate,
        number: source.number,
        errors,
        data: errors.length ? undefined : candidate.data,
      };
    });
  } else {
    rows = await prepareCatalogueRows(
      db,
      actor,
      category,
      incoming,
      valuesByRow,
      mappingMissing,
      update,
    );
  }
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

async function prepareCatalogueRows(
  db: DbExecutor,
  actor: Actor,
  category: CatalogueCategory,
  incoming: { number: number; unsupported?: boolean }[],
  valuesByRow: Record<string, string | undefined>[],
  mappingMissing: boolean,
  update: boolean,
): Promise<Preview["rows"]> {
  const references = await lookupImportReferences(db, actor.tenantId, category);
  const candidates = incoming.map((row, index) => {
    const values = valuesByRow[index] ?? {};
    if (values.itemType)
      values.itemType = typeLabels[normalize(values.itemType)] ?? values.itemType;
    const validated = validateImportRow(category, values, references);
    const code = values.code?.slice(0, 80).toUpperCase() ?? "";
    const name = (values.name ?? values.symbol)?.slice(0, 160) ?? "";
    const errors = [
      ...new Set(
        validated.error?.issues.map((issue) =>
          issue.path[0] === "siteId" ? "siteCode" : String(issue.path[0] ?? "row"),
        ) ?? [],
      ),
    ];
    if (
      category === "family" &&
      values.parentCode &&
      !references.has(values.parentCode.toUpperCase())
    )
      errors.push("parentCode");
    if (row.unsupported) errors.unshift("cell");
    if (mappingMissing) errors.unshift("mapping");
    return { number: row.number, code, name, errors, data: validated.data };
  });
  const codes = candidates.map((row) => row.code).filter(Boolean);
  const counts = new Map<string, number>();
  for (const code of codes) counts.set(code, (counts.get(code) ?? 0) + 1);
  const existing = await matchingImportRows(db, actor.tenantId, category, codes);
  const matches = new Map(existing.map((row) => [row.code, row]));
  return candidates.map(({ data, errors, ...row }) => {
    const prior = matches.get(row.code);
    if ((counts.get(row.code) ?? 0) > 1) errors.push("duplicate");
    if (prior && (!update || prior.article?.status !== "active")) errors.push("existing");
    if (errors.length || !data) return { ...row, errors };
    const current = prior?.article;
    const target = current
      ? { id: current.id, updatedAt: current.updatedAt.toISOString() }
      : undefined;
    const article = current ? createProductSchema.parse(data) : null;
    const merged =
      article && current
        ? {
            ...article,
            description: article.description ?? current.description ?? undefined,
            itemType:
              article.itemType ??
              (current.itemType === "unclassified" ? undefined : current.itemType),
          }
        : data;
    return { ...row, errors, data: merged, target };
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
    if (isStructuralCategory(batch.category))
      await exchanges[batch.category].confirm(tx, actor, rows);
    else
      for (const row of rows) {
        if (batch.category !== "article") {
          const create = {
            customer: saveIndustrialParty,
            supplier: saveIndustrialParty,
            family: createIndustrialFamily,
            unit: createIndustrialUnit,
            resource: createIndustrialResource,
          }[batch.category];
          await create(tx, actor, row.data);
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
  format: "xlsx" | "pdf" = "xlsx",
  locale: "fr" | "en" = "fr",
) {
  assertOrganizationReferencePermission(actor, "reference:read");
  const rows: string[][] = [];
  if (mode === "sample" && category === "bom") {
    rows.push(["EXAMPLE-PARENT", "A", "1", "10", "EXAMPLE-ASSEMBLY", "2", "EA", "B", "1"]);
  } else if (mode === "sample" && category === "specification") {
    rows.push([
      "EXAMPLE-ARTICLE",
      "A",
      "DIAMETER",
      "Example diameter",
      "SC",
      "product",
      "interval",
      "MM",
      "",
      "10",
      "9.9",
      "10.1",
    ]);
  } else if (mode === "sample" && category === "routing") {
    rows.push(
      [
        "EXAMPLE-ARTICLE",
        "TEST-SITE",
        "EXAMPLE-ROUTE",
        "1",
        "operation",
        "OP10",
        "Example operation",
        "10",
      ],
      [
        "EXAMPLE-ARTICLE",
        "TEST-SITE",
        "EXAMPLE-ROUTE",
        "1",
        "operation",
        "OP20",
        "Example inspection",
        "20",
      ],
      [
        "EXAMPLE-ARTICLE",
        "TEST-SITE",
        "EXAMPLE-ROUTE",
        "1",
        "edge",
        "",
        "",
        "",
        "",
        "",
        "OP10",
        "OP20",
        "sequence",
      ],
    );
  } else if (mode === "sample") {
    const sampleTail =
      category === "unit"
        ? ["LENGTH", "0.01"]
        : category === "resource"
          ? ["TEST-SITE", "equipment"]
          : [];
    rows.push(
      ["MEGA-VALID", category === "unit" ? "cm" : "Élément fictif valide", ...sampleTail],
      ["MEGA-ERROR", "", ...sampleTail],
      ["MEGA-DUP", "Doublon A", ...sampleTail],
      ["MEGA-DUP", "Doublon B", ...sampleTail],
    );
  }
  if (mode === "catalogue") {
    if (isStructuralCategory(category)) {
      rows.push(...(await exchanges[category].export(db, actor)));
    } else if (category === "article") {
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
    } else if (category === "family") {
      const parent = alias(industrialFamilies, "parent_family");
      const items = await db
        .select({
          code: industrialFamilies.code,
          name: industrialFamilies.name,
          parent: parent.code,
        })
        .from(industrialFamilies)
        .leftJoin(
          parent,
          and(
            eq(parent.tenantId, industrialFamilies.tenantId),
            eq(parent.id, industrialFamilies.parentId),
          ),
        )
        .where(eq(industrialFamilies.tenantId, actor.tenantId))
        .orderBy(asc(industrialFamilies.code))
        .limit(10001);
      for (const row of items) rows.push([row.code, row.name, row.parent ?? ""]);
    } else if (category === "unit") {
      const items = await db
        .select()
        .from(industrialUnits)
        .where(eq(industrialUnits.tenantId, actor.tenantId))
        .orderBy(asc(industrialUnits.code))
        .limit(10001);
      for (const row of items) rows.push([row.code, row.symbol, row.dimension, row.scaleToBase]);
    } else if (category === "resource") {
      const items = await db
        .select({
          code: industrialResources.code,
          name: industrialResources.name,
          siteCode: sites.code,
          kind: industrialResources.kind,
          details: industrialResources.details,
        })
        .from(industrialResources)
        .innerJoin(
          sites,
          and(
            eq(sites.id, industrialResources.siteId),
            eq(sites.tenantId, industrialResources.tenantId),
          ),
        )
        .where(
          and(
            eq(industrialResources.tenantId, actor.tenantId),
            ne(industrialResources.status, "archived"),
          ),
        )
        .orderBy(asc(industrialResources.code))
        .limit(10001);
      for (const row of items)
        rows.push([row.code, row.name, row.siteCode, row.kind, row.details ?? ""]);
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
  const columns = industrialExchangeColumns[category];
  if (format === "pdf") return writeIndustrialCataloguePdf(category, columns, rows, locale);
  return writeIndustrialSpreadsheet(columns, rows);
}
