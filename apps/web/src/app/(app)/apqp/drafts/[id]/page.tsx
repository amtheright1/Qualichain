import Link from "next/link";
import { notFound } from "next/navigation";
import { IndustrialForm } from "@/components/industrial-form";
import { Card, PageHeader } from "@/components/ui";
import { createTranslator, getLocale } from "@/lib/i18n";
import { UUID_PATTERN } from "@/lib/reference-workspace";
import { getApqpProjectDraft, listApqpDraftSites, listApqpTemplates } from "@/server/apqp-services";
import { actorHasPermission } from "@/server/services";
import { requireRequestContext } from "@/server/session";

export default async function ApqpDraftPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { db, actor } = await requireRequestContext();
  if (
    (id !== "new" && !UUID_PATTERN.test(id)) ||
    actor.industrialAccess === false ||
    !actorHasPermission(actor, "apqp:manage")
  )
    notFound();
  const [locale, draft, sites, templates] = await Promise.all([
    getLocale(),
    id === "new" ? null : getApqpProjectDraft(db, actor, id),
    listApqpDraftSites(db, actor),
    listApqpTemplates(db, actor),
  ]);
  if (id !== "new" && !draft) notFound();
  const t = createTranslator(locale),
    fr = locale === "fr";
  const saved = draft ? { id: draft.id, expectedRevision: String(draft.revision) } : undefined;
  const ready = Boolean(draft?.code && draft.siteId && draft.templateId);
  return (
    <>
      <PageHeader
        title={draft?.name ?? (fr ? "Préparer un projet APQP" : "Prepare an APQP project")}
        actions={
          <Link className="btn btn-secondary" href="/apqp">
            {t("apqp.title")}
          </Link>
        }
      />
      <div className="stack">
        {draft?.activatedProjectId ? (
          <Card>
            <Link className="link" href={`/apqp/projects/${draft.activatedProjectId}`}>
              {fr ? "Ouvrir le projet créé" : "Open created project"}
            </Link>
          </Card>
        ) : (
          <>
            <Card title={fr ? "Brouillon de projet" : "Project draft"}>
              <IndustrialForm
                key={draft?.revision ?? 0}
                locale={locale}
                operation="apqpDraftSave"
                hidden={saved}
                fields={[
                  {
                    name: "name",
                    label: t("apqp.project.name"),
                    required: true,
                    initial: draft?.name,
                  },
                  {
                    name: "code",
                    label: t("apqp.project.code"),
                    initial: draft?.code ?? undefined,
                  },
                  {
                    name: "siteId",
                    label: t("common.site"),
                    type: "select",
                    initial: draft?.siteId ?? actor.siteId ?? undefined,
                    options: sites.map((site) => ({
                      value: site.id,
                      label: `${site.code} · ${site.name}`,
                    })),
                  },
                  {
                    name: "templateId",
                    label: t("apqp.project.template"),
                    type: "select",
                    initial: draft?.templateId ?? undefined,
                    options: templates.map((template) => ({
                      value: template.id,
                      label: `${template.isDemo ? t("apqp.template.genericName") : template.name} · v${template.version}`,
                    })),
                  },
                  {
                    name: "notes",
                    label: fr ? "Notes de préparation" : "Preparation notes",
                    type: "textarea",
                    initial: draft?.notes,
                  },
                ]}
              />
            </Card>
            {saved && (
              <Card title={fr ? "Créer le projet" : "Create project"}>
                {ready ? (
                  <IndustrialForm
                    key={draft?.revision}
                    locale={locale}
                    operation="apqpDraftActivate"
                    hidden={saved}
                    fields={[]}
                    submitLabel={fr ? "Créer à partir de ce brouillon" : "Create from this draft"}
                  />
                ) : (
                  <p className="muted">
                    {fr
                      ? "Le code, le site et le modèle sont nécessaires pour créer le projet."
                      : "A code, site and template are required to create the project."}
                  </p>
                )}
              </Card>
            )}
          </>
        )}
      </div>
    </>
  );
}
