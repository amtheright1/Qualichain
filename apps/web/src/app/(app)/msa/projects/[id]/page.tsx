import { characteristics, msaRuleSets, msaStudies, productRevisions } from "@qualichain/db/schema";
import { and, asc, desc, eq, inArray, or } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Card, EmptyState, PageHeader } from "@/components/ui";
import { createTranslator, getLocale, translateDynamic } from "@/lib/i18n";
import { assertProjectModulePermission, canUseProjectModule } from "@/server/apqp-services";
import { evidenceProject } from "@/server/evidence-project";
import { listApprovedProjectReferenceRevisions } from "@/server/industrial-reference";
import { listInstruments } from "@/server/msa-services";
import { requireRequestContext } from "@/server/session";
import { MsaForm } from "../../msa-form";

export default async function MsaProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { db, actor } = await requireRequestContext();
  if (!(await canUseProjectModule(db, actor, id, "msa:read"))) notFound();
  const project = await assertProjectModulePermission(db, actor, id, "msa:read");
  const locale = await getLocale();
  const fr = locale === "fr";
  const t = createTranslator(locale);
  const canManage = await canUseProjectModule(db, actor, id, "msa:manage");
  const shared = await listApprovedProjectReferenceRevisions(db, actor, {
    projectId: id,
    siteId: project.siteId,
  });
  const [canonical, instruments, rules] = await Promise.all([
    db
      .select({ id: characteristics.id, code: characteristics.code, name: characteristics.name })
      .from(characteristics)
      .innerJoin(
        productRevisions,
        and(
          eq(productRevisions.id, characteristics.productRevisionId),
          eq(productRevisions.tenantId, actor.tenantId),
        ),
      )
      .where(
        and(
          eq(characteristics.tenantId, actor.tenantId),
          or(
            eq(productRevisions.projectId, id),
            inArray(
              productRevisions.id,
              shared.map((r) => r.id),
            ),
          ),
        ),
      )
      .orderBy(asc(characteristics.code)),
    listInstruments(db, actor, new Date(), id),
    canManage
      ? db
          .select()
          .from(msaRuleSets)
          .where(eq(msaRuleSets.tenantId, actor.tenantId))
          .orderBy(desc(msaRuleSets.version))
      : Promise.resolve([]),
  ]);
  const studies = canonical.length
    ? await db
        .select({
          id: msaStudies.id,
          characteristicId: msaStudies.characteristicId,
          instrumentId: msaStudies.instrumentId,
          kind: msaStudies.kind,
          acceptable: msaStudies.acceptable,
          createdAt: msaStudies.createdAt,
        })
        .from(msaStudies)
        .where(
          and(
            eq(msaStudies.tenantId, actor.tenantId),
            eq(evidenceProject(msaStudies), id),
            inArray(
              msaStudies.characteristicId,
              canonical.map((row) => row.id),
            ),
          ),
        )
        .orderBy(desc(msaStudies.createdAt))
        .limit(50)
    : [];
  const active = instruments.filter(({ status }) => status === "active");
  return (
    <>
      <PageHeader eyebrow="MSA" title={`${project.code} · ${project.name}`} />
      <Card title={fr ? "Études du projet" : "Project studies"}>
        {studies.length ? (
          <ul className="catalog-list">
            {studies.map((study) => (
              <li key={study.id}>
                <strong>{canonical.find(({ id }) => id === study.characteristicId)?.code}</strong>
                <Link href={`/msa/studies/${study.id}`}>
                  {translateDynamic(locale, `msa.kind.${study.kind}`)}
                </Link>
                <span>{instruments.find(({ id }) => id === study.instrumentId)?.name}</span>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState
            title={
              fr
                ? "Aucune étude MSA associée au projet."
                : "No MSA studies are linked to the project."
            }
          />
        )}
      </Card>
      {canManage && (
        <Card title={fr ? "Enregistrer une étude" : "Record a study"}>
          {active.length && canonical.length && rules.length ? (
            <MsaForm
              kind="study"
              hidden={{ projectId: id }}
              locale={locale}
              label={t("common.create")}
              fields={[
                {
                  name: "characteristicId",
                  type: "select",
                  label: fr ? "Caractéristique du projet" : "Project characteristic",
                  required: true,
                  options: canonical.map(({ id, code, name }) => ({
                    id,
                    label: `${code} · ${name}`,
                  })),
                },
                {
                  name: "instrumentId",
                  type: "select",
                  label: fr ? "Instrument du site" : "Site instrument",
                  required: true,
                  options: active.map(({ id, code, name }) => ({ id, label: `${code} · ${name}` })),
                },
                {
                  name: "ruleSetId",
                  type: "select",
                  label: fr ? "Règles MSA" : "MSA rules",
                  required: true,
                  options: rules.map(({ id, code, version }) => ({
                    id,
                    label: `${code} · v${version}`,
                  })),
                },
                {
                  name: "kindValue",
                  type: "select",
                  label: fr ? "Type d’étude" : "Study type",
                  required: true,
                  options: [
                    "anova",
                    "average_range",
                    "attribute",
                    "bias",
                    "linearity",
                    "stability",
                  ].map((id) => ({ id, label: translateDynamic(locale, `msa.kind.${id}`) })),
                },
                {
                  name: "observations",
                  type: "textarea",
                  label: fr ? "Observations JSON" : "JSON observations",
                  required: true,
                },
                {
                  name: "rangeConstants",
                  type: "textarea",
                  label: fr ? "Constantes de plage JSON" : "JSON range constants",
                },
              ]}
            />
          ) : (
            <p>
              {fr
                ? "Une caractéristique, un instrument actif du site et un jeu de règles MSA sont nécessaires."
                : "A characteristic, an active site instrument and an MSA rule set are required."}
            </p>
          )}
        </Card>
      )}
    </>
  );
}
