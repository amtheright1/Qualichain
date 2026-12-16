import Link from "next/link";
import { notFound } from "next/navigation";
import { type IndustrialField, IndustrialForm } from "@/components/industrial-form";
import { Card, EmptyState, PageHeader } from "@/components/ui";
import { formatDateTime, formatNumber } from "@/lib/format";
import { getLocale } from "@/lib/i18n";
import { industrialLabels } from "@/lib/industrial-reference-labels";
import { UUID_PATTERN } from "@/lib/reference-workspace";
import { listIndustrialProcessSpecificationVersions } from "@/server/industrial-process-specification";
import { hasOrganizationReferencePermission } from "@/server/industrial-reference";
import { listIndustrialUnits, specificationSourceOptions } from "@/server/industrial-specification";
import { requireRequestContext } from "@/server/session";
import { ReferenceBreadcrumb } from "../../../industrial-ui";

export default async function ProcessSpecificationVersionsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { db, actor } = await requireRequestContext();
  if (!UUID_PATTERN.test(id) || !hasOrganizationReferencePermission(actor, "reference:read"))
    notFound();
  const define = hasOrganizationReferencePermission(actor, "reference:define");
  const [result, locale, units, sources] = await Promise.all([
    listIndustrialProcessSpecificationVersions(db, actor, id),
    getLocale(),
    define ? listIndustrialUnits(db, actor) : [],
    define ? specificationSourceOptions(db, actor) : ([[], []] as const),
  ]);
  if (!result) notFound();
  const { source, versions } = result;
  const latest = versions[0];
  const definition = latest?.definition ?? source;
  const fr = locale === "fr",
    tr = industrialLabels(locale);
  const title = fr ? "Versions de travail du processus" : "Process working versions";
  const number = (value: number | null) => (value == null ? undefined : String(value));
  const fields: IndustrialField[] = [
    {
      name: "name",
      label: tr("designation"),
      required: true,
      initial: latest?.name ?? source.name,
    },
    {
      name: "specificationMode",
      label: tr("specificationMode"),
      type: "select",
      initial: definition.specificationMode ?? undefined,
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
      type: "select",
      initial: (latest ? latest.unitId : source.unitId) ?? undefined,
      options: units.map((row) => ({ value: row.id, label: `${row.code} · ${row.symbol}` })),
    },
    { name: "unit", label: tr("unit"), initial: definition.unit ?? undefined },
    {
      name: "nominalValue",
      label: fr ? "Valeur nominale" : "Nominal value",
      type: "number",
      initial: number(definition.nominalValue),
    },
    {
      name: "lowerLimit",
      label: fr ? "Limite basse" : "Lower limit",
      type: "number",
      initial: number(definition.lowerLimit),
    },
    {
      name: "upperLimit",
      label: fr ? "Limite haute" : "Upper limit",
      type: "number",
      initial: number(definition.upperLimit),
    },
    {
      name: "lowerDeviation",
      label: tr("lowerDeviation"),
      type: "number",
      initial: number(definition.lowerDeviation),
    },
    {
      name: "upperDeviation",
      label: tr("upperDeviation"),
      type: "number",
      initial: number(definition.upperDeviation),
    },
    {
      name: "acceptanceCriterion",
      label: tr("criteria"),
      type: "textarea",
      initial: definition.acceptanceCriterion ?? undefined,
    },
    {
      name: "sourceReference",
      label: tr("source"),
      initial: definition.sourceReference ?? undefined,
    },
    {
      name: "documentVersionId",
      label: tr("documents"),
      type: "select",
      initial: (latest ? latest.documentVersionId : source.documentVersionId) ?? undefined,
      options: sources[0].map((row) => ({
        value: row.id,
        label: `${row.code} · V${row.version} · ${row.title}`,
      })),
    },
    {
      name: "customerRequirementId",
      label: tr("requirement"),
      type: "select",
      initial: (latest ? latest.customerRequirementId : source.customerRequirementId) ?? undefined,
      options: sources[1].map((row) => ({
        value: row.id,
        label: `${row.customer} · ${row.code} · V${row.version}`,
      })),
    },
    {
      name: "description",
      label: fr ? "Description" : "Description",
      type: "textarea",
      initial: definition.description ?? undefined,
    },
    { name: "changeReason", label: tr("reason"), type: "textarea", required: true },
  ];
  return (
    <>
      <ReferenceBreadcrumb
        locale={locale}
        items={[
          { label: tr("specifications"), href: "/reference/characteristics" },
          { label: source.code, href: `/reference/characteristics/${id}` },
          { label: title },
        ]}
      />
      <PageHeader
        title={`${source.code} · ${title}`}
        subtitle={
          fr
            ? "Les versions de travail sont rattachées à l’identité du processus. Les validations et les références des révisions produit suivent leurs propres parcours."
            : "Working versions are linked to the process identity. Product revision approvals and references follow their own workflow."
        }
      />
      <div className="stack">
        {define && (
          <Card
            title={
              fr ? "Enregistrer une nouvelle version de travail" : "Save a new working version"
            }
          >
            <IndustrialForm
              operation="processSpecificationVersion"
              locale={locale}
              key={latest?.version ?? 0}
              hidden={{ sourceSpecificationId: id, expectedVersion: String(latest?.version ?? 0) }}
              fields={fields}
            />
          </Card>
        )}
        <Card title={tr("history")}>
          {versions.length ? (
            <ul className="reference-list">
              {versions.map((version) => (
                <li key={version.id}>
                  <strong>
                    V{version.version} · {version.name}
                  </strong>
                  <p>
                    {version.definition.acceptanceCriterion ??
                      [
                        version.definition.lowerLimit,
                        version.definition.nominalValue,
                        version.definition.upperLimit,
                      ]
                        .map((item) => (item == null ? "—" : formatNumber(locale, item)))
                        .join(" / ")}{" "}
                    {version.definition.unit}
                  </p>
                  <p>{version.reason}</p>
                  <small>
                    {formatDateTime(locale, version.createdAt)} ·{" "}
                    <Link
                      className="link"
                      href={`/reference/characteristics/${version.sourceSpecificationId}`}
                    >
                      {tr("source")}
                    </Link>
                  </small>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title={tr("noRows")} />
          )}
        </Card>
      </div>
    </>
  );
}
