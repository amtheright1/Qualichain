import { hasPermission } from "@qualichain/domain";
import Link from "next/link";
import {
  AccessDenied,
  Alert,
  Badge,
  Card,
  EmptyState,
  PageHeader,
  StatCard,
} from "@/components/ui";
import { formatNumber } from "@/lib/format";
import { createTranslator, getLocale, type MessageKey, translateDynamic } from "@/lib/i18n";
import {
  getReferenceOverview,
  listCharacteristicClasses,
  listCharacteristics,
  listCustomerSymbols,
  listProductRevisions,
  listProducts,
  listProjects,
} from "@/server/reference-services";
import { listSites } from "@/server/services";
import { requireRequestContext } from "@/server/session";
import { CharacteristicForm, ProductForm, RevisionForm } from "./reference-forms";
import { ReferenceTabs } from "./reference-tabs";

const CREATED_KEYS: Record<string, MessageKey> = {
  product: "reference.created.product",
  revision: "reference.created.revision",
  characteristic: "reference.created.characteristic",
};

const CLASS_TONES: Record<string, string> = {
  CC: "tone-red",
  SC: "tone-amber",
  KC: "tone-indigo",
};

const REVISION_STATUS_TONES: Record<string, string> = {
  draft: "tone-slate",
  in_review: "tone-amber",
  approved: "tone-green",
  superseded: "tone-indigo",
  withdrawn: "tone-slate",
};

function limitsLabel(
  locale: "fr" | "en",
  lower: number | null,
  upper: number | null,
  nominal: number | null,
  unit: string | null,
): string {
  if (lower === null && upper === null) {
    return nominal === null ? "—" : formatNumber(locale, nominal);
  }
  const low = lower === null ? "—" : formatNumber(locale, lower);
  const high = upper === null ? "—" : formatNumber(locale, upper);
  return `${low} … ${high}${unit ? ` ${unit}` : ""}`;
}

