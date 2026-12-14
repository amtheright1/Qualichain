import { spcAlerts, spcReactionSteps, users } from "@qualichain/db/schema";
import { hasPermission } from "@qualichain/domain";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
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
import { listInstruments } from "@/server/msa-services";
import { requireRequestContext } from "@/server/session";
import { listAccessibleCharacteristics } from "@/server/spc-ui";
import { SpcForm } from "../spc-form";

const dateTime = (date: Date) => date.toISOString().slice(0, 16).replace("T", " ");
const REACTION_KINDS = [
  "containment",
  "investigation",
  "corrective",
  "verification",
  "closure",
] as const;

export default async function SpcAlertsPage() {
  const { db, actor } = await requireRequestContext();
  const locale = await getLocale(),
    t = createTranslator(locale);
  if (!hasPermission(actor.role, "quality:read"))
    return (
      <AccessDenied
        title={t("common.forbiddenTitle")}
        body={t("common.forbiddenBody")}
        backLabel={t("common.backToDashboard")}
      />
    );
  const now = new Date();
  const [characteristics, instruments] = await Promise.all([
    listAccessibleCharacteristics(db, actor),
    listInstruments(db, actor, now),
  ]);
  const characteristicIds = characteristics.map((characteristic) => characteristic.id);
  const alerts = characteristicIds.length
    ? await db
        .select()
        .from(spcAlerts)
        .where(
          and(
            eq(spcAlerts.tenantId, actor.tenantId),
            inArray(spcAlerts.characteristicId, characteristicIds),
          ),
        )
        .orderBy(desc(spcAlerts.openedAt), desc(spcAlerts.id))
    : [];
  const steps = alerts.length
    ? await db
        .select()
        .from(spcReactionSteps)
        .where(
          and(
            eq(spcReactionSteps.tenantId, actor.tenantId),
            inArray(
              spcReactionSteps.alertId,
              alerts.map((alert) => alert.id),
            ),
          ),
        )
        .orderBy(asc(spcReactionSteps.createdAt))
    : [];
  const userIds = [...new Set(steps.map((step) => step.actorUserId))];
  const people = userIds.length
    ? await db
        .select({ id: users.id, displayName: users.displayName })
        .from(users)
        .where(inArray(users.id, userIds))
    : [];
  const personName = (userId: string) =>
    people.find((person) => person.id === userId)?.displayName ?? userId;
  const stepsByAlert = new Map<string, typeof steps>();
  for (const step of steps) {
    const current = stepsByAlert.get(step.alertId) ?? [];
    current.push(step);
    stepsByAlert.set(step.alertId, current);
  }
  const characteristicLabel = (characteristicId: string) => {
    const found = characteristics.find((characteristic) => characteristic.id === characteristicId);
    return found ? `${found.code} — ${found.name}` : characteristicId;
  };
  const instrumentLabel = (instrumentId: string) => {
    const found = instruments.find((instrument) => instrument.id === instrumentId);
    return found ? `${found.code} — ${found.name}` : instrumentId;
  };
  const signalLabel = (alert: (typeof alerts)[number]) =>
    [
      translateDynamic(locale, `spc.rule.${alert.ruleKind}`),
      alert.signalKey.endsWith(":dispersion") ? "Dispersion" : null,
    ]
      .filter(Boolean)
      .join(" · ");
  const open = alerts.filter((alert) => alert.status === "open");
  const closed = alerts.filter((alert) => alert.status === "closed");
  const canWrite = hasPermission(actor.role, "quality:write");
  return (
    <>
      <PageHeader
        title={t("spc.alertsTitle")}
        subtitle={t("spc.alertsSubtitle")}
        actions={
          <Link href="/spc" className="btn btn-secondary">
            {t("spc.backToSpc")}
          </Link>
        }
      />
      <Alert tone="warning" title={t("spc.demoTitle")}>
        {t("spc.demoNotice")}
      </Alert>
      <div className="stats-grid">
        <StatCard label={t("spc.totalAlerts")} value={alerts.length} />
        <StatCard
          label={t("spc.openAlerts")}
          value={open.length}
          tone={open.length ? "amber" : "default"}
        />
        <StatCard label={t("spc.closedAlerts")} value={closed.length} tone="teal" />
      </div>
      <Card title={t("spc.alerts")} description={t("spc.alertsHelp")}>
        {alerts.length ? (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>{t("spc.characteristic")}</th>
                  <th>{t("spc.instrument")}</th>
                  <th>{t("spc.rule")}</th>
                  <th>{t("spc.openedAt")}</th>
                  <th>{t("spc.status")}</th>
                </tr>
              </thead>
              <tbody>
                {alerts.map((alert) => (
                  <tr key={alert.id}>
                    <td>{characteristicLabel(alert.characteristicId)}</td>
                    <td>{instrumentLabel(alert.instrumentId)}</td>
                    <td>{signalLabel(alert)}</td>
                    <td>{dateTime(alert.openedAt)}</td>
                    <td>
                      <Badge tone={alert.status === "open" ? "tone-amber" : "tone-slate"}>
                        {alert.status === "open" ? t("spc.open") : t("spc.closed")}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title={t("spc.noAlerts")} body={t("spc.noAlertsHelp")} />
        )}
        <p>{t("spc.notificationNote")}</p>
      </Card>
      {alerts.map((alert) => {
        const stepsForAlert = stepsByAlert.get(alert.id) ?? [];
        return (
          <Card
            key={alert.id}
            title={characteristicLabel(alert.characteristicId)}
            description={`${signalLabel(alert)} · ${instrumentLabel(alert.instrumentId)}`}
          >
            <p>
              <Badge tone={alert.status === "open" ? "tone-amber" : "tone-slate"}>
                {alert.status === "open" ? t("spc.open") : t("spc.closed")}
              </Badge>{" "}
              {t("spc.openedAt")}: {dateTime(alert.openedAt)}
              {alert.closedAt ? ` · ${t("spc.closedAt")}: ${dateTime(alert.closedAt)}` : null}
            </p>
            <p>
              <strong>{t("spc.reactions")}</strong>
            </p>
            {stepsForAlert.length ? (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>{t("spc.reactionKind")}</th>
                      <th>{t("spc.reactionNotes")}</th>
                      <th>{t("spc.recordedBy")}</th>
                      <th>{t("spc.recordedAt")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stepsForAlert.map((step) => (
                      <tr key={step.id}>
                        <td>{translateDynamic(locale, `spc.reaction.kind.${step.kind}`)}</td>
                        <td>{step.notes}</td>
                        <td>{personName(step.actorUserId)}</td>
                        <td>{dateTime(step.createdAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p>{t("spc.noReactions")}</p>
            )}
            {canWrite && alert.status === "open" ? (
              <SpcForm
                kind="reaction"
                locale={locale}
                label={t("spc.addReaction")}
                hidden={{ alertId: alert.id }}
                fields={[
                  {
                    name: "reactionKind",
                    label: t("spc.reactionKind"),
                    type: "select",
                    required: true,
                    options: REACTION_KINDS.map((kind) => ({
                      id: kind,
                      label: translateDynamic(locale, `spc.reaction.kind.${kind}`),
                    })),
                    help: t("spc.closureNote"),
                  },
                  {
                    name: "notes",
                    label: t("spc.reactionNotes"),
                    type: "textarea",
                    required: true,
                    help: t("spc.reactionNotesHelp"),
                  },
                ]}
              />
            ) : null}
          </Card>
        );
      })}
    </>
  );
}
