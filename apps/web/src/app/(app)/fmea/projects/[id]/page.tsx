import { productRevisions, products } from "@qualichain/db/schema";
import { hasPermission } from "@qualichain/domain";
import { and, eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AccessDenied, Card, EmptyState, PageHeader } from "@/components/ui";
import { createTranslator, getLocale } from "@/lib/i18n";
import { assertProjectModulePermission, canUseProjectModule } from "@/server/apqp-services";
import {
  listFmeaLibraries,
  listFmeaRatingProfiles,
  listFmeaRoutingChoices,
  listFmeas,
} from "@/server/fmea-services";
import { listApprovedProjectReferenceRevisions } from "@/server/industrial-reference";
import { requireRequestContext } from "@/server/session";
import { FmeaForm } from "../../forms";

export default async function FmeaProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { db, actor } = await requireRequestContext();
  const locale = await getLocale(),
    t = createTranslator(locale);
  if (!(await canUseProjectModule(db, actor, id, "fmea:read")))
    return (
      <AccessDenied
        title={t("common.forbiddenTitle")}
        body={t("common.forbiddenBody")}
        backLabel={t("common.backToDashboard")}
      />
    );
  const project = await assertProjectModulePermission(db, actor, id, "fmea:read", true);
  const canManage = await canUseProjectModule(db, actor, id, "fmea:manage");
  if (!project) notFound();
  const families = [
    ...new Set(
      (hasPermission(actor.role, "fmea:read") ? await listFmeaLibraries(db, actor) : []).flatMap(
        (lib) => lib.processFamily ?? [],
      ),
    ),
  ];
  const [documents, profiles, revisions, attached, routings] = await Promise.all([
    listFmeas(db, actor, id),
    listFmeaRatingProfiles(db, actor, id),
    db
      .select({
        id: productRevisions.id,
        revision: productRevisions.revision,
        productCode: products.code,
      })
      .from(productRevisions)
      .innerJoin(products, eq(productRevisions.productId, products.id))
      .where(
        and(
          eq(productRevisions.tenantId, actor.tenantId),
          eq(products.tenantId, actor.tenantId),
          eq(productRevisions.projectId, id),
        ),
      ),
    canManage
      ? listApprovedProjectReferenceRevisions(db, actor, { projectId: id, siteId: project.siteId })
      : [],
    canManage ? listFmeaRoutingChoices(db, actor, id) : [],
  ]);
  const choices = [...new Map([...revisions, ...attached].map((row) => [row.id, row])).values()];
  return (
    <>
      <PageHeader
        eyebrow={t("fmea.title")}
        title={`${project.code} — ${project.name}`}
        actions={
          <Link href="/fmea" className="btn btn-secondary">
            {t("fmea.back")}
          </Link>
        }
      />
      <Card title={t("fmea.documents")}>
        {documents.length ? (
          documents.map((document) => (
            <p key={document.id}>
              <Link href={`/fmea/projects/${id}/${document.id}`}>
                {document.code} — {document.name} ({document.type.toUpperCase()})
              </Link>
            </p>
          ))
        ) : (
          <EmptyState title={t("fmea.emptyDocuments")} />
        )}
      </Card>
      {canManage ? (
        <Card title={t("fmea.newDocument")}>
          <FmeaForm
            kind="document"
            hidden={{ projectId: id }}
            locale={locale}
            label={t("common.create")}
            fields={[
              { name: "code", label: t("fmea.code"), required: true },
              { name: "name", label: t("fmea.name"), required: true },
              {
                name: "type",
                label: t("fmea.type"),
                type: "select",
                required: true,
                options: [
                  { id: "pfmea", label: "PFMEA" },
                  { id: "dfmea", label: "DFMEA" },
                ],
              },
              {
                name: "productRevisionId",
                label: t("fmea.revisionId"),
                type: "select",
                options: choices.map((revision) => ({
                  id: revision.id,
                  label: `${revision.productCode} — ${revision.revision}`,
                })),
              },
              {
                name: "routingVersionId",
                label: t("fmea.routing"),
                type: "select",
                options: routings.map((routing) => ({
                  id: routing.id,
                  label: `${routing.productCode} · ${routing.revision} / ${routing.code} · ${routing.name} v${routing.version}`,
                })),
              },
              {
                name: "processFamily",
                label: t("fmea.family"),
                type: "select",
                options: families.map((id) => ({ id, label: id })),
              },
              {
                name: "ratingProfileId",
                label: t("fmea.profile"),
                type: "select",
                options: profiles.map((profile) => ({
                  id: profile.id,
                  label: `${profile.code} v${profile.version}${profile.isDemo ? ` — ${t("fmea.demo")}` : ""}`,
                })),
              },
            ]}
          />
        </Card>
      ) : null}
    </>
  );
}
