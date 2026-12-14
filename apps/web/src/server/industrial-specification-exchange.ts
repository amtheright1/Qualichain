import {
  characteristicClasses,
  characteristicIdentities,
  characteristics,
  industrialDocuments,
  industrialDocumentVersions,
  industrialUnits,
  productRevisions,
  products,
} from "@qualichain/db/schema";
import { createCharacteristicSchema } from "@qualichain/validation";
import { and, asc, eq, inArray } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { createCharacteristic } from "./reference-services";
import { type Actor, type DbExecutor, ServiceError } from "./services";

type Cells = Record<string, string | undefined>;
const code = (value?: string) => value?.toUpperCase() ?? "";
const key = (...parts: (string | number)[]) => JSON.stringify(parts);

export async function prepareSpecificationExchangeRows(
  db: DbExecutor,
  actor: Actor,
  rows: Cells[],
) {
  const tenantId = actor.tenantId;
  const articleCodes = [...new Set(rows.map((row) => code(row.articleCode)))];
  const [revisions, classes, units, documents, specifications] = await Promise.all([
    db
      .select({ code: products.code, revision: productRevisions })
      .from(productRevisions)
      .innerJoin(
        products,
        and(eq(products.tenantId, tenantId), eq(products.id, productRevisions.productId)),
      )
      .where(
        and(
          eq(productRevisions.tenantId, tenantId),
          eq(products.status, "active"),
          inArray(products.code, articleCodes),
        ),
      ),
    db
      .select()
      .from(characteristicClasses)
      .where(
        and(
          eq(characteristicClasses.tenantId, tenantId),
          inArray(
            characteristicClasses.code,
            rows.map((row) => code(row.classCode)),
          ),
        ),
      ),
    db
      .select()
      .from(industrialUnits)
      .where(
        and(
          eq(industrialUnits.tenantId, tenantId),
          inArray(
            industrialUnits.code,
            rows.map((row) => code(row.unitCode)),
          ),
        ),
      ),
    db
      .select({
        id: industrialDocumentVersions.id,
        code: industrialDocuments.code,
        version: industrialDocumentVersions.version,
      })
      .from(industrialDocumentVersions)
      .innerJoin(
        industrialDocuments,
        and(
          eq(industrialDocuments.tenantId, tenantId),
          eq(industrialDocuments.id, industrialDocumentVersions.documentId),
        ),
      )
      .where(
        and(
          eq(industrialDocumentVersions.tenantId, tenantId),
          eq(industrialDocumentVersions.status, "approved"),
          inArray(
            industrialDocuments.code,
            rows.map((row) => code(row.documentCode)),
          ),
        ),
      ),
    db
      .select({
        id: characteristics.id,
        productId: characteristics.productId,
        code: characteristics.code,
        revisionId: characteristics.productRevisionId,
        kind: characteristicIdentities.kind,
        version: characteristics.specificationVersion,
      })
      .from(characteristics)
      .innerJoin(
        products,
        and(eq(products.tenantId, tenantId), eq(products.id, characteristics.productId)),
      )
      .innerJoin(
        characteristicIdentities,
        and(
          eq(characteristicIdentities.tenantId, tenantId),
          eq(characteristicIdentities.id, characteristics.identityId),
        ),
      )
      .where(
        and(
          eq(characteristics.tenantId, tenantId),
          inArray(products.code, articleCodes),
          inArray(
            characteristics.code,
            rows.map((row) => code(row.code)),
          ),
        ),
      ),
  ]);
  const byRevision = new Map(
    revisions.map((row) => [key(row.code, row.revision.revision), row.revision]),
  );
  const classIds = new Map(classes.map((row) => [row.code, row.id]));
  const unitIds = new Map(units.map((row) => [row.code, row.id]));
  const documentIds = new Map(documents.map((row) => [key(row.code, row.version), row.id]));
  const specs = new Map(specifications.map((row) => [key(row.revisionId, row.code), row]));
  const latest = new Map<string, (typeof specifications)[number]>();
  for (const row of specifications) {
    const id = key(row.productId, row.code);
    if ((latest.get(id)?.version ?? 0) < row.version) latest.set(id, row);
  }
  const rowKeys = rows.map((row) => key(code(row.articleCode), code(row.revision), code(row.code)));
  const counts = new Map<string, number>();
  for (const id of rowKeys) counts.set(id, (counts.get(id) ?? 0) + 1);
  return rows.map((row, index) => {
    const errors = new Set<string>();
    const article = code(row.articleCode);
    const specification = code(row.code);
    const revision = byRevision.get(key(article, code(row.revision)));
    const previousRevision = byRevision.get(key(article, code(row.previousRevision)));
    const previous = previousRevision && specs.get(key(previousRevision.id, specification));
    const recent = revision && latest.get(key(revision.productId, specification));
    const unitId = unitIds.get(code(row.unitCode));
    const documentVersionId = documentIds.get(
      key(code(row.documentCode), Number(row.documentVersion)),
    );
    if (revision?.status !== "draft") errors.add("specificationDraft");
    if (row.unitCode && !unitId) errors.add("unitCode");
    if ((row.documentCode || row.documentVersion) && !documentVersionId)
      errors.add("documentVersionId");
    if (revision && specs.has(key(revision.id, specification))) errors.add("existing");
    if (row.previousRevision) {
      if (
        !previous ||
        recent?.id !== previous.id ||
        !["approved", "superseded"].includes(previousRevision?.status ?? "")
      ) {
        errors.add("previousRevision");
      }
      if (!row.changeReason) errors.add("changeReason");
      if (previous && row.kind && row.kind !== previous.kind) errors.add("kind");
    } else {
      if (recent) errors.add("previousRevision");
      if (!row.kind) errors.add("kind");
    }
    if ((counts.get(rowKeys[index] ?? "") ?? 0) > 1) errors.add("duplicate");
    const parsed = createCharacteristicSchema.safeParse({
      ...row,
      productRevisionId: revision?.id,
      classId: classIds.get(code(row.classCode)),
      kind: row.previousRevision ? undefined : row.kind,
      unitId,
      documentVersionId,
      previousSpecificationId: previous?.id,
    });
    for (const issue of parsed.error?.issues ?? []) {
      const field = String(issue.path[0] ?? "row");
      errors.add(
        field === "productRevisionId"
          ? "specificationDraft"
          : field === "classId"
            ? "classCode"
            : field,
      );
    }
    return {
      code: specification,
      name: (row.name ?? "").slice(0, 160),
      errors: [...errors],
      data: parsed.data,
    };
  });
}

