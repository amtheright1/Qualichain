"use client";

import { useActionState } from "react";
import {
  approveProductRevisionAction,
  requestProductRevisionChangesAction,
  submitProductRevisionAction,
  updateProductRevisionDraftAction,
  withdrawProductRevisionAction,
} from "@/actions/workflow";
import { SubmitButton } from "@/components/submit-button";
import { Alert } from "@/components/ui";
import type { FormState } from "@/lib/form-state";
import { EMPTY_FORM_STATE } from "@/lib/form-state";
import { type Locale, translate, translateDynamic } from "@/lib/i18n/dictionaries";

type WorkflowAction = (previous: FormState, formData: FormData) => Promise<FormState>;

function WorkflowActionForm({
  action,
  productRevisionId,
  locale,
  commentLabel,
  submitLabel,
  pendingLabel,
  confirmationLabel,
  tone = "primary",
}: {
  action: WorkflowAction;
  productRevisionId: string;
  locale: Locale;
  commentLabel: string;
  submitLabel: string;
  pendingLabel: string;
  confirmationLabel?: string;
  tone?: "primary" | "secondary";
}) {
  const [state, formAction] = useActionState(action, EMPTY_FORM_STATE);
  return (
    <form action={formAction} className="form workflow-action-form">
      <input type="hidden" name="productRevisionId" value={productRevisionId} />
      <label className="field">
        <span>{commentLabel}</span>
        <textarea name="comment" required maxLength={2000} rows={3} />
      </label>
      {confirmationLabel ? (
        <label className="checkbox-field">
          <input type="checkbox" name="confirmed" required />
          <span>{confirmationLabel}</span>
        </label>
      ) : null}
      {state.error ? (
        <Alert tone="error">{translateDynamic(locale, `errors.${state.error}`)}</Alert>
      ) : null}
      {state.success ? (
        <Alert tone="success">
          {translateDynamic(
            locale,
            state.success.startsWith("workflow.") ? state.success : `workflow.${state.success}`,
          )}
        </Alert>
      ) : null}
      <SubmitButton
        label={submitLabel}
        pendingLabel={pendingLabel}
        className={`btn ${tone === "primary" ? "btn-primary" : "btn-secondary"}`}
      />
    </form>
  );
}

export function UpdateRevisionDraftForm({
  productRevisionId,
  currentLabel,
  locale,
}: {
  productRevisionId: string;
  currentLabel: string | null;
  locale: Locale;
}) {
  const [state, formAction] = useActionState(updateProductRevisionDraftAction, EMPTY_FORM_STATE);
  return (
    <form action={formAction} className="form workflow-action-form">
      <input type="hidden" name="productRevisionId" value={productRevisionId} />
      <label className="field">
        <span>{translate(locale, "workflow.draftLabel")}</span>
        <input type="text" name="label" maxLength={160} defaultValue={currentLabel ?? ""} />
      </label>
      <label className="field">
        <span>{translate(locale, "workflow.editComment")}</span>
        <textarea name="comment" required maxLength={2000} rows={3} />
      </label>
      {state.error ? (
        <Alert tone="error">{translateDynamic(locale, `errors.${state.error}`)}</Alert>
      ) : null}
      {state.success ? (
        <Alert tone="success">{translateDynamic(locale, state.success)}</Alert>
      ) : null}
      <SubmitButton
        label={translate(locale, "workflow.saveDraft")}
        pendingLabel={translate(locale, "common.loading")}
      />
    </form>
  );
}

export function SubmitRevisionForm({
  productRevisionId,
  locale,
}: {
  productRevisionId: string;
  locale: Locale;
}) {
  return (
    <WorkflowActionForm
      action={submitProductRevisionAction}
      productRevisionId={productRevisionId}
      locale={locale}
      commentLabel={translate(locale, "workflow.comment")}
      submitLabel={translate(locale, "workflow.submit")}
      pendingLabel={translate(locale, "common.loading")}
    />
  );
}

export function ReviewRevisionForms({
  productRevisionId,
  locale,
}: {
  productRevisionId: string;
  locale: Locale;
}) {
  return (
    <div className="workflow-review-actions">
      <WorkflowActionForm
        action={requestProductRevisionChangesAction}
        productRevisionId={productRevisionId}
        locale={locale}
        commentLabel={translate(locale, "workflow.changesComment")}
        submitLabel={translate(locale, "workflow.requestChanges")}
        pendingLabel={translate(locale, "common.loading")}
        tone="secondary"
      />
      <WorkflowActionForm
        action={approveProductRevisionAction}
        productRevisionId={productRevisionId}
        locale={locale}
        commentLabel={translate(locale, "workflow.approvalComment")}
        submitLabel={translate(locale, "workflow.approve")}
        pendingLabel={translate(locale, "common.loading")}
        confirmationLabel={translate(locale, "workflow.approvalConfirmation")}
      />
      <Alert tone="info">{translate(locale, "workflow.signatureNote")}</Alert>
    </div>
  );
}

export function WithdrawRevisionForm({
  productRevisionId,
  locale,
}: {
  productRevisionId: string;
  locale: Locale;
}) {
  return (
    <WorkflowActionForm
      action={withdrawProductRevisionAction}
      productRevisionId={productRevisionId}
      locale={locale}
      commentLabel={translate(locale, "workflow.withdrawComment")}
      submitLabel={translate(locale, "workflow.withdraw")}
      pendingLabel={translate(locale, "common.loading")}
      tone="secondary"
    />
  );
}
