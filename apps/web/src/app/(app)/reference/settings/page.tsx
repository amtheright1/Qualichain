import { AccessDenied, Alert, Badge, Card, EmptyState, PageHeader } from "@/components/ui";
import { createTranslator, getLocale, type MessageKey, translateDynamic } from "@/lib/i18n";
import {
  listCharacteristicClasses,
  listCustomerSymbols,
  listWorkElementCategories,
} from "@/server/reference-services";
import { actorHasPermission } from "@/server/services";
import { requireRequestContext } from "@/server/session";
import {
  CharacteristicClassForm,
  CustomerSymbolForm,
  WorkElementCategoryForm,
} from "../reference-forms";
import { ReferenceTabs } from "../reference-tabs";

const CREATED_KEYS: Record<string, MessageKey> = {
  symbol: "reference.settings.created.symbol",
  class: "reference.settings.created.class",
  category: "reference.settings.created.category",
};

export default async function ReferenceSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ created?: string; error?: string }>;
}) {
  const context = await requireRequestContext();
  const locale = await getLocale();
  const t = createTranslator(locale);
  const params = await searchParams;

  if (!actorHasPermission(context.actor, "reference:admin")) {
    return (
      <AccessDenied
        title={t("common.forbiddenTitle")}
        body={t("common.forbiddenBody")}
        backLabel={t("common.backToDashboard")}
      />
    );
  }

  const [classes, symbols, categories] = await Promise.all([
    listCharacteristicClasses(context.db, context.actor),
    listCustomerSymbols(context.db, context.actor),
    listWorkElementCategories(context.db, context.actor),
  ]);
  const createdKey = params.created ? CREATED_KEYS[params.created] : undefined;

  return (
    <>
      <PageHeader
        eyebrow={t("nav.group.workspace")}
        title={t("reference.settings.title")}
        subtitle={t("reference.settings.subtitle")}
      />

      <ReferenceTabs active="settings" locale={locale} showSettings />

      {createdKey ? <Alert tone="success">{t(createdKey)}</Alert> : null}
      {params.error ? (
        <Alert tone="error">{translateDynamic(locale, `errors.${params.error}`)}</Alert>
      ) : null}
      <Alert tone="info">{t("reference.settings.demoNote")}</Alert>

      <div className="split">
        <div className="stack">
          <Card title={t("reference.settings.classes")}>
            {classes.length === 0 ? (
              <EmptyState title={t("reference.settings.empty")} />
            ) : (
              <ul className="catalog-list">
                {classes.map((item) => (
                  <li key={item.id}>
                    <span className="code-pill">{item.code}</span>
                    <div>
                      <strong>{item.label}</strong>
                      {item.description ? <p className="muted">{item.description}</p> : null}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title={t("reference.settings.symbols")}>
            {symbols.length === 0 ? (
              <EmptyState title={t("reference.settings.empty")} />
            ) : (
              <ul className="catalog-list">
                {symbols.map((item) => (
                  <li key={item.id}>
                    <span className="code-pill">{item.code}</span>
                    <div>
                      <strong>{item.label}</strong>
                      {item.description ? <p className="muted">{item.description}</p> : null}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title={t("reference.settings.categories")}>
            {categories.length === 0 ? (
              <EmptyState title={t("reference.settings.empty")} />
            ) : (
              <ul className="catalog-list">
                {categories.map((item) => (
                  <li key={item.id}>
                    <span className="code-pill">{item.code}</span>
                    <div>
                      <strong>{item.label}</strong>
                      {item.description ? <p className="muted">{item.description}</p> : null}
                    </div>
                    <Badge tone={item.isActive ? "tone-green" : "tone-slate"}>
                      {item.isActive ? t("common.active") : t("common.none")}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <aside className="stack">
          <Card
            title={t("reference.form.class.title")}
            description={t("reference.form.class.subtitle")}
          >
            <CharacteristicClassForm locale={locale} />
          </Card>
          <Card
            title={t("reference.form.symbol.title")}
            description={t("reference.form.symbol.subtitle")}
          >
            <CustomerSymbolForm locale={locale} />
          </Card>
          <Card
            title={t("reference.form.category.title")}
            description={t("reference.form.category.subtitle")}
          >
            <WorkElementCategoryForm locale={locale} />
          </Card>
        </aside>
      </div>
    </>
  );
}
