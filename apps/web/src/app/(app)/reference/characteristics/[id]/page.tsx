import Link from "next/link";
import { notFound } from "next/navigation";
import { linkCharacteristicFormAction, unlinkCharacteristicFormAction } from "@/actions/reference";
import { IndustrialForm } from "@/components/industrial-form";
import { SubmitButton } from "@/components/submit-button";
import { AccessDenied, Alert, Badge, Card, EmptyState, PageHeader } from "@/components/ui";
import { formatDate, formatNumber } from "@/lib/format";
import { createTranslator, getLocale, type MessageKey, translateDynamic } from "@/lib/i18n";
import { industrialLabels } from "@/lib/industrial-reference-labels";
import {
  hasOrganizationReferencePermission,
  listIndustrialSpecificationHistory,
} from "@/server/industrial-reference";
import { listIndustrialInfluences } from "@/server/industrial-specification";
import {
  getCharacteristic,
  listCharacteristics,
  listLinkableProcessSteps,
} from "@/server/reference-services";
import { actorHasPermission } from "@/server/services";
import { requireRequestContext } from "@/server/session";
import { ReferenceBreadcrumb } from "../../industrial-ui";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const CLASS_TONES: Record<string, string> = {
  CC: "tone-red",
  SC: "tone-amber",
  KC: "tone-indigo",
};

const CONSUMER_MODULES: MessageKey[] = [
  "module.apqp",
  "module.amdec",
  "module.pds",
  "module.spc",
  "module.ppap",
];

function numberOrDash(locale: "fr" | "en", value: number | null): string {
  return value === null ? "—" : formatNumber(locale, value);
}

