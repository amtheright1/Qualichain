import Link from "next/link";
import { notFound } from "next/navigation";
import { AccessDenied, Card, PageHeader } from "@/components/ui";
import { createTranslator, getLocale } from "@/lib/i18n";
import { UUID_PATTERN } from "@/lib/reference-workspace";
import { listApqpTemplates } from "@/server/apqp-services";
import { canConfigureApqpTemplates, readApqpTemplate } from "@/server/apqp-template-services";
import { ServiceError } from "@/server/services";
import { requireRequestContext } from "@/server/session";
import { ApqpTemplateForm } from "./template-form";

export default async function ApqpTemplatesPage({
  searchParams,
}: {
  searchParams: Promise<{ template?: string }>;
}) {
  const { db, actor } = await requireRequestContext();
  const locale = await getLocale();
  const tr = createTranslator(locale);
  const fr = locale === "fr";
  if (!canConfigureApqpTemplates(actor))
    return (
      <AccessDenied
        title={tr("common.forbiddenTitle")}
        body={tr("common.forbiddenBody")}
        backLabel={tr("common.backToDashboard")}
      />
    );
  const { template } = await searchParams;
  if (template && !UUID_PATTERN.test(template)) notFound();
  const templates = await listApqpTemplates(db, actor);
  let current: Awaited<ReturnType<typeof readApqpTemplate>> | null = null;
  if (template) {
    try {
      current = await readApqpTemplate(db, actor, template);
    } catch (error) {
      if (error instanceof ServiceError && error.status === 404) notFound();
      throw error;
    }
  }
  const nextVersion =
    current && !current.isDemo
      ? Math.max(
          ...templates
            .filter((template) => template.code === current?.code)
            .map((template) => template.version),
          current.version,
        ) + 1
      : 1;
  return (
    <>
      <PageHeader
        title={fr ? "Modèles APQP" : "APQP templates"}
        actions={
          <Link href="/apqp" className="btn btn-secondary">
            APQP
          </Link>
        }
      />
      <div className="split">
        <Card title={fr ? "Versions disponibles" : "Available versions"}>
          <ul className="reference-list">
            {templates.map((item) => (
              <li key={item.id}>
                <Link
                  aria-current={item.id === template ? "page" : undefined}
                  href={`/apqp/templates?template=${item.id}`}
                >
                  {item.name} · {item.code} v{item.version}
                </Link>
              </li>
            ))}
          </ul>
          {current && (
            <Link className="btn btn-secondary" href="/apqp/templates">
              {fr ? "Nouveau modèle" : "New template"}
            </Link>
          )}
        </Card>
        <Card
          title={
            current
              ? fr
                ? "Créer une version depuis ce modèle"
                : "Create a version from this template"
              : fr
                ? "Créer un modèle"
                : "Create a template"
          }
        >
          <p className="muted">
            {fr
              ? "Les cinq phases et leurs livrables alimentent le planning et la liste de revue de jalon. Les projets existants conservent la version choisie."
              : "The five phases and their deliverables populate the schedule and gate review checklist. Existing projects retain their selected version."}
          </p>
          <ApqpTemplateForm
            key={template ?? "new"}
            locale={locale}
            code={current && !current.isDemo ? current.code : ""}
            name={current?.name ?? ""}
            description={current?.description ?? ""}
            version={nextVersion}
            phases={Array.from({ length: 5 }, (_, index) => ({
              ordinal: index,
              name: current?.phases[index]?.name ?? "",
              deliverables:
                current?.phases[index]?.deliverables
                  .map((item) =>
                    [item.code, item.title, item.description?.replace(/[\r\n]+/g, " ")]
                      .filter(Boolean)
                      .join(" | "),
                  )
                  .join("\n") ?? "",
            }))}
          />
        </Card>
      </div>
    </>
  );
}
