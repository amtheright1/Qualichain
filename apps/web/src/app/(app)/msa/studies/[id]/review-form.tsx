"use client";

import { useActionState } from "react";
import { reviewMsaStudyAction } from "@/actions/msa-study-review";

export function MsaReviewForm({
  id,
  locale,
  eligible,
}: {
  id: string;
  locale: "fr" | "en";
  eligible: boolean;
}) {
  const fr = locale === "fr";
  const [state, action, pending] = useActionState(reviewMsaStudyAction, {});
  return (
    <form action={action} className="form">
      <input type="hidden" name="id" value={id} />
      <label className="field">
        <span>{fr ? "Décision" : "Decision"}</span>
        <select name="decision" required defaultValue="">
          <option value="" disabled>
            {fr ? "Choisir" : "Select"}
          </option>
          {eligible && <option value="approved">{fr ? "Approuver" : "Approve"}</option>}
          <option value="rejected">{fr ? "Rejeter" : "Reject"}</option>
        </select>
      </label>
      <label className="field">
        <span>{fr ? "Motif" : "Reason"}</span>
        <textarea name="comment" required maxLength={2000} />
      </label>
      <label>
        <input type="checkbox" name="confirmed" required />{" "}
        {fr ? "Je confirme ma décision de revue." : "I confirm my review decision."}
      </label>
      {state.error && (
        <p role="alert" className="alert alert-error">
          {state.error === "msa_review_recorded"
            ? fr
              ? "Une décision a déjà été enregistrée."
              : "A decision has already been recorded."
            : fr
              ? "Décision refusée. Vérifiez les droits et les résultats de l’étude."
              : "Decision rejected. Check access and study results."}
        </p>
      )}
      <button type="submit" className="btn btn-primary" disabled={pending}>
        {fr ? "Enregistrer la décision" : "Save decision"}
      </button>
    </form>
  );
}