export default async function CharacteristicDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ linked?: string; unlinked?: string; error?: string; saved?: string }>;
}) {
  const context = await requireRequestContext();
  const locale = await getLocale();
  const t = createTranslator(locale);
  const tr = industrialLabels(locale);
  const { id } = await params;
  const query = await searchParams;

  if (
    context.actor.industrialAccess === false ||
    !actorHasPermission(context.actor, "reference:read")
  ) {
    return (
      <AccessDenied
        title={t("common.forbiddenTitle")}
        body={t("common.forbiddenBody")}
        backLabel={t("common.backToDashboard")}
      />
    );
  }
  if (!UUID_PATTERN.test(id)) {
    notFound();
  }

  const characteristic = await getCharacteristic(context.db, context.actor, id);
  if (!characteristic) {
    notFound();
  }

  const canWrite = actorHasPermission(context.actor, "reference:write");
  const linkableSteps = canWrite
    ? await listLinkableProcessSteps(context.db, context.actor, characteristic.id)
    : [];
  const returnTo = `/reference/characteristics/${characteristic.id}`;
  const unitSuffix = characteristic.unit ? ` ${characteristic.unit}` : "";
  const history = hasOrganizationReferencePermission(context.actor, "reference:history")
    ? await listIndustrialSpecificationHistory(context.db, context.actor, characteristic.identityId)
    : null;
  const canDefine = hasOrganizationReferencePermission(context.actor, "reference:define");
  const canReadInfluences = hasOrganizationReferencePermission(context.actor, "reference:read");
  const [influences, targets] = await Promise.all([
    canReadInfluences
      ? listIndustrialInfluences(context.db, context.actor, characteristic.identityId)
      : [],
    canDefine && characteristic.nature === "process"
      ? listCharacteristics(context.db, context.actor, {
          productRevisionId: characteristic.productRevisionId,
        })
      : [],
  ]);

  return (
    <>
      <ReferenceBreadcrumb
        locale={locale}
        items={[
          { label: tr("specifications"), href: "/reference/characteristics" },
          { label: characteristic.code },
        ]}
      />
      <PageHeader
        eyebrow={`${characteristic.productCode} · ${characteristic.revision}`}
        title={`${characteristic.code} — ${characteristic.name}`}
        subtitle={characteristic.description ?? undefined}
        actions={
          <>
            {history && (
              <Link className="btn btn-secondary" href={`${returnTo}/impact`}>
                {locale === "fr" ? "Usages et impact" : "Usage and impact"}
              </Link>
            )}
            {canReadInfluences && characteristic.nature === "process" && (
              <Link className="btn btn-secondary" href={`${returnTo}/process-versions`}>
                {locale === "fr" ? "Versions processus" : "Process versions"}
              </Link>
            )}
            <Link className="btn btn-secondary" href="/reference/characteristics">
              {t("reference.characteristics.back")}
            </Link>
          </>
        }
      />
      {query.saved && <Alert tone="success">{tr("saved")}</Alert>}
      <Card title={tr("version")}>
        <dl className="detail-list">
          <div>
            <dt>{tr("identity")}</dt>
            <dd>
              <code>{characteristic.identityId}</code>
            </dd>
          </div>
          <div>
            <dt>{tr("exactId")}</dt>
            <dd>
              <code>{characteristic.id}</code> · V{characteristic.specificationVersion}
            </dd>
          </div>
          <div>
            <dt>{tr("nature")}</dt>
            <dd>
              {tr(characteristic.nature)} ·{" "}
              {tr(characteristic.specificationMode ?? characteristic.specificationKind)}
            </dd>
          </div>
          {characteristic.acceptanceCriterion && (
            <div>
              <dt>{tr("criteria")}</dt>
              <dd>{characteristic.acceptanceCriterion}</dd>
            </div>
          )}
        </dl>
      </Card>
      {canReadInfluences &&
        (influences.length > 0 ||
          (canDefine && targets.some((item) => item.nature === "product"))) && (
          <Card title={tr("influences")}>
            <ul className="reference-list">
              {influences.map((item) => (
                <li key={item.id}>
                  {item.processCode} → {item.productCode} · {item.reason}
                </li>
              ))}
            </ul>
            {canDefine && targets.some((item) => item.nature === "product") && (
              <IndustrialForm
                operation="influence"
                locale={locale}
                submitLabel={tr("influenceAdd")}
                hidden={{ processIdentityId: characteristic.identityId }}
                fields={[
                  {
                    name: "productIdentityId",
                    label: tr("product"),
                    type: "select",
                    required: true,
                    options: targets
                      .filter((item) => item.nature === "product")
                      .map((item) => ({
                        value: item.identityId,
                        label: `${item.code} · ${item.name}`,
                      })),
                  },
                  { name: "reason", label: tr("reason"), type: "textarea", required: true },
                ]}
              />
            )}
          </Card>
        )}
      {history && (
        <Card title={tr("history")}>
          <ul className="reference-list">
            {history.map(({ specification, revisionStatus }) => (
              <li key={specification.id}>
                <Link className="link" href={`/reference/characteristics/${specification.id}`}>
                  V{specification.specificationVersion} · {specification.name}
                </Link>{" "}
                · {t(`reference.status.${revisionStatus}` as MessageKey)}
                {" · "}
                {specification.acceptanceCriterion ??
                  `${specification.nominalValue ?? "—"} [${specification.lowerLimit ?? "—"} – ${specification.upperLimit ?? "—"}] ${specification.unit ?? ""}`}
              </li>
            ))}
          </ul>
        </Card>
      )}
      {canDefine && ["approved", "superseded"].includes(characteristic.revisionStatus) && (
        <Link className="btn btn-secondary" href={`/reference/characteristics/new?previous=${id}`}>
          {tr("successor")}
        </Link>
      )}

      {query.linked ? <Alert tone="success">{t("reference.characteristics.linked")}</Alert> : null}
      {query.unlinked ? (
        <Alert tone="success">{t("reference.characteristics.unlinked")}</Alert>
      ) : null}
      {query.error ? (
        <Alert tone="error">{translateDynamic(locale, `errors.${query.error}`)}</Alert>
      ) : null}

      <div className="split">
        <div className="stack">
          <Card
            title={t("reference.characteristics.facts")}
            actions={
              <Badge tone={CLASS_TONES[characteristic.classCode] ?? "tone-slate"}>
                {characteristic.classCode}
              </Badge>
            }
          >
            <dl className="detail-list">
              <div>
                <dt>{t("common.product")}</dt>
                <dd>
                  {characteristic.productCode} · {characteristic.productName}
                </dd>
              </div>
              <div>
                <dt>{t("common.revision")}</dt>
                <dd>{characteristic.revision}</dd>
              </div>
              <div>
                <dt>{t("common.project")}</dt>
                <dd>{characteristic.projectCode ?? characteristic.projectName ?? "—"}</dd>
              </div>
              <div>
                <dt>{t("common.site")}</dt>
                <dd>{characteristic.siteName ?? "—"}</dd>
              </div>
              <div>
                <dt>{t("common.class")}</dt>
                <dd>{characteristic.classLabel}</dd>
              </div>
              <div>
                <dt>{t("common.symbol")}</dt>
                <dd>
                  {characteristic.customerSymbolCode
                    ? `${characteristic.customerSymbolCode} · ${characteristic.customerSymbolLabel ?? ""}`
                    : t("common.notSet")}
                </dd>
              </div>
              <div>
                <dt>{t("common.unit")}</dt>
                <dd>{characteristic.unit ?? t("common.notSet")}</dd>
              </div>
              <div>
                <dt>{t("reference.form.characteristic.nominal")}</dt>
                <dd>
                  {numberOrDash(locale, characteristic.nominalValue)}
                  {characteristic.nominalValue !== null ? unitSuffix : ""}
                </dd>
              </div>
              <div>
                <dt>{t("reference.characteristics.limits")}</dt>
                <dd>
                  {numberOrDash(locale, characteristic.lowerLimit)} …{" "}
                  {numberOrDash(locale, characteristic.upperLimit)}
                  {characteristic.lowerLimit !== null || characteristic.upperLimit !== null
                    ? unitSuffix
                    : ""}
                </dd>
              </div>
              <div>
                <dt>{t("common.createdAt")}</dt>
                <dd>{formatDate(locale, characteristic.createdAt)}</dd>
              </div>
            </dl>
          </Card>

          <Card
            title={t("reference.characteristics.linkedSteps")}
            actions={
              <Badge tone={characteristic.links.length > 0 ? "tone-green" : "tone-slate"}>
                {t("reference.characteristics.links", { count: characteristic.links.length })}
              </Badge>
            }
          >
            {characteristic.links.length === 0 ? (
              <EmptyState title={t("reference.characteristics.noLinkedSteps")} />
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>{t("common.process")}</th>
                      <th>{t("common.sequence")}</th>
                      <th>{t("common.step")}</th>
                      <th>{t("reference.processes.element")}</th>
                      {canWrite ? <th>{t("common.actions")}</th> : null}
                    </tr>
                  </thead>
                  <tbody>
                    {characteristic.links.map((link) => (
                      <tr key={link.id}>
                        <td>
                          <div className="entity-cell">
                            <strong>{link.processCode}</strong>
                            <span className="muted">{link.processName}</span>
                          </div>
                        </td>
                        <td>{link.sequence}</td>
                        <td>
                          <div className="entity-cell">
                            <span className="code-pill">{link.stepCode}</span>
                            <span>{link.stepName}</span>
                          </div>
                        </td>
                        <td>
                          <Badge tone="tone-slate">{link.elementCount}</Badge>
                        </td>
                        {canWrite ? (
                          <td>
                            <form action={unlinkCharacteristicFormAction}>
                              <input
                                type="hidden"
                                name="characteristicId"
                                value={characteristic.id}
                              />
                              <input
                                type="hidden"
                                name="processStepId"
                                value={link.processStepId}
                              />
                              <input type="hidden" name="returnTo" value={returnTo} />
                              <SubmitButton
                                label={t("reference.characteristics.unlink")}
                                pendingLabel={t("common.loading")}
                                className="btn btn-ghost btn-sm"
                              />
                            </form>
                          </td>
                        ) : null}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>

        <aside className="stack">
          <Card title={t("reference.characteristics.stableId")}>
            <code className="inline-code stable-id">{characteristic.id}</code>
            <p className="prose">{t("reference.characteristics.stableHelp")}</p>
          </Card>

          <Card
            title={t("reference.characteristics.consumers")}
            description={t("reference.characteristics.consumersBody")}
          >
            <div className="consumer-list">
              {CONSUMER_MODULES.map((moduleKey) => (
                <span className="consumer-chip" key={moduleKey}>
                  {t(moduleKey)}
                  <Badge tone="tone-slate">{t("reference.characteristics.consumersPending")}</Badge>
                </span>
              ))}
            </div>
          </Card>

          {canWrite ? (
            <Card
              title={t("reference.characteristics.linkTitle")}
              description={t("reference.characteristics.linkHelp")}
            >
              {linkableSteps.length === 0 ? (
                <p className="muted">{t("reference.characteristics.noLinkable")}</p>
              ) : (
                <form action={linkCharacteristicFormAction} className="form">
                  <input type="hidden" name="characteristicId" value={characteristic.id} />
                  <input type="hidden" name="returnTo" value={returnTo} />
                  <label className="field">
                    <span>{t("common.step")}</span>
                    <select name="processStepId" required defaultValue="">
                      <option value="" disabled>
                        {t("common.none")}
                      </option>
                      {linkableSteps.map((step) => (
                        <option key={step.id} value={step.id}>
                          {step.processCode} · {step.sequence} {step.code} — {step.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <SubmitButton
                    label={t("reference.characteristics.link")}
                    pendingLabel={t("common.loading")}
                  />
                </form>
              )}
            </Card>
          ) : null}
        </aside>
      </div>
    </>
  );
}