export default async function ReferencePage({
  searchParams,
}: {
  searchParams: Promise<{ created?: string; error?: string }>;
}) {
  const context = await requireRequestContext();
  const locale = await getLocale();
  const t = createTranslator(locale);
  const params = await searchParams;

  if (!hasPermission(context.actor.role, "reference:read")) {
    return (
      <AccessDenied
        title={t("common.forbiddenTitle")}
        body={t("common.forbiddenBody")}
        backLabel={t("common.backToDashboard")}
      />
    );
  }

  const canWrite = hasPermission(context.actor.role, "reference:write");
  const canAdmin = hasPermission(context.actor.role, "reference:admin");
  const canReadSites = hasPermission(context.actor.role, "site:read");

  const [overview, products, revisions, characteristics, classes, symbols, projects] =
    await Promise.all([
      getReferenceOverview(context.db, context.actor),
      listProducts(context.db, context.actor),
      listProductRevisions(context.db, context.actor),
      listCharacteristics(context.db, context.actor),
      listCharacteristicClasses(context.db, context.actor),
      listCustomerSymbols(context.db, context.actor),
      listProjects(context.db, context.actor),
    ]);
  const sites = canWrite && canReadSites ? await listSites(context.db, context.actor) : [];

  const createdKey = params.created ? CREATED_KEYS[params.created] : undefined;
  const productOptions = products.map((product) => ({
    id: product.id,
    label: `${product.code} · ${product.name}`,
  }));
  const revisionOptions = revisions.map((revision) => ({
    id: revision.id,
    label: `${revision.productCode} · ${revision.revision}${revision.label ? ` — ${revision.label}` : ""}`,
  }));
  const projectOptions = projects.map((project) => ({
    id: project.id,
    label: `${project.code} · ${project.name}`,
  }));
  const siteOptions = sites.map((site) => ({
    id: site.id,
    label: `${site.code} · ${site.name}`,
  }));
  const classOptions = classes.map((item) => ({
    id: item.id,
    label: `${item.code} · ${item.label}`,
  }));
  const symbolOptions = symbols.map((item) => ({
    id: item.id,
    label: `${item.code} · ${item.label}`,
  }));

  return (
    <>
      <PageHeader
        eyebrow={t("nav.group.workspace")}
        title={t("reference.title")}
        subtitle={t("reference.subtitle")}
      />

      <ReferenceTabs active="overview" locale={locale} showSettings={canAdmin} />

      {createdKey ? <Alert tone="success">{t(createdKey)}</Alert> : null}
      {params.error ? (
        <Alert tone="error">{translateDynamic(locale, `errors.${params.error}`)}</Alert>
      ) : null}

      <div className="stat-grid">
        <StatCard
          label={t("reference.stats.products")}
          value={formatNumber(locale, overview.products)}
          tone="teal"
        />
        <StatCard
          label={t("reference.stats.revisions")}
          value={formatNumber(locale, overview.revisions)}
          tone="indigo"
        />
        <StatCard
          label={t("reference.stats.processes")}
          value={formatNumber(locale, overview.processes)}
          tone="amber"
        />
        <StatCard
          label={t("reference.stats.characteristics")}
          value={formatNumber(locale, overview.characteristics)}
          hint={t("reference.stats.linked", { count: overview.linkedCharacteristics })}
        />
      </div>

      <div className={canWrite ? "split" : ""}>
        <div className="stack">
          <Card
            title={t("reference.products.title")}
            actions={
              <Badge tone="tone-slate">
                {t("reference.products.revisionsCount", { count: overview.revisions })}
              </Badge>
            }
          >
            {products.length === 0 ? (
              <EmptyState title={t("reference.products.empty")} />
            ) : (
              <ul className="reference-list">
                {products.map((product) => (
                  <li className="reference-item" key={product.id}>
                    <div className="reference-item-head">
                      <span className="code-pill">{product.code}</span>
                      <strong>{product.name}</strong>
                    </div>
                    {product.description ? <p className="muted">{product.description}</p> : null}
                    <div className="revision-list">
                      {product.revisions.length === 0 ? (
                        <span className="muted">{t("reference.products.noRevision")}</span>
                      ) : (
                        product.revisions.map((revision) => (
                          <Link
                            className="revision-chip"
                            href={`/reference/revisions/${revision.id}`}
                            key={revision.id}
                          >
                            <strong>{revision.revision}</strong>
                            {revision.projectCode ? <span>{revision.projectCode}</span> : null}
                            {revision.siteCode ? <span>{revision.siteCode}</span> : null}
                            <Badge tone={REVISION_STATUS_TONES[revision.status] ?? "tone-slate"}>
                              {t(`reference.status.${revision.status}` as MessageKey)}
                            </Badge>
                          </Link>
                        ))
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card
            title={t("reference.characteristics.title")}
            actions={
              <Badge tone="tone-teal">
                {t("reference.characteristics.count", { count: characteristics.length })}
              </Badge>
            }
          >
            {characteristics.length === 0 ? (
              <EmptyState title={t("reference.characteristics.empty")} />
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>{t("common.code")}</th>
                      <th>{t("common.name")}</th>
                      <th>{t("common.class")}</th>
                      <th>{t("reference.characteristics.limits")}</th>
                      <th>{t("common.revision")}</th>
                      <th>{t("reference.characteristics.linkedSteps")}</th>
                      <th>{t("common.detail")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {characteristics.map((characteristic) => (
                      <tr key={characteristic.id}>
                        <td>
                          <span className="code-pill">{characteristic.code}</span>
                        </td>
                        <td>
                          <div className="entity-cell">
                            <strong>{characteristic.name}</strong>
                            {characteristic.customerSymbolCode ? (
                              <span className="muted">
                                {t("common.symbol")} · {characteristic.customerSymbolCode}
                              </span>
                            ) : null}
                          </div>
                        </td>
                        <td>
                          <Badge tone={CLASS_TONES[characteristic.classCode] ?? "tone-slate"}>
                            {characteristic.classCode}
                          </Badge>
                        </td>
                        <td className="nowrap">
                          {limitsLabel(
                            locale,
                            characteristic.lowerLimit,
                            characteristic.upperLimit,
                            characteristic.nominalValue,
                            characteristic.unit,
                          )}
                        </td>
                        <td>
                          {characteristic.productCode} · {characteristic.revision}
                        </td>
                        <td>
                          {characteristic.linkCount > 0 ? (
                            <Badge tone="tone-green">
                              {t("reference.characteristics.links", {
                                count: characteristic.linkCount,
                              })}
                            </Badge>
                          ) : (
                            <Badge tone="tone-slate">
                              {t("reference.characteristics.noLinks")}
                            </Badge>
                          )}
                        </td>
                        <td>
                          <Link
                            className="link"
                            href={`/reference/characteristics/${characteristic.id}`}
                          >
                            {t("common.view")}
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>

        {canWrite ? (
          <aside className="stack">
            <Card
              title={t("reference.form.product.title")}
              description={t("reference.form.product.subtitle")}
            >
              <ProductForm locale={locale} />
            </Card>
            <Card
              title={t("reference.form.revision.title")}
              description={t("reference.form.revision.subtitle")}
            >
              <RevisionForm
                locale={locale}
                products={productOptions}
                projects={projectOptions}
                sites={siteOptions}
              />
            </Card>
            <Card
              title={t("reference.form.characteristic.title")}
              description={t("reference.form.characteristic.subtitle")}
            >
              <CharacteristicForm
                locale={locale}
                revisions={revisionOptions}
                classes={classOptions}
                symbols={symbolOptions}
              />
            </Card>
          </aside>
        ) : null}
      </div>
    </>
  );
}