export async function confirmSpecificationExchangeRows(
  db: DbExecutor,
  actor: Actor,
  rows: { data?: Record<string, unknown> }[],
) {
  const inputs = rows.map((row) => createCharacteristicSchema.parse(row.data));
  const locked = await db
    .select({ id: productRevisions.id, status: productRevisions.status })
    .from(productRevisions)
    .where(
      and(
        eq(productRevisions.tenantId, actor.tenantId),
        inArray(
          productRevisions.id,
          inputs.map((input) => input.productRevisionId),
        ),
      ),
    )
    .orderBy(asc(productRevisions.id))
    .for("update");
  const drafts = new Set(locked.filter((row) => row.status === "draft").map((row) => row.id));
  if (inputs.some((input) => !drafts.has(input.productRevisionId))) {
    throw new ServiceError("product_revision_locked", 409);
  }
  for (const input of inputs) await createCharacteristic(db, actor, input);
}

export async function exportSpecificationExchangeRows(db: DbExecutor, actor: Actor) {
  const predecessor = alias(characteristics, "predecessor");
  const priorRevision = alias(productRevisions, "prior_revision");
  const tenantId = actor.tenantId;
  const rows = await db
    .select({
      article: products.code,
      revision: productRevisions.revision,
      specification: characteristics,
      kind: characteristicIdentities.kind,
      classCode: characteristicClasses.code,
      unitCode: industrialUnits.code,
      documentCode: industrialDocuments.code,
      documentVersion: industrialDocumentVersions.version,
      priorRevision: priorRevision.revision,
    })
    .from(characteristics)
    .innerJoin(
      products,
      and(eq(products.tenantId, tenantId), eq(products.id, characteristics.productId)),
    )
    .innerJoin(
      productRevisions,
      and(
        eq(productRevisions.tenantId, tenantId),
        eq(productRevisions.id, characteristics.productRevisionId),
      ),
    )
    .innerJoin(
      characteristicClasses,
      and(
        eq(characteristicClasses.tenantId, tenantId),
        eq(characteristicClasses.id, characteristics.classId),
      ),
    )
    .innerJoin(
      characteristicIdentities,
      and(
        eq(characteristicIdentities.tenantId, tenantId),
        eq(characteristicIdentities.id, characteristics.identityId),
      ),
    )
    .leftJoin(
      industrialUnits,
      and(eq(industrialUnits.tenantId, tenantId), eq(industrialUnits.id, characteristics.unitId)),
    )
    .leftJoin(
      industrialDocumentVersions,
      and(
        eq(industrialDocumentVersions.tenantId, tenantId),
        eq(industrialDocumentVersions.id, characteristics.documentVersionId),
      ),
    )
    .leftJoin(
      industrialDocuments,
      and(
        eq(industrialDocuments.tenantId, tenantId),
        eq(industrialDocuments.id, industrialDocumentVersions.documentId),
      ),
    )
    .leftJoin(
      predecessor,
      and(
        eq(predecessor.tenantId, tenantId),
        eq(predecessor.id, characteristics.previousSpecificationId),
      ),
    )
    .leftJoin(
      priorRevision,
      and(
        eq(priorRevision.tenantId, tenantId),
        eq(priorRevision.id, predecessor.productRevisionId),
      ),
    )
    .where(and(eq(characteristics.tenantId, tenantId), eq(products.status, "active")))
    .orderBy(asc(products.code), asc(productRevisions.revision), asc(characteristics.code))
    .limit(10001);
  return rows.map(
    ({
      article,
      revision,
      specification: spec,
      kind,
      classCode,
      unitCode,
      documentCode,
      documentVersion,
      priorRevision: previousRevision,
    }) =>
      [
        article,
        revision,
        spec.code,
        spec.name,
        classCode,
        kind,
        spec.specificationMode,
        unitCode,
        spec.unit,
        spec.nominalValue,
        spec.lowerLimit,
        spec.upperLimit,
        spec.lowerDeviation,
        spec.upperDeviation,
        spec.acceptanceCriterion,
        documentCode,
        documentVersion,
        previousRevision,
        spec.changeReason,
        spec.description,
        spec.sourceReference,
      ].map((value) => String(value ?? "")),
  );
}
