import Link from "next/link";
import { IndustrialForm, IndustrialPanel } from "@/components/industrial-form";
import { Card, EmptyState } from "@/components/ui";
import type { Locale } from "@/lib/i18n/dictionaries";
import { industrialLabels } from "@/lib/industrial-reference-labels";
import { listIndustrialBomUsage } from "@/server/industrial-bom";
import {
  getIndustrialArticleDetails,
  listIndustrialFamilies,
  listIndustrialParties,
} from "@/server/industrial-catalogue";
import { hasOrganizationReferencePermission } from "@/server/industrial-reference";
import type { Actor, DbExecutor } from "@/server/services";

export async function CatalogueDetails({
  db,
  actor,
  article,
  locale,
}: {
  db: DbExecutor;
  actor: Actor;
  article: { id: string; status: string; updatedAt: Date };
  locale: Locale;
}) {
  if (!hasOrganizationReferencePermission(actor, "reference:read")) return null;
  const tr = industrialLabels(locale);
  const define =
    article.status === "active" && hasOrganizationReferencePermission(actor, "reference:define");
  const [details, families, parties, usages] = await Promise.all([
    getIndustrialArticleDetails(db, actor, article.id),
    define ? listIndustrialFamilies(db, actor) : [],
    define ? listIndustrialParties(db, actor) : [],
    listIndustrialBomUsage(db, actor, article.id),
  ]);
  if (!details) return null;
  const familyOptions = families
    .filter((row) => !row.archived)
    .map((row) => ({
      value: row.id,
      label: `${row.code} · ${row.name}`,
    }));
  return (
    <>
      <Card
        title={tr("articleDetails")}
        actions={
          define && (
            <div className="industrial-toolbar">
              <IndustrialPanel title={tr("newFamily")} locale={locale}>
                <IndustrialForm
                  locale={locale}
                  operation="family"
                  fields={[
                    { name: "code", label: tr("code"), required: true },
                    { name: "name", label: tr("designation"), required: true },
                    {
                      name: "parentId",
                      label: tr("parentFamily"),
                      type: "select",
                      options: familyOptions,
                    },
                  ]}
                />
              </IndustrialPanel>
              <IndustrialPanel title={tr("editArticle")} locale={locale}>
                <IndustrialForm
                  locale={locale}
                  operation="articleDetails"
                  hidden={{
                    productId: article.id,
                    expectedUpdatedAt: article.updatedAt.toISOString(),
                  }}
                  fields={[
                    {
                      name: "familyId",
                      label: tr("family"),
                      type: "select",
                      initial: details.familyId ?? undefined,
                      options: familyOptions,
                    },
                    {
                      name: "sourcing",
                      label: tr("sourcing"),
                      type: "select",
                      initial: details.sourcing ?? undefined,
                      options: (["make", "buy", "both"] as const).map((value) => ({
                        value,
                        label: tr(value),
                      })),
                    },
                    { name: "unitCode", label: tr("unit"), initial: details.unitCode ?? undefined },
                  ]}
                />
              </IndustrialPanel>
              {parties.some((item) => item.status === "active") && (
                <IndustrialPanel title={tr("newPartnerReference")} locale={locale}>
                  <IndustrialForm
                    locale={locale}
                    operation="articleReference"
                    hidden={{ productId: article.id }}
                    fields={[
                      {
                        name: "partyId",
                        label: tr("parties"),
                        type: "select",
                        required: true,
                        options: parties
                          .filter((item) => item.status === "active")
                          .map((item) => ({
                            value: item.id,
                            label: `${item.code} · ${item.name}`,
                          })),
                      },
                      { name: "reference", label: tr("partnerReference"), required: true },
                    ]}
                  />
                </IndustrialPanel>
              )}
            </div>
          )
        }
      >
        <dl className="detail-list">
          <div>
            <dt>{tr("family")}</dt>
            <dd>{details.familyName ?? "—"}</dd>
          </div>
          <div>
            <dt>{tr("sourcing")}</dt>
            <dd>{details.sourcing ? tr(details.sourcing) : "—"}</dd>
          </div>
          <div>
            <dt>{tr("unit")}</dt>
            <dd>{details.unitCode ?? "—"}</dd>
          </div>
        </dl>
        {details.references.length ? (
          <ul className="reference-list">
            {details.references.map((row) => (
              <li key={row.id}>
                <Link className="link" href={`/reference/parties/${row.partyId}`}>
                  {row.code} · {row.name}
                </Link>
                {" · "}
                {row.reference}
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState title={tr("noRows")} />
        )}
      </Card>
      {usages.length > 0 && (
        <Card title={tr("bomUsage")}>
          <ul className="reference-list">
            {usages.map((item) => (
              <li key={item.bom.id}>
                <Link className="link" href={`/reference/bom/${item.bom.id}`}>
                  {item.code} · {item.article} · {item.revision} / V{item.bom.version}
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
