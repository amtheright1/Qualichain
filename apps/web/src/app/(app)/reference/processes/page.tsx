import { hasPermission } from "@qualichain/domain";
import { AccessDenied, Alert, Badge, Card, EmptyState, PageHeader } from "@/components/ui";
import { createTranslator, getLocale, type MessageKey, translateDynamic } from "@/lib/i18n";
import {
  listProcesses,
  listProcessSteps,
  listProductRevisions,
  listWorkElementCategories,
  listWorkElements,
} from "@/server/reference-services";
import { listSites } from "@/server/services";
import { requireRequestContext } from "@/server/session";
import { ProcessForm, ProcessStepForm, WorkElementForm } from "../reference-forms";
import { ReferenceTabs } from "../reference-tabs";

const CREATED_KEYS: Record<string, MessageKey> = {
  process: "reference.created.process",
  step: "reference.created.step",
  element: "reference.created.element",
};

const CATEGORY_TONES: Record<string, string> = {
  MAN: "tone-blue",
  MACHINE: "tone-indigo",
  MATERIAL: "tone-amber",
  METHOD: "tone-slate",
};

export default async function ReferenceProcessesPage({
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

  const [processList, stepList, elementList, revisions, categories] = await Promise.all([
    listProcesses(context.db, context.actor),
    listProcessSteps(context.db, context.actor),
    listWorkElements(context.db, context.actor),
    listProductRevisions(context.db, context.actor),
    listWorkElementCategories(context.db, context.actor),
  ]);
  const sites = canWrite && canReadSites ? await listSites(context.db, context.actor) : [];

  const createdKey = params.created ? CREATED_KEYS[params.created] : undefined;
  const revisionOptions = revisions.map((revision) => ({
    id: revision.id,
    label: `${revision.productCode} · ${revision.revision}${revision.label ? ` — ${revision.label}` : ""}`,
  }));
  const processOptions = processList.map((process) => ({
    id: process.id,
    label: `${process.code} · ${process.name} (${process.productCode} · ${process.revision})`,
  }));
  const stepOptions = stepList.map((step) => ({
    id: step.id,
    label: `${step.processCode} · ${String(step.sequence).padStart(2, "0")} ${step.code} — ${step.name}`,
  }));
  const categoryOptions = categories.map((category) => ({
    id: category.id,
    label: `${category.code} · ${category.label}`,
  }));
  const siteOptions = sites.map((site) => ({
    id: site.id,
    label: `${site.code} · ${site.name}`,
  }));

  return (
    <>
      <PageHeader
        eyebrow={t("nav.group.workspace")}
        title={t("reference.processes.title")}
        subtitle={t("reference.processes.subtitle")}
      />

      <ReferenceTabs active="processes" locale={locale} showSettings={canAdmin} />

      {createdKey ? <Alert tone="success">{t(createdKey)}</Alert> : null}
      {params.error ? (
        <Alert tone="error">{translateDynamic(locale, `errors.${params.error}`)}</Alert>
      ) : null}

      <div className={canWrite ? "split" : ""}>
        <div className="stack">
          <Card
            title={t("reference.processes.title")}
            actions={
              <Badge tone="tone-slate">
                {t("reference.stats.processes")} · {processList.length}
              </Badge>
            }
          >
            {processList.length === 0 ? (
              <EmptyState title={t("reference.processes.empty")} />
            ) : (
              <div className="process-tree">
                {processList.map((process) => {
                  const processSteps = stepList.filter((step) => step.processId === process.id);
                  return (
                    <section className="process-node" key={process.id}>
                      <header className="process-node-head">
                        <div>
                          <span className="code-pill">{process.code}</span>
                          <strong>{process.name}</strong>
                          <span className="muted">
                            {process.productCode} · {process.revision}
                          </span>
                        </div>
                        <div className="process-node-meta">
                          {process.siteCode ? (
                            <Badge tone="tone-teal">{process.siteCode}</Badge>
                          ) : null}
                          <Badge tone="tone-slate">
                            {t("reference.processes.steps", { count: processSteps.length })}
                          </Badge>
                        </div>
                      </header>

                      {processSteps.length === 0 ? (
                        <p className="muted process-empty">{t("reference.processes.noSteps")}</p>
                      ) : (
                        <ol className="step-list">
                          {processSteps.map((step) => {
                            const elements = elementList.filter(
                              (element) => element.processStepId === step.id,
                            );
                            return (
                              <li className="step-node" key={step.id}>
                                <div className="step-head">
                                  <span className="step-sequence">{step.sequence}</span>
                                  <span className="code-pill">{step.code}</span>
                                  <strong>{step.name}</strong>
                                  <Badge tone="tone-slate">
                                    {t("reference.processes.elements", {
                                      count: elements.length,
                                    })}
                                  </Badge>
                                </div>
                                {step.description ? (
                                  <p className="muted step-description">{step.description}</p>
                                ) : null}
                                {elements.length === 0 ? (
                                  <p className="muted step-empty">
                                    {t("reference.processes.noElements")}
                                  </p>
                                ) : (
                                  <ul className="element-list">
                                    {elements.map((element) => (
                                      <li key={element.id}>
                                        <Badge
                                          tone={
                                            CATEGORY_TONES[element.categoryCode] ?? "tone-slate"
                                          }
                                        >
                                          {element.categoryCode}
                                        </Badge>
                                        <span>{element.name}</span>
                                      </li>
                                    ))}
                                  </ul>
                                )}
                              </li>
                            );
                          })}
                        </ol>
                      )}
                    </section>
                  );
                })}
              </div>
            )}
          </Card>
        </div>

        {canWrite ? (
          <aside className="stack">
            <Card
              title={t("reference.form.process.title")}
              description={t("reference.form.process.subtitle")}
            >
              <ProcessForm locale={locale} revisions={revisionOptions} sites={siteOptions} />
            </Card>
            <Card
              title={t("reference.form.step.title")}
              description={t("reference.form.step.subtitle")}
            >
              <ProcessStepForm locale={locale} processes={processOptions} />
            </Card>
            <Card
              title={t("reference.form.element.title")}
              description={t("reference.form.element.subtitle")}
            >
              <WorkElementForm locale={locale} steps={stepOptions} categories={categoryOptions} />
            </Card>
          </aside>
        ) : null}
      </div>
    </>
  );
}
