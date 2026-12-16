import {
  characteristics,
  industrialDocumentLinks,
  industrialDocuments,
  industrialDocumentVersions,
  industrialOperationUses,
  industrialResources,
  industrialRoutingVersions,
  msaInstruments,
  productRevisions,
} from "@qualichain/db/schema";
import { and, eq, inArray, or } from "drizzle-orm";
import Link from "next/link";
import { Card } from "@/components/ui";
import type { Locale } from "@/lib/i18n/dictionaries";
import { industrialLabels } from "@/lib/industrial-reference-labels";
import { listIndustrialBoms, listIndustrialBomUsage } from "@/server/industrial-bom";
import {
  assertOrganizationReferencePermission,
  hasOrganizationReferencePermission,
} from "@/server/industrial-reference";
import { listIndustrialRoutings } from "@/server/industrial-routing";
import type { Actor, DbExecutor } from "@/server/services";

export async function ArticlePassport({
  db,
  actor,
  id,
  specs,
  locale,
}: {
  db: DbExecutor;
  actor: Actor;
  id: string;
  specs: { id: string; code: string; version: number }[];
  locale: Locale;
}) {
  assertOrganizationReferencePermission(actor, "reference:read");
  const tr = industrialLabels(locale);
  const revisionIds = db
    .select({ id: productRevisions.id })
    .from(productRevisions)
    .where(and(eq(productRevisions.tenantId, actor.tenantId), eq(productRevisions.productId, id)));
  const specIds = db
    .select({ id: characteristics.id })
    .from(characteristics)
    .where(and(eq(characteristics.tenantId, actor.tenantId), eq(characteristics.productId, id)));
  const routes = db
    .select({ id: industrialRoutingVersions.id })
    .from(industrialRoutingVersions)
    .where(
      and(
        eq(industrialRoutingVersions.tenantId, actor.tenantId),
        eq(industrialRoutingVersions.productId, id),
      ),
    );
  const [bom, parents, routings, documents, means] = await Promise.all([
    listIndustrialBoms(db, actor, id),
    listIndustrialBomUsage(db, actor, id),
    listIndustrialRoutings(db, actor, id),
    db
      .selectDistinct({
        id: industrialDocuments.id,
        code: industrialDocuments.code,
        version: industrialDocumentVersions.version,
      })
      .from(industrialDocumentLinks)
      .innerJoin(
        industrialDocumentVersions,
        and(
          eq(industrialDocumentVersions.tenantId, actor.tenantId),
          eq(industrialDocumentVersions.id, industrialDocumentLinks.versionId),
        ),
      )
      .innerJoin(
        industrialDocuments,
        and(
          eq(industrialDocuments.tenantId, actor.tenantId),
          eq(industrialDocuments.id, industrialDocumentVersions.documentId),
        ),
      )
      .where(
        and(
          eq(industrialDocumentLinks.tenantId, actor.tenantId),
          or(
            eq(industrialDocumentLinks.productId, id),
            inArray(industrialDocumentLinks.revisionId, revisionIds),
            inArray(industrialDocumentLinks.specificationId, specIds),
          ),
        ),
      ),
    db
      .selectDistinct({ resource: industrialResources.code, instrument: msaInstruments.code })
      .from(industrialOperationUses)
      .leftJoin(
        industrialResources,
        and(
          eq(industrialResources.tenantId, actor.tenantId),
          eq(industrialResources.id, industrialOperationUses.resourceId),
        ),
      )
      .leftJoin(
        msaInstruments,
        and(
          eq(msaInstruments.tenantId, actor.tenantId),
          eq(msaInstruments.id, industrialOperationUses.instrumentId),
        ),
      )
      .where(
        and(
          eq(industrialOperationUses.tenantId, actor.tenantId),
          inArray(industrialOperationUses.routingVersionId, routes),
        ),
      ),
  ]);
  const history = hasOrganizationReferencePermission(actor, "reference:history");
  const groups = [
    {
      label: tr("specifications"),
      entries: specs.map((row) => ({
        key: row.id,
        label: `${row.code} · V${row.version}`,
        href: `/reference/characteristics/${row.id}${history ? "/impact" : ""}`,
      })),
    },
    {
      label: tr("routings"),
      entries: routings.map((row) => ({
        key: row.version.id,
        label: `${row.code} · V${row.version.version} · ${row.site}`,
        href: `/reference/routings/${row.version.id}`,
      })),
    },
    {
      label: tr("bom"),
      entries: [
        ...new Map(
          [...bom, ...parents].map((row) => [
            row.bom.id,
            {
              key: row.bom.id,
              label: `${row.code} · ${row.revision} / V${row.bom.version}`,
              href: `/reference/bom/${row.bom.id}`,
            },
          ]),
        ).values(),
      ],
    },
    {
      label: tr("documents"),
      entries: documents.map((row) => ({
        key: `${row.id}-${row.version}`,
        label: `${row.code} · V${row.version}`,
        href: `/reference/library/${row.id}`,
      })),
    },
  ];
  const boundMeans = [
    ...new Set(means.flatMap((row) => [row.resource, row.instrument]).filter(Boolean)),
  ];
  return (
    <Card title={locale === "fr" ? "Passeport qualité" : "Quality passport"}>
      {groups
        .filter((group) => group.entries.length)
        .map((group) => (
          <section key={group.label}>
            <h3>{group.label}</h3>
            <ul className="reference-list">
              {group.entries.map((row) => (
                <li key={row.key}>
                  <Link className="link" href={row.href}>
                    {row.label}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      {boundMeans.length > 0 && (
        <p>
          {tr("means")} · {boundMeans.join(" · ")}
        </p>
      )}
      {!groups.some((group) => group.entries.length) && boundMeans.length === 0 && (
        <p>
          {locale === "fr"
            ? "Aucun lien industriel renseigné."
            : "There are no linked industrial records."}
        </p>
      )}
    </Card>
  );
}
