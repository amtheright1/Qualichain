import Link from "next/link";
import { notFound } from "next/navigation";
import { IndustrialForm, IndustrialPanel } from "@/components/industrial-form";
import { Badge, Card, EmptyState, PageHeader } from "@/components/ui";
import { getLocale } from "@/lib/i18n";
import { industrialLabels } from "@/lib/industrial-reference-labels";
import { hasOrganizationReferencePermission } from "@/server/industrial-reference";
import { industrialDirectory } from "@/server/industrial-routing";
import { actorHasPermission } from "@/server/services";
import { requireRequestContext } from "@/server/session";
import { DirectoryControls } from "../directory-controls";
import { ReferenceBreadcrumb } from "../industrial-ui";

export default async function ResourceDirectoryPage() {
  const { db, actor } = await requireRequestContext();
  if (!hasOrganizationReferencePermission(actor, "reference:read")) notFound();
  const locale = await getLocale(),
    tr = industrialLabels(locale);
  const directory = await industrialDirectory(db, actor);
  const define = hasOrganizationReferencePermission(actor, "reference:define"),
    archive = hasOrganizationReferencePermission(actor, "reference:archive");
  const siteOptions = directory.sites
    .filter((item) => item.status === "active")
    .map((item) => ({ value: item.id, label: `${item.code} · ${item.name}` }));
  const siteName = (id: string) => directory.sites.find((site) => site.id === id)?.name ?? "—";
  const places = directory.locations
    .filter((item) => !item.archived)
    .map((item) => ({
      value: item.id,
      label: `${siteName(item.siteId)} · ${tr(item.kind)} · ${item.code} · ${item.name}`,
    }));
  return (
    <>
      <ReferenceBreadcrumb locale={locale} items={[{ label: tr("means") }]} />
      <PageHeader
        title={tr("means")}
        actions={
          define && (
            <div className="industrial-toolbar">
              <IndustrialPanel title={tr("newLocation")} locale={locale}>
                <IndustrialForm
                  locale={locale}
                  operation="industrialLocation"
                  fields={[
                    {
                      name: "siteId",
                      label: tr("site"),
                      type: "select",
                      required: true,
                      options: siteOptions,
                    },
                    {
                      name: "kind",
                      label: tr("type"),
                      type: "select",
                      required: true,
                      options: (["workshop", "line", "station"] as const).map((value) => ({
                        value,
                        label: tr(value),
                      })),
                    },
                    {
                      name: "parentId",
                      label: tr("parentLocation"),
                      type: "select",
                      options: places,
                    },
                    { name: "code", label: tr("code"), required: true },
                    { name: "name", label: tr("designation"), required: true },
                  ]}
                />
              </IndustrialPanel>
              <IndustrialPanel title={tr("newResource")} locale={locale}>
                <IndustrialForm
                  locale={locale}
                  operation="industrialResource"
                  fields={[
                    {
                      name: "siteId",
                      label: tr("site"),
                      type: "select",
                      required: true,
                      options: siteOptions,
                    },
                    {
                      name: "kind",
                      label: tr("type"),
                      type: "select",
                      required: true,
                      options: (["machine", "equipment", "tool"] as const).map((value) => ({
                        value,
                        label: tr(value),
                      })),
                    },
                    { name: "locationId", label: tr("location"), type: "select", options: places },
                    { name: "code", label: tr("code"), required: true },
                    { name: "name", label: tr("designation"), required: true },
                    { name: "details", label: tr("articleDetails"), type: "textarea" },
                  ]}
                />
              </IndustrialPanel>
            </div>
          )
        }
      />
      <div className="stack">
        <Card title={tr("structure")}>
          {directory.locations.length ? (
            <ul className="reference-list">
              {directory.locations.map((row) => (
                <li key={row.id}>
                  <Badge>{tr(row.kind)}</Badge> {siteName(row.siteId)} · {row.code} · {row.name}
                  {row.parentId &&
                    ` · ${tr("parentLocation")} ${directory.locations.find((item) => item.id === row.parentId)?.code ?? "—"}`}
                  <div className="industrial-toolbar">
                    <DirectoryControls
                      row={row}
                      target="location"
                      define={define}
                      archive={archive}
                      locale={locale}
                    />
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title={tr("noRows")} />
          )}
        </Card>
        <Card title={tr("means")}>
          {!directory.resources.length && !directory.instruments.length ? (
            <EmptyState title={tr("noRows")} />
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>{tr("code")}</th>
                    <th>{tr("designation")}</th>
                    <th>{tr("type")}</th>
                    <th>{tr("site")}</th>
                    <th>{tr("status")}</th>
                  </tr>
                </thead>
                <tbody>
                  {directory.resources.map((resource) => (
                    <tr key={resource.id}>
                      <td>{resource.code}</td>
                      <td>
                        {resource.name}
                        {resource.details && <p className="muted">{resource.details}</p>}
                      </td>
                      <td>{tr(resource.kind)}</td>
                      <td>{siteName(resource.siteId)}</td>
                      <td>
                        <div className="industrial-toolbar">
                          <Badge>{tr(resource.status)}</Badge>
                          {resource.status !== "archived" && (
                            <DirectoryControls
                              row={resource}
                              target="resource"
                              define={define}
                              archive={false}
                              locale={locale}
                            />
                          )}
                          {resource.status !== "archived" && (define || archive) && (
                            <IndustrialPanel title={tr("resourceState")} locale={locale}>
                              <IndustrialForm
                                locale={locale}
                                operation="industrialResourceStatus"
                                hidden={{
                                  resourceId: resource.id,
                                  expectedUpdatedAt: resource.updatedAt.toISOString(),
                                }}
                                fields={[
                                  {
                                    name: "status",
                                    label: tr("status"),
                                    type: "select",
                                    required: true,
                                    options: [
                                      ...(define ? (["active", "unavailable"] as const) : []),
                                      ...(archive ? (["archived"] as const) : []),
                                    ].map((value) => ({ value, label: tr(value) })),
                                  },
                                  { name: "reason", label: tr("reason"), required: true },
                                ]}
                              />
                            </IndustrialPanel>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {directory.instruments.map((instrument) => (
                    <tr key={instrument.id}>
                      <td>{instrument.code}</td>
                      <td>
                        {actorHasPermission(actor, "msa:read") ? (
                          <Link className="link" href={`/msa/instruments/${instrument.id}`}>
                            {instrument.name}
                          </Link>
                        ) : (
                          instrument.name
                        )}
                        <p className="muted">
                          {tr("resolution")} {instrument.resolution} {instrument.unit}
                        </p>
                      </td>
                      <td>{tr("instrument")}</td>
                      <td>{siteName(instrument.siteId)}</td>
                      <td>
                        <Badge>
                          {tr(instrument.status === "active" ? "active" : "unavailable")}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </>
  );
}
