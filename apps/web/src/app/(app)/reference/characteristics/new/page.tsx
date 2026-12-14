import { notFound } from "next/navigation";
import { IndustrialForm } from "@/components/industrial-form";
import { AccessDenied, Card, PageHeader } from "@/components/ui";
import { createTranslator, getLocale } from "@/lib/i18n";
import { industrialLabels } from "@/lib/industrial-reference-labels";
import { type ReferenceQuery, refQuery, UUID_PATTERN } from "@/lib/reference-workspace";
import { hasOrganizationReferencePermission } from "@/server/industrial-reference";
import { listIndustrialUnits, specificationSourceOptions } from "@/server/industrial-specification";
import {
  getCharacteristic,
  listCharacteristicClasses,
  listCustomerSymbols,
  listProductRevisions,
} from "@/server/reference-services";
import { actorHasPermission } from "@/server/services";
import { requireRequestContext } from "@/server/session";
import { ReferenceBreadcrumb } from "../../industrial-ui";

export default async function NewSpecificationPage({
  searchParams,
}: {
  searchParams: Promise<ReferenceQuery>;
}) {
  const { db, actor } = await requireRequestContext();
  const query = await searchParams;
  const locale = await getLocale();
  const t = createTranslator(locale);
  const tr = industrialLabels(locale);
  const define = hasOrganizationReferencePermission(actor, "reference:define");
  if (
    actor.industrialAccess === false ||
    !actorHasPermission(actor, "reference:read") ||
    (!define && !actorHasPermission(actor, "reference:write"))
  ) {
    return (
      <AccessDenied
        title={t("common.forbiddenTitle")}
        body={t("common.forbiddenBody")}
        backLabel={t("common.backToDashboard")}
      />
    );
  }
  const previousId = refQuery(query.previous);
  if (previousId && (!define || !UUID_PATTERN.test(previousId))) notFound();
  const previous = previousId ? await getCharacteristic(db, actor, previousId) : null;
  if (previousId && !previous) notFound();
  const [revisions, classes, symbols, units, sources] = await Promise.all([
    listProductRevisions(db, actor, { productId: previous?.productId }),
    listCharacteristicClasses(db, actor),
    listCustomerSymbols(db, actor),
    define ? listIndustrialUnits(db, actor) : [],
    define ? specificationSourceOptions(db, actor) : ([[], []] as const),
  ]);
  if (
    previous &&
    !revisions.some(
      (revision) =>
        revision.id === previous.productRevisionId &&
        ["approved", "superseded"].includes(revision.status),
    )
  )
    notFound();
  const draft = revisions.filter((revision) => revision.status === "draft");
  const title = previous ? tr("successor") : tr("newSpec");
  return (
    <>
      <ReferenceBreadcrumb
        locale={locale}
        items={[
          { label: tr("specifications"), href: "/reference/characteristics" },
          { label: title },
        ]}
      />
      <PageHeader
        title={title}
        subtitle={
          previous
            ? `${previous.code} · ${previous.name} · V${previous.specificationVersion}`
            : undefined
        }
      />
      <Card>
        {define && <p>{tr("specificationGuide")}</p>}
        <IndustrialForm
          operation="specification"
          locale={locale}
          hidden={
            previous ? { previousSpecificationId: previous.id, code: previous.code } : undefined
          }
          fields={[
            {
              name: "productRevisionId",
              label: t("common.revision"),
              type: "select",
              required: true,
              initial: draft.some((row) => row.id === refQuery(query.revision))
                ? refQuery(query.revision)
                : "",
              options: draft.map((row) => ({
                value: row.id,
                label: `${row.productCode} · ${row.revision}`,
              })),
            },
            {
              name: "classId",
              label: tr("classification"),
              type: "select",
              required: true,
              initial: previous?.classId,
              options: classes
                .filter((item) => item.isActive)
                .map((item) => ({ value: item.id, label: `${item.code} · ${item.label}` })),
            },
            {
              name: "customerSymbolId",
              label: t("reference.form.characteristic.symbol"),
              type: "select",
              initial: previous?.customerSymbolId ?? undefined,
              options: symbols
                .filter((item) => item.isActive)
                .map((item) => ({ value: item.id, label: item.label })),
            },
            ...(!previous ? [{ name: "code", label: tr("code"), required: true }] : []),
            { name: "name", label: tr("designation"), initial: previous?.name, required: true },
            {
              name: "description",
              label: t("common.description"),
              type: "textarea",
              initial: previous?.description ?? undefined,
            },
            ...(define && !previous
              ? [
                  {
                    name: "kind",
                    label: tr("nature"),
                    type: "select" as const,
                    options: (["product", "process"] as const).map((value) => ({
                      value,
                      label: tr(value),
                    })),
                  },
                ]
              : []),
            {
              name: "unit",
              label: t("reference.form.characteristic.unit"),
              initial: previous?.unit ?? undefined,
            },
            ...(define
              ? [
                  {
                    name: "specificationMode",
                    label: tr("specificationMode"),
                    type: "select" as const,
                    initial: previous?.specificationMode ?? undefined,
                    options: (
                      [
                        "symmetric",
                        "asymmetric",
                        "minimum",
                        "maximum",
                        "interval",
                        "exact",
                        "qualitative",
                        "documentary",
                      ] as const
                    ).map((value) => ({ value, label: tr(value) })),
                  },
                  {
                    name: "unitId",
                    label: tr("units"),
                    type: "select" as const,
                    initial: previous?.unitId ?? undefined,
                    options: units.map((row) => ({
                      value: row.id,
                      label: `${row.code} · ${row.symbol}`,
                    })),
                  },
                  {
                    name: "lowerDeviation",
                    label: tr("lowerDeviation"),
                    type: "number" as const,
                    initial: previous?.lowerDeviation?.toString(),
                  },
                  {
                    name: "upperDeviation",
                    label: tr("upperDeviation"),
                    type: "number" as const,
                    initial: previous?.upperDeviation?.toString(),
                  },
                  {
                    name: "documentVersionId",
                    label: tr("documents"),
                    type: "select" as const,
                    initial: previous?.documentVersionId ?? undefined,
                    options: sources[0].map((row) => ({
                      value: row.id,
                      label: `${row.code} · V${row.version} · ${row.title}`,
                    })),
                  },
                  {
                    name: "customerRequirementId",
                    label: tr("requirement"),
                    type: "select" as const,
                    initial: previous?.customerRequirementId ?? undefined,
                    options: sources[1].map((row) => ({
                      value: row.id,
                      label: `${row.customer} · ${row.code} · V${row.version} · ${row.title}`,
                    })),
                  },
                ]
              : []),
            {
              name: "nominalValue",
              label: t("reference.form.characteristic.nominal"),
              type: "number",
            },
            { name: "lowerLimit", label: t("reference.form.characteristic.lower"), type: "number" },
            { name: "upperLimit", label: t("reference.form.characteristic.upper"), type: "number" },
            ...(define
              ? [
                  { name: "acceptanceCriterion", label: tr("criteria"), type: "textarea" as const },
                  { name: "sourceReference", label: tr("source") },
                ]
              : []),
            ...(previous
              ? [
                  {
                    name: "changeReason",
                    label: tr("reason"),
                    type: "textarea" as const,
                    required: true,
                  },
                ]
              : []),
          ]}
        />
      </Card>
    </>
  );
}
