import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import {
  type IndustrialField,
  IndustrialForm,
  IndustrialPanel,
} from "@/components/industrial-form";
import { Badge, Card, EmptyState, PageHeader } from "@/components/ui";
import { formatDateTime, formatNumber } from "@/lib/format";
import { getLocale } from "@/lib/i18n";
import { industrialLabels } from "@/lib/industrial-reference-labels";
import { UUID_PATTERN } from "@/lib/reference-workspace";
import { getIndustrialBom, listIndustrialBoms } from "@/server/industrial-bom";
import { hasOrganizationReferencePermission } from "@/server/industrial-reference";
import { listProductRevisions, listProducts } from "@/server/reference-services";
import { requireRequestContext } from "@/server/session";
import { ReferenceBreadcrumb } from "../../industrial-ui";

export default async function BomPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params,
    { db, actor } = await requireRequestContext();
  if (!UUID_PATTERN.test(id) || !hasOrganizationReferencePermission(actor, "reference:read"))
    notFound();
  const data = await getIndustrialBom(db, actor, id);
  if (!data) notFound();
  const locale = await getLocale(),
    tr = industrialLabels(locale),
    { bom, direct, children } = data;
  const define = hasOrganizationReferencePermission(actor, "reference:define");
  const editable = define && bom.status === "draft";
  const [articles, revisions, versions] = await Promise.all([
    editable ? listProducts(db, actor) : [],
    editable ? listProductRevisions(db, actor) : [],
    listIndustrialBoms(db, actor),
  ]);
  const latest = !versions.some(
    ({ bom: other }) =>
      other.productRevisionId === bom.productRevisionId && other.version > bom.version,
  );
  const state = { bomId: id, expectedVersion: String(bom.lockVersion) };
  function fields(item?: (typeof direct)[number]["line"]): IndustrialField[] {
    return [
      {
        name: "componentId",
        label: tr("component"),
        type: "select",
        required: true,
        initial: item?.componentId,
        options: articles
          .filter((article) => article.id !== bom.productId && article.status === "active")
          .map((article) => ({ value: article.id, label: `${article.code} · ${article.name}` })),
      },
      {
        name: "componentRevisionId",
        label: tr("componentRevision"),
        type: "select",
        initial: item?.componentRevisionId ?? undefined,
        options: revisions
          .filter((revision) => revision.productId !== bom.productId)
          .map((revision) => ({
            value: revision.id,
            label: `${revision.productCode} · ${revision.revision}`,
          })),
      },
      {
        name: "childBomVersionId",
        label: tr("childBom"),
        type: "select",
        initial: item?.childBomVersionId ?? undefined,
        options: versions
          .filter((row) => row.bom.status === "sealed" && row.bom.productId !== bom.productId)
          .map((row) => ({
            value: row.bom.id,
            label: `${row.code} · ${row.revision} / V${row.bom.version}`,
          })),
      },
      {
        name: "position",
        label: tr("position"),
        type: "number",
        required: true,
        min: "1",
        initial: String(item?.position ?? (direct.at(-1)?.line.position ?? 0) + 10),
      },
      { name: "quantity", label: tr("quantity"), required: true, initial: item?.quantity },
      { name: "unit", label: tr("unit"), required: true, initial: item?.unit },
    ];
  }
  function tree(rows: typeof direct): ReactNode {
    return (
      <ul className="reference-list">
        {rows.map(({ line, code, article, revision }) => {
          const nested = line.childBomVersionId ? children.get(line.childBomVersionId) : undefined;
          const label = `${line.position} · ${code} · ${article}${revision ? ` · ${revision}` : ""} · ${formatNumber(locale, Number(line.quantity))} ${line.unit}`;
          return (
            <li key={line.id}>
              {nested?.length ? (
                <details>
                  <summary>{label}</summary>
                  {tree(nested)}
                </details>
              ) : (
                label
              )}
            </li>
          );
        })}
      </ul>
    );
  }
  return (
    <>
      <ReferenceBreadcrumb
        locale={locale}
        items={[
          { label: tr("bom"), href: "/reference/bom" },
          { label: `${data.code} · V${bom.version}` },
        ]}
      />
      <PageHeader
        title={`${data.article} · ${data.revision} / V${bom.version}`}
        subtitle={bom.reason}
        actions={
          <div className="industrial-toolbar">
            {editable && (
              <IndustrialPanel title={tr("addComponent")} locale={locale}>
                <IndustrialForm
                  locale={locale}
                  operation="bomLine"
                  hidden={state}
                  fields={fields()}
                />
              </IndustrialPanel>
            )}
            {editable && direct.length > 0 && (
              <IndustrialPanel title={tr("sealBom")} locale={locale}>
                <p>{tr("sealBomHint")}</p>
                <IndustrialForm
                  locale={locale}
                  operation="bomSeal"
                  hidden={state}
                  fields={[]}
                  submitLabel={tr("sealBom")}
                />
              </IndustrialPanel>
            )}
            {define && latest && bom.status === "sealed" && (
              <IndustrialPanel title={tr("nextBom")} locale={locale}>
                <IndustrialForm
                  locale={locale}
                  operation="bomCreate"
                  hidden={{ revisionId: bom.productRevisionId, previousId: id }}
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
          <Badge>{tr(bom.status === "draft" ? "bomDraft" : "bomSealed")}</Badge>
          <Link className="link" href={`/reference/revisions/${bom.productRevisionId}`}>
            {data.code} · {data.revision}
          </Link>
          <span className="muted">{formatDateTime(locale, bom.sealedAt ?? bom.createdAt)}</span>
          {versions
            .filter(
              (row) => row.bom.productRevisionId === bom.productRevisionId && row.bom.id !== id,
            )
            .map(({ bom: other }) => (
              <Link className="revision-chip" key={other.id} href={`/reference/bom/${other.id}`}>
                V{other.version}
              </Link>
            ))}
        </div>
        <Card title={tr("components")}>
          {direct.length ? (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>{tr("position")}</th>
                    <th>{tr("component")}</th>
                    <th>{tr("quantity")}</th>
                    <th>{tr("childBom")}</th>
                    {editable && <th>{tr("editComponent")}</th>}
                  </tr>
                </thead>
                <tbody>
                  {direct.map(({ line, code, article, revision }) => (
                    <tr key={line.id}>
                      <td>{line.position}</td>
                      <td>
                        {code} · {article}
                        {revision && ` · ${revision}`}
                      </td>
                      <td>
                        {formatNumber(locale, Number(line.quantity))} {line.unit}
                      </td>
                      <td>
                        {line.childBomVersionId ? (
                          <Link className="link" href={`/reference/bom/${line.childBomVersionId}`}>
                            {tr("bom")}
                          </Link>
                        ) : (
                          "—"
                        )}
                      </td>
                      {editable && (
                        <td>
                          <div className="industrial-toolbar">
                            <IndustrialPanel title={tr("editComponent")} locale={locale}>
                              <IndustrialForm
                                operation="bomLine"
                                locale={locale}
                                hidden={{ ...state, lineId: line.id }}
                                fields={fields(line)}
                              />
                            </IndustrialPanel>
                            <IndustrialPanel title={tr("removeComponent")} locale={locale}>
                              <IndustrialForm
                                operation="bomRemove"
                                locale={locale}
                                hidden={{ ...state, lineId: line.id }}
                                fields={[]}
                                destructive
                                submitLabel={tr("removeComponent")}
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
        {direct.length > 0 && <Card title={tr("bomTree")}>{tree(direct)}</Card>}
      </div>
    </>
  );
}
