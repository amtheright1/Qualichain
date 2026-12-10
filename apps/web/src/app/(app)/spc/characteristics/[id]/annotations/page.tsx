import { hasPermission } from "@qualichain/domain";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AccessDenied, Alert, Badge, Card, EmptyState, PageHeader } from "@/components/ui";
import { createTranslator, getLocale } from "@/lib/i18n";
import { translateDynamic } from "@/lib/i18n/dictionaries";
import { listInstruments } from "@/server/msa-services";
import { requireRequestContext } from "@/server/session";
import {
  ANNOTATION_KINDS,
  type AnnotationKind,
  listAnnotations,
} from "@/server/spc-annotation-services";
import { listMeasurements } from "@/server/spc-services";
import { getAccessibleCharacteristic } from "@/server/spc-ui";
import { SpcForm } from "../../../spc-form";

const dateTime = (date: Date) => date.toISOString().slice(0, 16).replace("T", " ");
const localInput = (date: Date) => date.toISOString().slice(0, 16);
const isKind = (value: string): value is AnnotationKind =>
  (ANNOTATION_KINDS as readonly string[]).includes(value);

export default async function SpcAnnotationsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ kind?: string; from?: string; to?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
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
  const characteristic = await getAccessibleCharacteristic(db, actor, id);
  if (!characteristic) notFound();
  const kind = query.kind && isKind(query.kind) ? query.kind : undefined;
  const from = query.from || undefined;
  const to = query.to || undefined;
  const now = new Date();
  const [annotations, measurements, instruments] = await Promise.all([
    listAnnotations(db, actor, { characteristicId: id, kind, from, to }),
    listMeasurements(db, actor, { characteristicId: id, limit: 200 }),
    listInstruments(db, actor, now),
  ]);
  const siteInstruments = instruments.filter(
    (instrument) => instrument.siteId === characteristic.siteId,
  );
  const instrumentLabel = (instrumentId: string | null) => {
    if (!instrumentId) return t("spc.none");
    const found = siteInstruments.find((instrument) => instrument.id === instrumentId);
    return found ? `${found.code} — ${found.name}` : instrumentId;
  };
  const canWrite = hasPermission(actor.role, "quality:write");
  return (
    <>
      <PageHeader
        eyebrow={t("spc.title")}
        title={t("spc.annotations")}
        subtitle={`${characteristic.code} — ${characteristic.name}`}
        actions={
          <Link href={`/spc/characteristics/${id}`} className="btn btn-secondary">
            {t("spc.backToCharacteristic")}
          </Link>
        }
      />
      <Alert tone="warning" title={t("spc.demoTitle")}>
        {t("spc.annotationDemoNotice")}
      </Alert>
      <Card title={t("spc.annotationFilters")} description={t("spc.annotationFiltersHelp")}>
        <form method="get" className="form">
          <div className="form-grid">
            <label className="field">
              <span>{t("spc.annotationKind")}</span>
              <select name="kind" defaultValue={kind ?? ""}>
                <option value="">{t("spc.allKinds")}</option>
                {ANNOTATION_KINDS.map((entry) => (
                  <option value={entry} key={entry}>
                    {translateDynamic(locale, `spc.annotation.${entry}`)}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>{t("spc.from")}</span>
              <input type="date" name="from" defaultValue={from ?? ""} />
            </label>
            <label className="field">
              <span>{t("spc.to")}</span>
              <input type="date" name="to" defaultValue={to ?? ""} />
            </label>
          </div>
          <div className="inline-actions">
            <button type="submit" className="btn btn-secondary">
              {t("spc.filter")}
            </button>
            <Link href={`/spc/characteristics/${id}/annotations`} className="btn btn-ghost">
              {t("spc.clearFilters")}
            </Link>
          </div>
        </form>
      </Card>
      <Card title={t("spc.annotations")} description={t("spc.annotationsHelp")}>
        {annotations.length ? (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>{t("spc.annotationAt")}</th>
                  <th>{t("spc.annotationKind")}</th>
                  <th>{t("spc.annotationLabel")}</th>
                  <th>{t("spc.marker")}</th>
                  <th>{t("spc.instrument")}</th>
                  <th>{t("spc.annotationNotes")}</th>
                  <th>{t("spc.recordedBy")}</th>
                  <th>{t("spc.recordedAt")}</th>
                </tr>
              </thead>
              <tbody>
                {annotations.map(
                  ({ annotation, actorName, measurementValue, measurementUnit, measurementAt }) => (
                    <tr key={annotation.id}>
                      <td>{dateTime(annotation.annotatedAt)}</td>
                      <td>
                        <Badge tone="tone-slate">
                          {translateDynamic(locale, `spc.annotation.${annotation.kind}`)}
                        </Badge>
                      </td>
                      <td>{annotation.label}</td>
                      <td>
                        {measurementValue !== null && measurementAt
                          ? `${measurementValue} ${measurementUnit ?? ""} · ${dateTime(measurementAt)}`
                          : t("spc.dateBased")}
                      </td>
                      <td>{instrumentLabel(annotation.instrumentId)}</td>
                      <td>{annotation.notes ?? t("spc.none")}</td>
                      <td>{actorName}</td>
                      <td>{dateTime(annotation.createdAt)}</td>
                    </tr>
                  ),
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title={t("spc.noAnnotations")} body={t("spc.noAnnotationsHelp")} />
        )}
        <p>{t("spc.annotationRawValue")}</p>
      </Card>
      {canWrite ? (
        <Card title={t("spc.recordAnnotation")} description={t("spc.recordAnnotationHelp")}>
          <SpcForm
            kind="annotation"
            locale={locale}
            label={t("spc.recordAnnotation")}
            hidden={{ characteristicId: id }}
            fields={[
              {
                name: "annotationKind",
                label: t("spc.annotationKind"),
                type: "select",
                required: true,
                options: ANNOTATION_KINDS.map((entry) => ({
                  id: entry,
                  label: translateDynamic(locale, `spc.annotation.${entry}`),
                })),
              },
              {
                name: "label",
                label: t("spc.annotationLabel"),
                required: true,
                help: t("spc.annotationLabelHelp"),
              },
              {
                name: "annotatedAt",
                label: t("spc.annotationAt"),
                type: "datetime-local",
                required: true,
                value: localInput(now),
              },
              {
                name: "measurementId",
                label: t("spc.annotationMeasurement"),
                type: "select",
                help: t("spc.annotationMeasurementHelp"),
                options: measurements.map((measurement) => ({
                  id: measurement.id,
                  label: `${dateTime(measurement.measuredAt)} · ${measurement.value} ${
                    measurement.unit
                  } · ${measurement.lot}`,
                })),
              },
              {
                name: "instrumentId",
                label: t("spc.annotationInstrument"),
                type: "select",
                help: t("spc.annotationInstrumentHelp"),
                options: siteInstruments.map((instrument) => ({
                  id: instrument.id,
                  label: `${instrument.code} — ${instrument.name}`,
                })),
              },
              {
                name: "notes",
                label: t("spc.annotationNotes"),
                type: "textarea",
                help: t("spc.annotationNotesHelp"),
              },
            ]}
          />
        </Card>
      ) : null}
    </>
  );
}
