import Link from "next/link";
import { AccessDenied, PageHeader } from "@/components/ui";
import { createTranslator, getLocale } from "@/lib/i18n";
import { industrialLabels } from "@/lib/industrial-reference-labels";
import {
  type ReferenceQuery,
  referenceWorkspace,
  workspaceArticles,
  workspaceSpecifications,
} from "@/lib/reference-workspace";
import { listIndustrialBoms } from "@/server/industrial-bom";
import { listIndustrialParties } from "@/server/industrial-catalogue";
import { listIndustrialDocuments } from "@/server/industrial-documents";
import {
  hasOrganizationReferencePermission,
  listIndustrialProcessesInScope,
} from "@/server/industrial-reference";
import { industrialDirectory, listIndustrialRoutings } from "@/server/industrial-routing";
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
  const globalCatalogue =
    !work.scope && hasOrganizationReferencePermission(work.actor, "reference:read");
  const [
    articles,
    specs,
    legacyStats,
    scopedProcesses,
    routings,
    documents,
    directory,
    parties,
    boms,
  ] = await Promise.all([
    workspaceArticles(work),
    workspaceSpecifications(work),
    !work.scope && work.legacy ? getReferenceOverview(work.db, work.actor) : null,
    work.scope ? listIndustrialProcessesInScope(work.db, work.actor, work.scope) : null,
    globalCatalogue ? listIndustrialRoutings(work.db, work.actor) : [],
    globalCatalogue ? listIndustrialDocuments(work.db, work.actor) : [],
    globalCatalogue ? industrialDirectory(work.db, work.actor) : null,
    globalCatalogue ? listIndustrialParties(work.db, work.actor) : [],
    globalCatalogue ? listIndustrialBoms(work.db, work.actor) : [],
  ]);
  const fr = locale === "fr";
  const count = (value: number, singular: string, plural: string) =>
    `${new Intl.NumberFormat(locale).format(value)} ${value === 1 ? singular : plural}`;
  const routeCount = new Set(routings.map((item) => item.version.routingId)).size;
  const binderCount = new Set(boms.map((item) => item.bom.productRevisionId)).size;
  const tiles = [
    {
      label: tr("articles"),
      href: `/reference/articles${work.scopeParam}`,
      text: `${count(articles.length, "article", fr ? "articles" : "items")} · ${count(
        articles.reduce((sum, item) => sum + item.revisions.length, 0),
        fr ? "révision" : "revision",
        fr ? "révisions" : "revisions",
      )}`,
    },
    {
      label: tr("processes"),
      href: `/reference/processes${work.scopeParam}`,
      text: `${count(legacyStats?.processes ?? new Set(scopedProcesses?.map((row) => row.id)).size, fr ? "processus" : "process", fr ? "processus" : "processes")} · ${count(legacyStats?.steps ?? scopedProcesses?.filter((row) => row.stepId).length ?? 0, fr ? "étape" : "step", fr ? "étapes" : "steps")}`,
    },
    {
      label: tr("specifications"),
      href: `/reference/characteristics${work.scopeParam}`,
      text: count(
        specs.length,
        fr ? "spécification" : "specification",
        fr ? "spécifications" : "specifications",
      ),
    },
    {
      label: tr("documents"),
      href: globalCatalogue
        ? "/reference/library"
        : actorHasPermission(work.actor, "apqp:read")
          ? `/reference/documents${work.scopeParam}`
          : undefined,
      text: globalCatalogue ? count(documents.length, "document", "documents") : undefined,
    },
    {
      label: fr ? "Sites et moyens industriels" : "Sites and industrial resources",
      href: globalCatalogue ? "/reference/resources" : undefined,
      text:
        directory &&
        `${count(directory.locations.length, fr ? "emplacement" : "location", fr ? "emplacements" : "locations")} · ${count(directory.resources.length + directory.instruments.length, fr ? "moyen" : "resource", fr ? "moyens" : "resources")}`,
    },
    {
      label: tr("routings"),
      href: globalCatalogue ? "/reference/routings" : undefined,
      text: `${count(routeCount, fr ? "gamme" : "routing", fr ? "gammes" : "routings")} · ${count(routings.length, "version", "versions")}`,
    },
    {
      label: tr("parties"),
      href: globalCatalogue ? "/reference/parties" : undefined,
      text: `${count(parties.filter((item) => item.kind === "customer").length, fr ? "client" : "customer", fr ? "clients" : "customers")} · ${count(parties.filter((item) => item.kind === "supplier").length, fr ? "fournisseur" : "supplier", fr ? "fournisseurs" : "suppliers")}`,
    },
    {
      label: tr("bom"),
      href: globalCatalogue ? "/reference/bom" : undefined,
      text: `${count(binderCount, fr ? "nomenclature" : "bill of materials", fr ? "nomenclatures" : "bills of materials")} · ${count(boms.length, "version", "versions")}`,
    },
    {
      label: tr("exchange"),
      href: globalCatalogue ? "/reference/exchange" : undefined,
      text: "Excel · CSV · PDF",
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
          {tiles.map(
            (tile) =>
              tile.href && (
                <Link className="industrial-tile" href={tile.href} key={tile.label}>
                  <strong>{tile.label}</strong>
                  {tile.text && <small>{tile.text}</small>}
                </Link>
              ),
          )}
        </div>
      </div>
    </>
  );
}
