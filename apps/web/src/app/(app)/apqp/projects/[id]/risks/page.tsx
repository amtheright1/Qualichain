import { hasPermission } from "@qualichain/domain";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AccessDenied, Badge, Card, EmptyState, PageHeader } from "@/components/ui";
import { formatDate } from "@/lib/format";
import { createTranslator, getLocale, type MessageKey } from "@/lib/i18n";
import { listProjectRisks, listRiskRatingProfiles } from "@/server/apqp-risk-services";
import { getApqpProject } from "@/server/apqp-services";
import { ServiceError } from "@/server/services";
import { requireRequestContext } from "@/server/session";
import {
  CreateProjectRiskForm,
  CreateRiskRatingProfileForm,
  UpdateProjectRiskForm,
} from "../../../apqp-extra-forms";

const RISK_STATUS_TONES: Record<string, string> = {
  open: "tone-amber",
  mitigating: "tone-sky",
  accepted: "tone-slate",
  closed: "tone-green",
};

export default async function ApqpProjectRisksPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ profile?: string }>;
}) {
  const context = await requireRequestContext();
  const locale = await getLocale();
  const t = createTranslator(locale);
  const { id } = await params;
  const { profile: selectedProfileId } = await searchParams;
  if (!hasPermission(context.actor.role, "apqp:read")) {
    return (
      <AccessDenied
        title={t("common.forbiddenTitle")}
        body={t("common.forbiddenBody")}
        backLabel={t("common.backToDashboard")}
      />
    );
  }
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    notFound();
  }

  let project: Awaited<ReturnType<typeof getApqpProject>>;
  let risks: Awaited<ReturnType<typeof listProjectRisks>>;
  let profiles: Awaited<ReturnType<typeof listRiskRatingProfiles>>;
  try {
    project = await getApqpProject(context.db, context.actor, id);
    risks = await listProjectRisks(context.db, context.actor, id);
    profiles = await listRiskRatingProfiles(context.db, context.actor);
  } catch (error) {
    if (error instanceof ServiceError && error.code === "project_access_denied") {
      return (
        <AccessDenied
          title={t("common.forbiddenTitle")}
          body={t("common.forbiddenBody")}
          backLabel={t("common.backToDashboard")}
        />
      );
    }
    throw error;
  }
  if (!project) {
    notFound();
  }
  const canManage = hasPermission(context.actor.role, "apqp:manage");
  const isAdmin = context.actor.role === "admin_client";
  const activeProfile =
    profiles.find((profile) => profile.id === selectedProfileId) ??
    profiles.find((profile) => profile.isDefault) ??
    profiles[0] ??
    null;
  const profileOptions = profiles.map((profile) => ({
    id: profile.id,
    label: `${profile.name} · v${profile.version}${profile.isDemo ? ` · ${t("apqp.risks.profileDemo")}` : ""}`,
  }));
  const memberOptions = project.teamMembers.map((member) => ({
    id: member.userId,
    label: member.displayName,
  }));
  const today = new Date().toISOString().slice(0, 10);
  const scaleMax = activeProfile?.scaleMax ?? 5;
  const severities = Array.from({ length: scaleMax }, (_, index) => scaleMax - index);

  return (
    <>
      <PageHeader
        eyebrow={`${project.code} · ${project.siteCode ?? t("common.notSet")}`}
        title={t("apqp.risks.title")}
        subtitle={t("apqp.risks.subtitle")}
        actions={
          <Link className="btn btn-secondary" href={`/apqp/projects/${project.id}`}>
            {t("apqp.risks.backToProject")}
          </Link>
        }
      />

      {activeProfile ? (
        <>
          <Card title={t("apqp.risks.matrix")} description={t("apqp.risks.matrixHelp")}>
            {profiles.length > 1 ? (
              <div className="inline-actions profile-tabs">
                {profiles.map((profile) => (
                  <Link
                    key={profile.id}
                    className={
                      profile.id === activeProfile.id
                        ? "btn btn-secondary is-active"
                        : "btn btn-ghost"
                    }
                    href={`/apqp/projects/${project.id}/risks?profile=${profile.id}`}
                  >
                    {profile.name} · v{profile.version}
                  </Link>
                ))}
              </div>
            ) : null}
            <div className="risk-matrix-wrap">
              <table className="risk-matrix">
                <thead>
                  <tr>
                    <th scope="col">{t("apqp.risks.probability")}</th>
                    {severities.map((severity) => (
                      <th key={severity} scope="col">
                        {t("apqp.risks.severity")} {severity}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {severities.map((probability) => (
                    <tr key={probability}>
                      <th scope="row">{probability}</th>
                      {severities.map((severity) => {
                        const score = probability * severity;
                        const band = activeProfile.bands.find(
                          (item) => score >= item.minScore && score <= item.maxScore,
                        );
                        return (
                          <td key={severity} title={band?.label ?? t("apqp.risks.noBand")}>
                            <span>{score}</span>
                            {band ? <small>{band.label}</small> : null}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="muted">
              {activeProfile.name} · v{activeProfile.version}
              {activeProfile.isDemo ? ` · ${t("apqp.risks.profileDemo")}` : ""}
            </p>
          </Card>

          {isAdmin ? (
            <Card
              title={t("apqp.risks.profile.create")}
              description={t("apqp.risks.profile.adminOnly")}
            >
              <CreateRiskRatingProfileForm projectId={project.id} locale={locale} />
            </Card>
          ) : null}

          <Card title={t("apqp.risks.title")}>
            {risks.length === 0 ? (
              <EmptyState title={t("apqp.risks.empty")} />
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th scope="col">{t("apqp.risks.code")}</th>
                      <th scope="col">{t("apqp.risks.name")}</th>
                      <th scope="col">{t("apqp.risks.probability")}</th>
                      <th scope="col">{t("apqp.risks.severity")}</th>
                      <th scope="col">{t("apqp.risks.score")}</th>
                      <th scope="col">{t("apqp.risks.band")}</th>
                      <th scope="col">{t("apqp.risks.status")}</th>
                      <th scope="col">{t("apqp.risks.owner")}</th>
                      <th scope="col">{t("apqp.risks.dueDate")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {risks.map((risk) => (
                      <tr key={risk.id}>
                        <td>{risk.code}</td>
                        <td>
                          <strong>{risk.title}</strong>
                          {risk.category ? <div className="muted">{risk.category}</div> : null}
                          {canManage ? (
                            <UpdateProjectRiskForm
                              projectId={project.id}
                              risk={risk}
                              members={memberOptions}
                              locale={locale}
                            />
                          ) : null}
                        </td>
                        <td>{risk.probability}</td>
                        <td>{risk.severity}</td>
                        <td>
                          <strong>{risk.score}</strong>
                        </td>
                        <td>{risk.bandLabel ?? t("apqp.risks.noBand")}</td>
                        <td>
                          <Badge tone={RISK_STATUS_TONES[risk.status] ?? "tone-slate"}>
                            {t(`apqp.risks.status.${risk.status}` as MessageKey)}
                          </Badge>
                          {risk.status !== "closed" && risk.dueDate && risk.dueDate < today ? (
                            <Badge tone="tone-red">{t("apqp.risks.overdue")}</Badge>
                          ) : null}
                        </td>
                        <td>{risk.ownerName ?? "—"}</td>
                        <td>{risk.dueDate ? formatDate(locale, risk.dueDate) : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          {canManage ? (
            <Card title={t("apqp.risks.create")}>
              <CreateProjectRiskForm
                projectId={project.id}
                profiles={profileOptions}
                members={memberOptions}
                locale={locale}
              />
            </Card>
          ) : null}
        </>
      ) : (
        <>
          <EmptyState title={t("apqp.risks.noProfile")} />
          {isAdmin ? (
            <Card title={t("apqp.risks.profile.create")}>
              <CreateRiskRatingProfileForm projectId={project.id} locale={locale} />
            </Card>
          ) : null}
        </>
      )}
    </>
  );
}
