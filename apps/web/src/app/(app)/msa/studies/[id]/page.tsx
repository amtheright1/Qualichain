import Link from "next/link";
import { notFound } from "next/navigation";
import { ToolReferences } from "@/components/tool-references";
import { Alert, Card, PageHeader } from "@/components/ui";
import { getLocale } from "@/lib/i18n";
import { translateDynamic } from "@/lib/i18n/dictionaries";
import { UUID_PATTERN } from "@/lib/reference-workspace";
import { msaStudyResults } from "@/server/msa-study-report";
import { canReviewMsaStudy, getMsaStudy } from "@/server/msa-study-services";
import { ServiceError } from "@/server/services";
import { requireRequestContext } from "@/server/session";
import { MsaReviewForm } from "./review-form";

export default async function MsaStudyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID_PATTERN.test(id)) notFound();
  const { db, actor } = await requireRequestContext();
  const locale = await getLocale();
  const fr = locale === "fr";
  const { study, instrument, review, rules } = await getMsaStudy(db, actor, id).catch(
    (error: unknown) => {
      if (error instanceof ServiceError && (error.status === 403 || error.status === 404))
        notFound();
      throw error;
    },
  );
  const { rows, trace, matrix } = msaStudyResults(study.result, locale, study.inputs);
  const graph = [...trace, ...matrix];
  const lower = Math.min(0, ...graph.map(({ value }) => value));
  const upper = Math.max(1, ...graph.map(({ value }) => value));
  const number = new Intl.NumberFormat(locale, { maximumSignificantDigits: 7 });
  const info =
    review?.decision === "approved"
      ? fr
        ? "Revue approuvée"
        : "Review approved"
      : review?.decision === "rejected"
        ? fr
          ? "Étude rejetée"
          : "Study rejected"
        : fr
          ? "Étude sans décision de revue"
          : "Study without a review decision";
  return (
    <>
      <PageHeader
        title={translateDynamic(locale, `msa.kind.${study.kind}`)}
        subtitle={`${instrument.code} · ${rules.code} v${rules.version}`}
        actions={
          <div className="inline-actions">
            <Link href={`/msa/instruments/${instrument.id}`} className="btn btn-secondary">
              {fr ? "Retour à l’instrument" : "Back to instrument"}
            </Link>
            <a href={`/api/msa/studies/${id}?format=pdf`} className="btn btn-secondary">
              PDF
            </a>
            <a href={`/api/msa/studies/${id}?format=xlsx`} className="btn btn-secondary">
              Excel
            </a>
          </div>
        }
      />
      <ToolReferences
        module="msa"
        projectId={study.projectId}
        characteristicId={study.characteristicId}
      />
      <Alert tone={review?.decision === "approved" ? "success" : "warning"} title={info}>
        {review
          ? `${review.decidedAt.toISOString()} · ${review.reviewerId} · ${review.comment}`
          : study.acceptable === true
            ? fr
              ? "Les seuils versionnés sont satisfaits."
              : "The versioned thresholds are met."
            : study.acceptable === false
              ? fr
                ? "Les seuils versionnés ne sont pas satisfaits."
                : "The versioned thresholds are unmet."
              : fr
                ? "Résultat exploratoire sans conclusion selon une règle validée."
                : "Exploratory result without a conclusion under a validated rule."}
      </Alert>
      <Card title={fr ? "Résultats figés" : "Frozen results"}>
        <dl>
          {rows.map((row) => (
            <div key={row.name}>
              <dt>{row.name}</dt>
              <dd>
                {row.value === null
                  ? fr
                    ? "Indéterminé"
                    : "Indeterminate"
                  : number.format(row.value)}
              </dd>
            </div>
          ))}
        </dl>
      </Card>
      {graph.length > 0 && (
        <Card title={fr ? "Distribution et accords" : "Distribution and agreement"}>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>{fr ? "Référence ou date" : "Reference or date"}</th>
                  <th>{fr ? "Valeur" : "Value"}</th>
                </tr>
              </thead>
              <tbody>
                {graph.map((point) => (
                  <tr key={point.name}>
                    <td>{point.name}</td>
                    <td>
                      <meter aria-label={point.name} min={lower} max={upper} value={point.value} />{" "}
                      {number.format(point.value)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
      {!review && canReviewMsaStudy(actor, study) && (
        <Card title={fr ? "Revue qualité" : "Quality review"}>
          <MsaReviewForm
            id={id}
            locale={locale}
            eligible={study.acceptable === true && rules.validated}
          />
        </Card>
      )}
    </>
  );
}
