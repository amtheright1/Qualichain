import { sites as siteTable } from "@qualichain/db/schema";
import { hasPermission } from "@qualichain/domain";
import { asc, eq } from "drizzle-orm";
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
import { createTranslator, getLocale } from "@/lib/i18n";
import { translateDynamic } from "@/lib/i18n/dictionaries";
import { listApqpProjects } from "@/server/apqp-services";
import { listInstruments } from "@/server/msa-services";
import { actorHasPermission } from "@/server/services";
import { requireRequestContext } from "@/server/session";
import { MsaForm } from "./msa-form";

const STATUS_TONES: Record<string, string> = {
  current: "tone-green",
  missing: "tone-amber",
  expired: "tone-red",
  failed: "tone-red",
  withdrawn: "tone-slate",
};

export default async function MsaPage() {
  const { db, actor } = await requireRequestContext();
  const locale = await getLocale(),
    t = createTranslator(locale);
  const projects = await listApqpProjects(db, actor, "msa:read");
  const projectLinks = projects.length ? (
    <Card title={locale === "fr" ? "Études par projet" : "Studies by project"}>
      <ul className="catalog-list">
        {projects.map((project) => (
          <li key={project.id}>
            <Link href={`/msa/projects/${project.id}`}>
              {project.code} · {project.name}
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  ) : null;
  if (!actorHasPermission(actor, "msa:read") && projects.length)
    return (
      <>
        <PageHeader title={t("msa.title")} />
        {projectLinks}
      </>
    );
  if (!actorHasPermission(actor, "msa:read"))
    return (
      <AccessDenied
        title={t("common.forbiddenTitle")}
        body={t("common.forbiddenBody")}
        backLabel={t("common.backToDashboard")}
      />
    );
  const now = new Date();
  const [instruments, siteRows] = await Promise.all([
    listInstruments(db, actor, now),
    db
      .select({ id: siteTable.id, code: siteTable.code, name: siteTable.name })
      .from(siteTable)
      .where(eq(siteTable.tenantId, actor.tenantId))
      .orderBy(asc(siteTable.code)),
  ]);
  const sites = actor.siteId ? siteRows.filter((site) => site.id === actor.siteId) : siteRows;
  const soon = new Date(now.getTime() + 30 * 86_400_000).toISOString().slice(0, 10);
  const today = now.toISOString().slice(0, 10);
  const manage =
    hasPermission(actor.role, "msa:manage") || actorHasPermission(actor, "msa:equipment");
  const active = instruments.filter((instrument) => instrument.status === "active");
  const siteName = (siteId: string) => sites.find((site) => site.id === siteId)?.code ?? siteId;
  const attention = active.filter(
    (instrument) =>
      instrument.calibrationStatus !== "current" ||
      (instrument.calibrationDueAt !== null && instrument.calibrationDueAt <= soon),
  );
  return (
    <>
      <PageHeader
        title={t("msa.title")}
        subtitle={t("msa.subtitle")}
        actions={
          <Link href="/msa/rules" className="btn btn-secondary">
            {t("msa.rules")}
          </Link>
        }
      />
      {projectLinks}
      <Alert tone="warning" title={t("msa.demoTitle")}>
        {t("msa.demoNotice")}
      </Alert>
      <div className="stats-grid">
        <StatCard label={t("msa.totalInstruments")} value={instruments.length} />
        <StatCard label={t("msa.activeInstruments")} value={active.length} tone="teal" />
        <StatCard
          label={t("msa.attentionInstruments")}
          value={attention.length}
          tone={attention.length ? "amber" : "default"}
          hint={t("msa.attentionHint")}
        />
      </div>
      {attention.length > 0 && (
        <Card
          title={locale === "fr" ? "Étalonnages à surveiller" : "Calibrations requiring attention"}
        >
          <ul className="reference-list">
            {attention.map((instrument) => (
              <li key={instrument.id}>
                <Link href={`/msa/instruments/${instrument.id}`}>
                  {instrument.code} · {instrument.name}
                </Link>
                {" · "}
                {instrument.calibrationStatus === "current"
                  ? locale === "fr"
                    ? "Échéance dans les 30 jours"
                    : "Due within 30 days"
                  : translateDynamic(locale, `msa.calibration.${instrument.calibrationStatus}`)}
                {instrument.calibrationDueAt && ` · ${instrument.calibrationDueAt}`}
              </li>
            ))}
          </ul>
        </Card>
      )}
      <Card title={t("msa.fleet")} description={t("msa.fleetHelp")}>
        {instruments.length ? (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>{t("msa.code")}</th>
                  <th>{t("msa.name")}</th>
                  <th>{t("msa.site")}</th>
                  <th>{t("msa.resolution")}</th>
                  <th>{t("msa.calibrationDue")}</th>
                  <th>{t("msa.status")}</th>
                </tr>
              </thead>
              <tbody>
                {instruments.map((instrument) => (
                  <tr key={instrument.id}>
                    <td>
                      <Link href={`/msa/instruments/${instrument.id}`}>{instrument.code}</Link>
                    </td>
                    <td>{instrument.name}</td>
                    <td>{siteName(instrument.siteId)}</td>
                    <td>
                      {instrument.resolution} {instrument.unit}
                    </td>
                    <td>
                      {instrument.calibrationDueAt ?? t("msa.none")}
                      {instrument.calibrationDueAt === today ? ` · ${t("msa.today")}` : null}
                    </td>
                    <td>
                      <Badge tone={STATUS_TONES[instrument.calibrationStatus] ?? "tone-slate"}>
                        {translateDynamic(
                          locale,
                          `msa.calibration.${instrument.calibrationStatus}`,
                        )}
                      </Badge>
                      {instrument.status === "withdrawn" ? (
                        <Badge tone="tone-slate">{t("msa.withdrawn")}</Badge>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title={t("msa.noInstruments")} body={t("msa.noInstrumentsHelp")} />
        )}
      </Card>
      {manage ? (
        <Card title={t("msa.newInstrument")} description={t("msa.newInstrumentHelp")}>
          {sites.length ? (
            <MsaForm
              kind="instrument"
              locale={locale}
              label={t("common.create")}
              hidden={actor.siteId ? { siteId: actor.siteId } : undefined}
              fields={[
                ...(actor.siteId
                  ? []
                  : [
                      {
                        name: "siteId",
                        label: t("msa.site"),
                        type: "select" as const,
                        required: true,
                        options: sites.map((site) => ({
                          id: site.id,
                          label: `${site.code} — ${site.name}`,
                        })),
                      },
                    ]),
                { name: "code", label: t("msa.code"), required: true },
                { name: "name", label: t("msa.name"), required: true },
                {
                  name: "resolution",
                  label: t("msa.resolution"),
                  type: "number",
                  required: true,
                  min: 0,
                  step: "any",
                },
                { name: "unit", label: t("msa.unit"), required: true },
              ]}
            />
          ) : (
            <p>{t("msa.noSite")}</p>
          )}
        </Card>
      ) : null}
    </>
  );
}
