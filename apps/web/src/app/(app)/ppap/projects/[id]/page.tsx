import { ppapLevelRules, productRevisions, products } from "@qualichain/db/schema";
import { and, asc, eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AccessDenied, Alert, Badge, Card, EmptyState, PageHeader } from "@/components/ui";
import { createTranslator, getLocale } from "@/lib/i18n";
import { translateDynamic } from "@/lib/i18n/dictionaries";
import { canUseProjectModule, listApqpProjects } from "@/server/apqp-services";
import { listApprovedProjectReferenceRevisions } from "@/server/industrial-reference";
import { listPpapProfiles, listPpapSubmissions } from "@/server/ppap-services";
import { requireRequestContext } from "@/server/session";
import { type PpapField, PpapForm } from "../../ppap-form";

export default async function PpapProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { db, actor } = await requireRequestContext();
  const locale = await getLocale();
  const t = createTranslator(locale);
  if (!(await canUseProjectModule(db, actor, id, "ppap:read")))
    return (
      <AccessDenied
        title={t("common.forbiddenTitle")}
        body={t("common.forbiddenBody")}
        backLabel={t("common.backToDashboard")}
      />
    );

  const projects = await listApqpProjects(db, actor, "ppap:read");
  const project = projects.find((row) => row.id === id);
  if (!project) notFound();

  const canManage = await canUseProjectModule(db, actor, id, "ppap:manage");
  const [submissions, revisions, attached, profiles, levelRules] = await Promise.all([
    listPpapSubmissions(db, actor, id),
    canManage
      ? db
          .select({
            id: productRevisions.id,
            revision: productRevisions.revision,
            productCode: products.code,
          })
          .from(productRevisions)
          .innerJoin(
            products,
            and(eq(productRevisions.productId, products.id), eq(products.tenantId, actor.tenantId)),
          )
          .where(
            and(
              eq(productRevisions.tenantId, actor.tenantId),
              eq(productRevisions.projectId, id),
              eq(productRevisions.status, "approved"),
              eq(products.tenantId, actor.tenantId),
            ),
          )
          .orderBy(asc(products.code), asc(productRevisions.revision))
      : [],
    canManage
      ? listApprovedProjectReferenceRevisions(db, actor, { projectId: id, siteId: project.siteId })
      : [],
    listPpapProfiles(db, actor, id),
    db
      .select()
      .from(ppapLevelRules)
      .where(eq(ppapLevelRules.tenantId, actor.tenantId))
      .orderBy(asc(ppapLevelRules.level)),
  ]);

  const approvedRevisions = [
    ...new Map([...revisions, ...attached].map((revision) => [revision.id, revision])).values(),
  ];
  const levelOptions = profiles.flatMap((profile) =>
    levelRules
      .filter((level) => level.profileId === profile.id)
      .map((level) => ({
        id: `${profile.id}|${level.level}`,
        label: `${profile.code} v${profile.version} · ${translateDynamic(
          locale,
          "ppap.levelShort",
          {
            number: level.level,
          },
        )} — ${level.label}`,
      })),
  );
  const fields: PpapField[] = [
    {
      name: "code",
      label: translateDynamic(locale, "ppap.submissionCode"),
      required: true,
      placeholder: "PPAP-2026-001",
    },
    {
      name: "productRevisionId",
      label: translateDynamic(locale, "ppap.selectRevision"),
      type: "select",
      required: true,
      options: approvedRevisions.map((revision) => ({
        id: revision.id,
        label: `${revision.productCode} · ${revision.revision}`,
      })),
    },
    {
      name: "profileLevel",
      label: translateDynamic(locale, "ppap.selectProfileLevel"),
      type: "select",
      required: true,
      options: levelOptions,
    },
  ];

  return (
    <>
      <PageHeader
        eyebrow={translateDynamic(locale, "ppap.title")}
        title={`${project.code} — ${project.name}`}
        subtitle={translateDynamic(locale, "ppap.projectSubtitle")}
        actions={
          <Link href="/ppap" className="btn btn-secondary">
            {translateDynamic(locale, "ppap.back")}
          </Link>
        }
      />
      <Alert tone="warning" title={translateDynamic(locale, "ppap.demoTitle")}>
        {translateDynamic(locale, "ppap.demoNotice")}
      </Alert>
      <Card
        title={translateDynamic(locale, "ppap.submissions")}
        description={translateDynamic(locale, "ppap.submissionsHelp")}
      >
        {submissions.length ? (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>{translateDynamic(locale, "ppap.submissionCode")}</th>
                  <th>{translateDynamic(locale, "ppap.revision")}</th>
                  <th>{translateDynamic(locale, "ppap.level")}</th>
                  <th>{translateDynamic(locale, "ppap.status")}</th>
                  <th>{translateDynamic(locale, "ppap.createdAt")}</th>
                  <th>{translateDynamic(locale, "ppap.open")}</th>
                </tr>
              </thead>
              <tbody>
                {submissions.map((submission) => (
                  <tr key={submission.id}>
                    <td>{submission.code}</td>
                    <td>
                      {submission.productCode && submission.revision
                        ? `${submission.productCode} · ${submission.revision}`
                        : translateDynamic(locale, "ppap.none")}
                    </td>
                    <td>{submission.level}</td>
                    <td>
                      <Badge
                        tone={submission.status === "psw_signed" ? "tone-indigo" : "tone-slate"}
                      >
                        {translateDynamic(locale, `ppap.status.${submission.status}`)}
                      </Badge>
                    </td>
                    <td>{submission.createdAt.toISOString().slice(0, 10)}</td>
                    <td>
                      <Link
                        href={`/ppap/projects/${id}/submissions/${submission.id}`}
                        className="btn btn-secondary btn-sm"
                      >
                        {translateDynamic(locale, "ppap.open")}
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            title={translateDynamic(locale, "ppap.noSubmissions")}
            body={translateDynamic(locale, "ppap.noSubmissionsHelp")}
          />
        )}
      </Card>
      <Card
        title={translateDynamic(locale, "ppap.newSubmission")}
        description={translateDynamic(locale, "ppap.newSubmissionHelp")}
      >
        {canManage ? (
          levelOptions.length && approvedRevisions.length ? (
            <PpapForm
              kind="submission"
              locale={locale}
              label={translateDynamic(locale, "ppap.createSubmission")}
              hidden={{ projectId: id }}
              fields={fields}
            />
          ) : (
            <p className="muted">
              {!approvedRevisions.length
                ? translateDynamic(locale, "ppap.noApprovedRevision")
                : translateDynamic(locale, "ppap.noConfiguredLevels")}
            </p>
          )
        ) : (
          <p className="muted">{translateDynamic(locale, "ppap.manageForbidden")}</p>
        )}
      </Card>
    </>
  );
}
