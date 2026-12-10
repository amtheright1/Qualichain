"use client";

import {
  cloneElement,
  isValidElement,
  type ReactElement,
  type ReactNode,
  useActionState,
  useId,
} from "react";
import {
  createProjectRiskAction,
  createRiskRatingProfileAction,
  updateProjectRiskAction,
} from "@/actions/apqp-risks";
import { importBomAction, uploadProjectAttachmentAction } from "@/actions/attachments";
import { SubmitButton } from "@/components/submit-button";
import { Alert } from "@/components/ui";
import { EMPTY_FORM_STATE, type FormState } from "@/lib/form-state";
import { type Locale, type MessageKey, translate, translateDynamic } from "@/lib/i18n/dictionaries";

type Option = { id: string; label: string };

function ActionMessages({ state, locale }: { state: FormState; locale: Locale }) {
  return (
    <>
      {state.error ? (
        <Alert tone="error">{translateDynamic(locale, `errors.${state.error}`)}</Alert>
      ) : null}
      {state.success ? (
        <Alert tone="success">{translateDynamic(locale, state.success)}</Alert>
      ) : null}
    </>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  const id = useId();
  const control = isValidElement(children)
    ? cloneElement(children as ReactElement<{ id?: string }>, { id })
    : children;
  return (
    <label className="field" htmlFor={id}>
      <span>{label}</span>
      {control}
    </label>
  );
}

function StatusOptions({ locale }: { locale: Locale }) {
  return (
    <>
      {(["open", "mitigating", "accepted", "closed"] as const).map((status) => (
        <option key={status} value={status}>
          {translate(locale, `apqp.risks.status.${status}` as MessageKey)}
        </option>
      ))}
    </>
  );
}

export function CreateProjectRiskForm({
  projectId,
  profiles,
  members,
  locale,
}: {
  projectId: string;
  profiles: Option[];
  members: Option[];
  locale: Locale;
}) {
  const [state, formAction] = useActionState(createProjectRiskAction, EMPTY_FORM_STATE);
  return (
    <form action={formAction} className="form">
      <input type="hidden" name="projectId" value={projectId} />
      <div className="form-grid">
        <Field label={translate(locale, "apqp.risks.code")}>
          <input name="code" required maxLength={32} autoComplete="off" />
        </Field>
        <Field label={translate(locale, "apqp.risks.name")}>
          <input name="title" required maxLength={200} />
        </Field>
        <Field label={translate(locale, "apqp.risks.probability")}>
          <input name="probability" type="number" min={1} max={10} required defaultValue={1} />
        </Field>
        <Field label={translate(locale, "apqp.risks.severity")}>
          <input name="severity" type="number" min={1} max={10} required defaultValue={1} />
        </Field>
        <Field label={translate(locale, "apqp.risks.owner")}>
          <select name="ownerUserId" required defaultValue="">
            <option value="" disabled>
              {translate(locale, "common.none")}
            </option>
            {members.map((member) => (
              <option key={member.id} value={member.id}>
                {member.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label={translate(locale, "apqp.risks.dueDate")}>
          <input name="dueDate" type="date" required />
        </Field>
        <Field label={translate(locale, "apqp.risks.profile")}>
          <select name="profileId" required defaultValue={profiles[0]?.id ?? ""}>
            {profiles.map((profile) => (
              <option key={profile.id} value={profile.id}>
                {profile.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label={translate(locale, "apqp.risks.category")}>
          <input name="category" maxLength={2000} />
        </Field>
      </div>
      <Field label={translate(locale, "apqp.risks.description")}>
        <textarea name="description" rows={2} maxLength={2000} />
      </Field>
      <Field label={translate(locale, "apqp.risks.mitigation")}>
        <textarea name="mitigationPlan" rows={2} maxLength={2000} />
      </Field>
      <ActionMessages state={state} locale={locale} />
      <SubmitButton
        label={translate(locale, "apqp.risks.create")}
        pendingLabel={translate(locale, "common.loading")}
      />
    </form>
  );
}

export function CreateRiskRatingProfileForm({
  projectId,
  locale,
}: {
  projectId: string;
  locale: Locale;
}) {
  const [state, formAction] = useActionState(createRiskRatingProfileAction, EMPTY_FORM_STATE);
  return (
    <form action={formAction} className="form">
      <input type="hidden" name="projectId" value={projectId} />
      <div className="form-grid">
        <Field label={translate(locale, "apqp.risks.profile.code")}>
          <input name="code" required maxLength={32} autoComplete="off" />
        </Field>
        <Field label={translate(locale, "apqp.risks.profile.name")}>
          <input name="name" required maxLength={160} />
        </Field>
        <Field label={translate(locale, "apqp.risks.profile.version")}>
          <input name="version" type="number" min={1} max={99} required defaultValue={1} />
        </Field>
        <Field label={translate(locale, "apqp.risks.profile.scaleMin")}>
          <input name="scaleMin" type="number" min={1} max={10} required defaultValue={1} />
        </Field>
        <Field label={translate(locale, "apqp.risks.profile.scaleMax")}>
          <input name="scaleMax" type="number" min={1} max={10} required defaultValue={5} />
        </Field>
      </div>
      <Field label={translate(locale, "apqp.risks.profile.bands")}>
        <textarea
          name="bands"
          rows={3}
          placeholder={translate(locale, "apqp.risks.profile.bandsPlaceholder")}
        />
      </Field>
      <p className="muted">{translate(locale, "apqp.risks.profile.bandsHint")}</p>
      <ActionMessages state={state} locale={locale} />
      <SubmitButton
        label={translate(locale, "apqp.risks.profile.create")}
        pendingLabel={translate(locale, "common.loading")}
      />
    </form>
  );
}

export function UpdateProjectRiskForm({
  projectId,
  risk,
  members,
  locale,
}: {
  projectId: string;
  risk: {
    id: string;
    title: string;
    description: string | null;
    category: string | null;
    probability: number;
    severity: number;
    status: string;
    ownerUserId: string | null;
    dueDate: string | null;
    mitigationPlan: string | null;
  };
  members: Option[];
  locale: Locale;
}) {
  const [state, formAction] = useActionState(updateProjectRiskAction, EMPTY_FORM_STATE);
  return (
    <details className="inline-details">
      <summary>{translate(locale, "apqp.risks.update")}</summary>
      <form action={formAction} className="form compact-form">
        <input type="hidden" name="projectId" value={projectId} />
        <input type="hidden" name="riskId" value={risk.id} />
        <Field label={translate(locale, "apqp.risks.name")}>
          <input name="title" required maxLength={200} defaultValue={risk.title} />
        </Field>
        <div className="form-grid">
          <Field label={translate(locale, "apqp.risks.probability")}>
            <input
              name="probability"
              type="number"
              min={1}
              max={10}
              required
              defaultValue={risk.probability}
            />
          </Field>
          <Field label={translate(locale, "apqp.risks.severity")}>
            <input
              name="severity"
              type="number"
              min={1}
              max={10}
              required
              defaultValue={risk.severity}
            />
          </Field>
          <Field label={translate(locale, "apqp.risks.status")}>
            <select name="status" defaultValue={risk.status}>
              <StatusOptions locale={locale} />
            </select>
          </Field>
          <Field label={translate(locale, "apqp.risks.owner")}>
            <select name="ownerUserId" required defaultValue={risk.ownerUserId ?? ""}>
              <option value="" disabled>
                {translate(locale, "common.none")}
              </option>
              {members.map((member) => (
                <option key={member.id} value={member.id}>
                  {member.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label={translate(locale, "apqp.risks.dueDate")}>
            <input name="dueDate" type="date" required defaultValue={risk.dueDate ?? ""} />
          </Field>
          <Field label={translate(locale, "apqp.risks.category")}>
            <input name="category" maxLength={2000} defaultValue={risk.category ?? ""} />
          </Field>
        </div>
        <Field label={translate(locale, "apqp.risks.description")}>
          <textarea
            name="description"
            rows={2}
            maxLength={2000}
            defaultValue={risk.description ?? ""}
          />
        </Field>
        <Field label={translate(locale, "apqp.risks.mitigation")}>
          <textarea
            name="mitigationPlan"
            rows={2}
            maxLength={2000}
            defaultValue={risk.mitigationPlan ?? ""}
          />
        </Field>
        <Field label={translate(locale, "apqp.changeReason")}>
          <input name="comment" required maxLength={2000} />
        </Field>
        <ActionMessages state={state} locale={locale} />
        <SubmitButton
          label={translate(locale, "common.save")}
          pendingLabel={translate(locale, "common.loading")}
          className="btn btn-secondary"
        />
      </form>
    </details>
  );
}

export function UploadAttachmentForm({
  projectId,
  revisions,
  locale,
}: {
  projectId: string;
  revisions: Option[];
  locale: Locale;
}) {
  const [state, formAction] = useActionState(uploadProjectAttachmentAction, EMPTY_FORM_STATE);
  if (revisions.length === 0) {
    return <p className="muted">{translate(locale, "apqp.files.noRevision")}</p>;
  }
  return (
    <form action={formAction} className="form">
      <input type="hidden" name="projectId" value={projectId} />
      <Field label={translate(locale, "apqp.files.revision")}>
        <select name="productRevisionId" required defaultValue={revisions[0]?.id ?? ""}>
          {revisions.map((revision) => (
            <option key={revision.id} value={revision.id}>
              {revision.label}
            </option>
          ))}
        </select>
      </Field>
      <Field label={translate(locale, "apqp.files.kind")}>
        <select name="kind" required defaultValue="drawing">
          <option value="drawing">{translate(locale, "apqp.files.kind.drawing")}</option>
          <option value="bom">{translate(locale, "apqp.files.kind.bom")}</option>
          <option value="other">{translate(locale, "apqp.files.kind.other")}</option>
        </select>
      </Field>
      <Field label={translate(locale, "apqp.files.choose")}>
        <input name="file" type="file" required accept=".pdf,.dxf,.csv,.txt,.png,.jpg,.jpeg" />
      </Field>
      <p className="muted">{translate(locale, "apqp.files.storageNote")}</p>
      <ActionMessages state={state} locale={locale} />
      <SubmitButton
        label={translate(locale, "apqp.files.upload")}
        pendingLabel={translate(locale, "common.loading")}
      />
    </form>
  );
}

export function BomImportForm({
  projectId,
  attachmentId,
  locale,
}: {
  projectId: string;
  attachmentId: string;
  locale: Locale;
}) {
  const [state, formAction] = useActionState(importBomAction, EMPTY_FORM_STATE);
  return (
    <form action={formAction} className="form compact-form">
      <input type="hidden" name="projectId" value={projectId} />
      <input type="hidden" name="attachmentId" value={attachmentId} />
      <ActionMessages state={state} locale={locale} />
      <SubmitButton
        label={translate(locale, "apqp.files.importBom")}
        pendingLabel={translate(locale, "common.loading")}
        className="btn btn-secondary"
      />
    </form>
  );
}
