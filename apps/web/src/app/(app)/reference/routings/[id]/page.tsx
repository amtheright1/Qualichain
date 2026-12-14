import {
  industrialBomLines,
  industrialBomVersions,
  industrialDocuments,
  industrialDocumentVersions,
  products,
} from "@qualichain/db/schema";
import { and, eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  type IndustrialField,
  IndustrialForm,
  IndustrialPanel,
} from "@/components/industrial-form";
import { Badge, Card, EmptyState, PageHeader } from "@/components/ui";
import { getLocale } from "@/lib/i18n";
import { industrialLabels } from "@/lib/industrial-reference-labels";
import { UUID_PATTERN } from "@/lib/reference-workspace";
import { hasOrganizationReferencePermission } from "@/server/industrial-reference";
import { getIndustrialRouting, industrialDirectory } from "@/server/industrial-routing";
import { listCharacteristics, listProcessSteps } from "@/server/reference-services";
import { requireRequestContext } from "@/server/session";
import { ReferenceBreadcrumb } from "../../industrial-ui";

export default async function RoutingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params,
    { db, actor } = await requireRequestContext();
  if (!UUID_PATTERN.test(id) || !hasOrganizationReferencePermission(actor, "reference:read"))
    notFound();
  const result = await getIndustrialRouting(db, actor, id);
  if (!result) notFound();
  const { version, operations, edges, uses, history } = result;
  const locale = await getLocale(),
    tr = industrialLabels(locale);
  const define = hasOrganizationReferencePermission(actor, "reference:define");
  const draft = define && !version.sealedAt;
  const state = { routingVersionId: id, expectedLock: String(version.lockVersion) };
  const [directory, specs, legacy, docs, bom] = await Promise.all([
    industrialDirectory(db, actor),
    listCharacteristics(db, actor, { productRevisionId: version.productRevisionId ?? undefined }),
    draft ? listProcessSteps(db, actor) : [],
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
          eq(industrialDocuments.id, industrialDocumentVersions.documentId),
          eq(industrialDocuments.tenantId, industrialDocumentVersions.tenantId),
        ),
      )
      .where(
        and(
          eq(industrialDocumentVersions.tenantId, actor.tenantId),
          eq(industrialDocumentVersions.status, "approved"),
        ),
      ),
    db
      .select({
        id: industrialBomLines.id,
        code: products.code,
        position: industrialBomLines.position,
        version: industrialBomVersions.version,
      })
      .from(industrialBomLines)
      .innerJoin(
        industrialBomVersions,
        and(
          eq(industrialBomVersions.id, industrialBomLines.bomVersionId),
          eq(industrialBomVersions.tenantId, industrialBomLines.tenantId),
        ),
      )
      .innerJoin(
        products,
        and(
          eq(products.id, industrialBomLines.componentId),
          eq(products.tenantId, industrialBomLines.tenantId),
        ),
      )
      .where(
        and(
          eq(industrialBomLines.tenantId, actor.tenantId),
          eq(industrialBomVersions.productId, version.productId),
          eq(industrialBomVersions.status, "sealed"),
          version.productRevisionId
            ? eq(industrialBomVersions.productRevisionId, version.productRevisionId)
            : undefined,
        ),
      ),
  ]);
  const stationOptions = directory.locations
    .filter((row) => row.siteId === version.siteId && row.kind === "station")
    .map((row) => ({ value: row.id, label: `${row.code} · ${row.name}` }));
  const opOptions = operations.map((row) => ({
    value: row.id,
    label: `${row.sequence} · ${row.code} · ${row.name}`,
  }));
  const targets = [
    ...directory.resources
      .filter((row) => row.siteId === version.siteId)
      .map((row) => ({
        value: `resource:${row.id}`,
        label: `${tr(row.kind)} · ${row.code} · ${row.name}`,
        active: row.status === "active",
      })),
    ...directory.instruments
      .filter((row) => row.siteId === version.siteId)
      .map((row) => ({
        value: `instrument:${row.id}`,
        label: `${tr("instrument")} · ${row.code} · ${row.name}`,
        active: row.status === "active",
      })),
    ...specs
      .filter((row) => row.productId === version.productId)
      .map((row) => ({
        value: `specification:${row.id}`,
        label: `${row.code} · ${row.name} / V${row.specificationVersion}`,
        active: true,
      })),
    ...docs.map((row) => ({
      value: `document:${row.id}`,
      label: `${tr("documents")} · ${row.code} / V${row.version}`,
      active: true,
    })),
    ...bom.map((row) => ({
      value: `bom:${row.id}`,
      label: `${tr("bom")} · ${row.code} / V${row.version} · ${row.position}`,
      active: true,
    })),
  ];
  function fields(operation?: (typeof operations)[number]): IndustrialField[] {
    return [
      {
        name: "sequence",
        label: tr("sequence"),
        type: "number",
        required: true,
        min: "1",
        initial: String(operation?.sequence ?? (operations.at(-1)?.sequence ?? 0) + 10),
      },
      { name: "code", label: tr("code"), required: true, initial: operation?.code },
      { name: "name", label: tr("designation"), required: true, initial: operation?.name },
      {
        name: "cycleSeconds",
        label: tr("cycle"),
        type: "number",
        min: "0",
        initial: operation?.cycleSeconds == null ? undefined : String(operation.cycleSeconds),
      },
      {
        name: "workstationId",
        label: tr("station"),
        type: "select",
        options: stationOptions,
        initial: operation?.workstationId ?? undefined,
      },
      {
        name: "sourceStepId",
        label: tr("legacyStep"),
        type: "select",
        initial: operation?.sourceStepId ?? undefined,
        options: legacy
          .filter(
            (step) =>
              !version.productRevisionId || step.productRevisionId === version.productRevisionId,
          )
          .map((step) => ({
            value: step.id,
            label: `${step.processCode} · ${step.code} · ${step.name}`,
          })),
      },
    ];
  }
  return (
    <>
      <ReferenceBreadcrumb
        locale={locale}
        items={[{ label: tr("routings"), href: "/reference/routings" }, { label: result.code }]}
      />
      <PageHeader
        title={`${result.name} · V${version.version}`}
        eyebrow={`${result.productCode} · ${result.site}`}
        subtitle={version.reason}
        actions={
          <div className="industrial-toolbar">
            {draft && (
              <IndustrialPanel title={tr("addOperation")} locale={locale}>
                <IndustrialForm
                  operation="routingOperation"
                  locale={locale}
                  hidden={state}
                  fields={fields()}
                />
              </IndustrialPanel>
            )}
            {draft && operations.length > 0 && (
              <IndustrialPanel title={tr("routingSeal")} locale={locale}>
                <IndustrialForm
                  operation="routingSeal"
                  locale={locale}
                  hidden={state}
                  fields={[]}
                  submitLabel={tr("routingSeal")}
                />
              </IndustrialPanel>
            )}
            {define && version.sealedAt && history[0]?.version.id === id && (
              <IndustrialPanel title={tr("routingNext")} locale={locale}>
                <IndustrialForm
                  operation="routingCreate"
                  locale={locale}
                  hidden={{
                    routingId: version.routingId,
                    expectedVersion: String(version.version),
                  }}
                  fields={[
                    { name: "reason", label: tr("reason"), type: "textarea", required: true },
                  ]}
                />
              </IndustrialPanel>
            )}
          </div>
        }
      />
      <div className="stack">
        <div className="industrial-toolbar">
          <Badge>{tr(version.sealedAt ? "bomSealed" : "bomDraft")}</Badge>
          {history
            .filter((row) => row.version.id !== id)
            .map((row) => (
              <Link
                key={row.version.id}
                href={`/reference/routings/${row.version.id}`}
                className="revision-chip"
              >
                V{row.version.version}
              </Link>
            ))}
        </div>
        <Card title={tr("operations")}>
          {operations.length ? (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>{tr("sequence")}</th>
                    <th>{tr("designation")}</th>
                    <th>{tr("cycle")}</th>
                    <th>{tr("station")}</th>
                    <th>{tr("means")}</th>
                    {draft && <th>{tr("editOperation")}</th>}
                  </tr>
                </thead>
                <tbody>
                  {operations.map((row) => (
                    <tr key={row.id}>
                      <td>{row.sequence}</td>
                      <td>
                        {row.code} · {row.name}
                      </td>
                      <td>{row.cycleSeconds ?? "—"}</td>
                      <td>
                        {stationOptions.find((item) => item.value === row.workstationId)?.label ??
                          "—"}
                      </td>
                      <td>
                        {uses
                          .filter((item) => item.operationId === row.id)
                          .map((item) => {
                            const key = item.resourceId
                              ? `resource:${item.resourceId}`
                              : item.instrumentId
                                ? `instrument:${item.instrumentId}`
                                : item.specificationId
                                  ? `specification:${item.specificationId}`
                                  : item.documentVersionId
                                    ? `document:${item.documentVersionId}`
                                    : `bom:${item.bomLineId}`;
                            return (
                              <div key={item.id}>
                                {targets.find((target) => target.value === key)?.label ??
                                  key.split(":")[1]}
                              </div>
                            );
                          })}
                      </td>
                      {draft && (
                        <td>
                          <div className="industrial-toolbar">
                            <IndustrialPanel title={tr("editOperation")} locale={locale}>
                              <IndustrialForm
                                operation="routingOperation"
                                locale={locale}
                                hidden={{ ...state, operationId: row.id }}
                                fields={fields(row)}
                              />
                            </IndustrialPanel>
                            <IndustrialPanel title={tr("operationUsage")} locale={locale}>
                              <IndustrialForm
                                operation="routingUse"
                                locale={locale}
                                hidden={{ ...state, operationId: row.id }}
                                fields={[
                                  {
                                    name: "target",
                                    label: tr("operationUsage"),
                                    type: "select",
                                    required: true,
                                    options: targets.filter((item) => item.active),
                                  },
                                ]}
                              />
                            </IndustrialPanel>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState title={tr("noRows")} />
          )}
        </Card>
        <Card
          title={tr("routingLinks")}
          actions={
            draft &&
            operations.length > 1 && (
              <IndustrialPanel title={tr("routingLink")} locale={locale}>
                <IndustrialForm
                  operation="routingEdge"
                  locale={locale}
                  hidden={state}
                  fields={[
                    {
                      name: "fromId",
                      label: tr("fromOperation"),
                      type: "select",
                      options: opOptions,
                      required: true,
                    },
                    {
                      name: "toId",
                      label: tr("toOperation"),
                      type: "select",
                      options: opOptions,
                      required: true,
                    },
                    {
                      name: "kind",
                      label: tr("type"),
                      type: "select",
                      required: true,
                      options: (["sequence", "decision", "parallel", "rework"] as const).map(
                        (value) => ({ value, label: tr(value) }),
                      ),
                    },
                    { name: "label", label: tr("designation") },
                  ]}
                />
              </IndustrialPanel>
            )
          }
        >
          {edges.length ? (
            <ul className="reference-list">
              {edges.map((edge) => (
                <li key={edge.id}>
                  {opOptions.find((item) => item.value === edge.fromId)?.label} →{" "}
                  {opOptions.find((item) => item.value === edge.toId)?.label} ·{" "}
                  <Badge>{tr(edge.kind)}</Badge> {edge.label}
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
