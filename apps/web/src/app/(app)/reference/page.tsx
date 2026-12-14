import Link from "next/link";
import { AccessDenied, Badge, Card, PageHeader } from "@/components/ui";
import { createTranslator, getLocale } from "@/lib/i18n";
import { industrialLabels } from "@/lib/industrial-reference-labels";
import {
  type ReferenceQuery,
  referenceWorkspace,
  workspaceArticles,
  workspaceSpecifications,
} from "@/lib/reference-workspace";
import { listIndustrialProcessesInScope } from "@/server/industrial-reference";
import { getReferenceOverview } from "@/server/reference-services";
import { actorHasPermission } from "@/server/services";
import { ReferenceScope } from "./industrial-ui";

export default async function ReferenceHome({
  searchParams,
}: {
  searchParams: Promise<ReferenceQuery>;
}) {
  const work = await referenceWorkspace(await searchParams);
  const locale = await getLocale();
  const t = createTranslator(locale);
  const tr = industrialLabels(locale);
  if (!work.allowed)
    return (
      <AccessDenied
        title={t("common.forbiddenTitle")}
        body={t("common.forbiddenBody")}
        backLabel={t("common.backToDashboard")}
      />
    );
  const [articles, specs, legacyStats, scopedProcesses] = await Promise.all([
    workspaceArticles(work),
    workspaceSpecifications(work),
    !work.scope && work.legacy ? getReferenceOverview(work.db, work.actor) : null,
    work.scope ? listIndustrialProcessesInScope(work.db, work.actor, work.scope) : null,
  ]);
  const tiles = [
    {
      label: tr("articles"),
      href: `/reference/articles${work.scopeParam}`,
      text: `${articles.length} · ${articles.reduce((sum, item) => sum + item.revisions.length, 0)} ${tr("revisions").toLowerCase()}`,
    },
    {
      label: tr("processes"),
      href: `/reference/processes${work.scopeParam}`,
      text: `${legacyStats?.processes ?? new Set(scopedProcesses?.map((row) => row.id)).size} · ${legacyStats?.steps ?? scopedProcesses?.filter((row) => row.stepId).length ?? 0} ${locale === "fr" ? "étapes" : "steps"}`,
    },
    {
      label: tr("specifications"),
      href: `/reference/characteristics${work.scopeParam}`,
      text: `${specs.length} · ${specs.filter((spec) => spec.linkCount).length} ${tr("linked").toLowerCase()}`,
    },
    {
      label: tr("documents"),
      href:
        !work.scope && work.legacy && !work.actor.siteId
          ? "/reference/library"
          : actorHasPermission(work.actor, "apqp:read")
            ? `/reference/documents${work.scopeParam}`
            : undefined,
      text: undefined,
    },
    {
      label: tr("structure"),
      href: !work.scope && work.legacy && !work.actor.siteId ? "/reference/resources" : undefined,
      text: !work.scope && actorHasPermission(work.actor, "site:read") ? t("nav.sites") : undefined,
    },
    {
      label: tr("means"),
      href: !work.scope && work.legacy && !work.actor.siteId ? "/reference/resources" : undefined,
      text: !work.scope && actorHasPermission(work.actor, "msa:read") ? t("nav.msa") : undefined,
    },
    {
      label: tr("routings"),
      href: !work.scope && work.legacy && !work.actor.siteId ? "/reference/routings" : undefined,
      text: undefined,
    },
    {
      label: tr("parties"),
      href: !work.scope && work.legacy && !work.actor.siteId ? "/reference/parties" : undefined,
      text: undefined,
    },
    {
      label: tr("bom"),
      href: !work.scope && work.legacy && !work.actor.siteId ? "/reference/bom" : undefined,
      text: undefined,
    },
    {
      label: tr("exchange"),
      href: !work.scope && work.legacy && !work.actor.siteId ? "/reference/exchange" : undefined,
      text: undefined,
    },
  ];
  return (
    <>
      <PageHeader
        title={tr("reference")}
        actions={
          !work.scope &&
          actorHasPermission(work.actor, "reference:admin") && (
            <Link href="/reference/settings" className="btn btn-secondary">
              {tr("referenceSettings")}
            </Link>
          )
        }
      />
      <div className="stack">
        <ReferenceScope locale={locale} path="/reference" work={work} />
        <div className="industrial-tiles">
          {tiles.map((tile) => (
            <Card key={tile.label} title={tile.href ? undefined : tile.label}>
              <div className="industrial-tile">
                {tile.href ? (
                  <h2>
                    <Link className="link" href={tile.href}>
                      {tile.label}
                    </Link>
                  </h2>
                ) : (
                  <div>
                    <Badge>{tr("availableLater")}</Badge>
                  </div>
                )}
                {tile.text && <p className="muted">{tile.text}</p>}
              </div>
            </Card>
          ))}
        </div>
      </div>
    </>
  );
}
