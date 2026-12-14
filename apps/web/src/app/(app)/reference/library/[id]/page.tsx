import Link from "next/link";
import { notFound } from "next/navigation";
import {
  type IndustrialField,
  IndustrialForm,
  IndustrialPanel,
} from "@/components/industrial-form";
import { IndustrialPdfMarkerEditor } from "@/components/industrial-pdf-marker-editor";
import { Badge, Card, EmptyState, PageHeader } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { createTranslator, getLocale } from "@/lib/i18n";
import { industrialLabels } from "@/lib/industrial-reference-labels";
import { UUID_PATTERN } from "@/lib/reference-workspace";
import { getIndustrialDocument } from "@/server/industrial-documents";
import { hasOrganizationReferencePermission } from "@/server/industrial-reference";
import {
  listCharacteristics,
  listProcessSteps,
  listProductRevisions,
  listProducts,
  listProjects,
} from "@/server/reference-services";
import { requireRequestContext } from "@/server/session";
import { ReferenceBreadcrumb } from "../../industrial-ui";

export default async function DocumentPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ version?: string }>;
}) {
  const { id } = await params,
    { version: requested } = await searchParams,
    { db, actor } = await requireRequestContext();
  if (!UUID_PATTERN.test(id) || !hasOrganizationReferencePermission(actor, "reference:read"))
    notFound();
  const result = await getIndustrialDocument(db, actor, id);
  if (!result) notFound();
  const { document, versions, links, markers } = result;
  const [latest] = versions;
  const version = requested ? versions.find((row) => String(row.version) === requested) : latest;
  if (!version || !latest) notFound();
  const locale = await getLocale(),
    tr = industrialLabels(locale),
    t = createTranslator(locale);
  const define = hasOrganizationReferencePermission(actor, "reference:define");
  const review =
    actor.role === "quality_engineer" &&
    hasOrganizationReferencePermission(actor, "workflow:review");
  const [articles, revisions, projects, steps, specs] = define
    ? await Promise.all([
        listProducts(db, actor),
        listProductRevisions(db, actor),
        listProjects(db, actor),
        listProcessSteps(db, actor),
        listCharacteristics(db, actor),
      ])
    : [[], [], [], [], []];
  const targets = [
    ...articles.map((row) => ({
      value: `product:${row.id}`,
      label: `${tr("product")} · ${row.code} · ${row.name}`,
    })),
    ...revisions.map((row) => ({
      value: `revision:${row.id}`,
      label: `${t("common.revision")} · ${row.productCode} · ${row.revision}`,
    })),
    ...projects.map((row) => ({
      value: `project:${row.id}`,
      label: `${tr("project")} · ${row.code} · ${row.name}`,
    })),
    ...steps.map((row) => ({
      value: `step:${row.id}`,
      label: `${tr("operations")} · ${row.processCode} · ${row.code}`,
    })),
    ...specs.map((row) => ({
      value: `specification:${row.id}`,
      label: `${tr("specifications")} · ${row.code} / V${row.specificationVersion}`,
    })),
  ];
  const preview = `/api/industrial-document/${version.id}?preview=1`;
  const specificationOptions = specs.map((row) => ({
    value: row.id,
    label: `${row.code} · ${row.name} / V${row.specificationVersion}`,
  }));
  const decisions = [
    ...(define && version.status === "draft"
      ? [{ value: "submit", label: tr("documentReview") }]
      : []),
    ...(review &&
    version.status === "in_review" &&
    ![version.createdBy, version.submittedBy].includes(actor.userId)
      ? [{ value: "approve", label: tr("documentApprove") }]
      : []),
    ...(define && ["draft", "in_review"].includes(version.status)
      ? [{ value: "withdraw", label: tr("documentWithdraw") }]
      : []),
  ];
  function markerFields(marker?: (typeof markers)[number]["marker"]): IndustrialField[] {
    return [
      {
        name: "specificationId",
        label: tr("specifications"),
        type: "select",
        required: true,
        initial: marker?.specificationId,
        options: specificationOptions,
      },
      {
        name: "number",
        label: tr("marker"),
        type: "number",
        required: true,
        min: "1",
        max: "999",
        initial: marker ? String(marker.number) : undefined,
      },
      {
        name: "page",
        label: tr("markerPage"),
        type: "number",
        required: true,
        min: "1",
        initial: String(marker?.page ?? 1),
      },
      {
        name: "x",
        label: tr("markerX"),
        type: "number",
        required: true,
        min: "0",
        max: "100",
        initial: marker ? String(marker.x * 100) : undefined,
      },
      {
        name: "y",
        label: tr("markerY"),
        type: "number",
        required: true,
        min: "0",
        max: "100",
        initial: marker ? String(marker.y * 100) : undefined,
      },
    ];
  }
  const editableMarker = define && version.status === "draft" && version.extension === "pdf";
  const currentMarkers = markers.filter((item) => item.marker.versionId === version.id);
  const currentLinks = links.filter((row) => row.link.versionId === version.id);
  return (
    <>
      <ReferenceBreadcrumb
        locale={locale}
        items={[{ label: tr("library"), href: "/reference/library" }, { label: document.code }]}
      />
      <PageHeader
        title={document.title}
        subtitle={version.reason}
        eyebrow={`${document.code} · V${version.version}`}
        actions={
          <div className="industrial-toolbar">
            <Link className="btn btn-secondary" href={`/api/industrial-document/${version.id}`}>
              {tr("download")}
            </Link>
            {define && ["approved", "withdrawn"].includes(latest.status) && (
              <IndustrialPanel title={tr("uploadVersion")} locale={locale}>
                <IndustrialForm
                  operation="documentUpload"
                  locale={locale}
                  hidden={{ documentId: id, expectedVersion: String(latest.version) }}
                  fields={[
                    { name: "file", label: tr("documentFile"), type: "file", required: true },
                    { name: "reason", label: tr("reason"), type: "textarea", required: true },
                  ]}
                />
              </IndustrialPanel>
            )}
            {decisions.length > 0 && (
              <IndustrialPanel title={tr("status")} locale={locale}>
                <IndustrialForm
                  operation="documentDecision"
                  locale={locale}
                  hidden={{ versionId: version.id }}
                  fields={[
                    {
                      name: "decision",
                      label: tr("status"),
                      type: "select",
                      required: true,
                      options: decisions,
                    },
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
          <Badge>{tr(document.category)}</Badge>
          <Badge>{t(`reference.status.${version.status}`)}</Badge>
          <span>{formatDateTime(locale, version.decidedAt ?? version.createdAt)}</span>
          {versions
            .filter((row) => row.id !== version.id)
            .map((row) => (
              <Link
                className="revision-chip"
                key={row.id}
                href={`/reference/library/${id}?version=${row.version}`}
              >
                V{row.version}
              </Link>
            ))}
        </div>
        {version.extension === "pdf" && (
          <Card
            title={tr("preview")}
            actions={
              <Link className="link" href={preview} target="_blank" rel="noreferrer">
                {tr("preview")}
              </Link>
            }
          >
            {editableMarker ? (
              <IndustrialPdfMarkerEditor
                key={version.id}
                locale={locale}
                versionId={version.id}
                url={`${preview}&background=1`}
                markers={currentMarkers.map((row) => row.marker)}
                specifications={specificationOptions}
              />
            ) : (
              <iframe
                title={tr("preview")}
                src={preview}
                style={{ width: "100%", height: "min(70vh, 700px)", border: 0 }}
              />
            )}
          </Card>
        )}
        <Card
          title={tr("documentLinks")}
          actions={
            define &&
            version.status !== "withdrawn" && (
              <IndustrialPanel title={tr("documentLink")} locale={locale}>
                <IndustrialForm
                  operation="documentLink"
                  locale={locale}
                  hidden={{ versionId: version.id }}
                  fields={[
                    {
                      name: "target",
                      label: tr("documentLink"),
                      type: "select",
                      required: true,
                      options: targets,
                    },
                  ]}
                />
              </IndustrialPanel>
            )
          }
        >
          {currentLinks.length ? (
            <ul className="reference-list">
              {currentLinks.map((row) => (
                <li key={row.link.id}>
                  {row.productCode
                    ? tr("product")
                    : row.revision
                      ? t("common.revision")
                      : row.project
                        ? tr("project")
                        : row.step
                          ? tr("operations")
                          : tr("specifications")}{" "}
                  ·{" "}
                  {row.productCode ?? row.revision ?? row.project ?? row.step ?? row.specification}
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title={tr("noRows")} />
          )}
        </Card>
        {version.extension === "pdf" && (
          <Card
            title={tr("markers")}
            actions={
              editableMarker && (
                <IndustrialPanel title={tr("newMarker")} locale={locale}>
                  <IndustrialForm
                    operation="documentMarker"
                    locale={locale}
                    hidden={{ versionId: version.id }}
                    fields={markerFields()}
                  />
                </IndustrialPanel>
              )
            }
          >
            {currentMarkers.length ? (
              <ul className="reference-list">
                {currentMarkers.map(({ marker, code, version: exact }) => (
                  <li key={marker.id} className="industrial-toolbar">
                    <span>
                      {marker.number} · {tr("markerPage")} {marker.page} · {code} / V{exact}
                    </span>
                    {editableMarker && (
                      <IndustrialPanel title={tr("editMarker")} locale={locale}>
                        <IndustrialForm
                          operation="documentMarker"
                          locale={locale}
                          hidden={{ versionId: version.id, markerId: marker.id }}
                          fields={markerFields(marker)}
                        />
                      </IndustrialPanel>
                    )}
                    {editableMarker && (
                      <IndustrialPanel title={tr("removeMarker")} locale={locale}>
                        <IndustrialForm
                          operation="documentMarkerRemove"
                          locale={locale}
                          hidden={{ versionId: version.id, markerId: marker.id }}
                          fields={[]}
                          destructive
                          submitLabel={tr("removeMarker")}
                        />
                      </IndustrialPanel>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title={tr("noRows")} />
            )}
          </Card>
        )}
      </div>
    </>
  );
}
