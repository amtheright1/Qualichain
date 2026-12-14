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
  assignApqpProjectMemberAction,
  createApqpProjectAction,
  initializeApqpProjectAction,
  projectDeliverableDependencyAction,
  recordProjectGateReviewAction,
  setProjectPhaseStatusAction,
  updateProjectDeliverableAction,
  updateProjectPhaseScheduleAction,
} from "@/actions/apqp";
import { SubmitButton } from "@/components/submit-button";
import { Alert } from "@/components/ui";
import { EMPTY_FORM_STATE, type FormState } from "@/lib/form-state";
import { type Locale, translate, translateDynamic } from "@/lib/i18n/dictionaries";

type Option = { id: string; label: string };

export function ProjectDependencyForm({
  locale,
  projectId,
  deliverables,
  link,
}: {
  locale: Locale;
  projectId: string;
  deliverables: Option[];
  link?: { predecessorId: string; successorId: string };
}) {
  const [state, submit] = useActionState(projectDeliverableDependencyAction, EMPTY_FORM_STATE);
  return (
    <form action={submit} className={link ? "industrial-toolbar" : "form"}>
      <input type="hidden" name="projectId" value={projectId} />
      <input type="hidden" name="operation" value={link ? "remove" : "add"} />
      {link ? (
        <>
          <input type="hidden" name="predecessorId" value={link.predecessorId} />
          <input type="hidden" name="successorId" value={link.successorId} />
        </>
      ) : (
        <div className="form-grid">
          {(["predecessor", "successor"] as const).map((role) => (
            <Field key={role} label={translate(locale, `apqp.dependency.${role}`)}>
              <select name={`${role}Id`} required defaultValue="">
                <option value="">{translate(locale, "common.none")}</option>
                {deliverables.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.label}
                  </option>
                ))}
              </select>
            </Field>
          ))}
        </div>
      )}
      <ActionMessages state={state} locale={locale} />
      <SubmitButton
        label={translate(locale, link ? "apqp.dependency.remove" : "apqp.dependency.add")}
        className={link ? "btn btn-secondary btn-sm" : "btn btn-primary"}
      />
    </form>
  );
}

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

export function CreateApqpProjectForm({
  locale,
  sites,
  templates,
}: {
  locale: Locale;
  sites: Option[];
  templates: Option[];
}) {
  const [state, formAction] = useActionState(createApqpProjectAction, EMPTY_FORM_STATE);
  return (
    <form action={formAction} className="form">
      <div className="form-grid">
        <Field label={translate(locale, "apqp.project.code")}>
          <input name="code" required maxLength={32} autoComplete="off" />
        </Field>
        <Field label={translate(locale, "apqp.project.name")}>
          <input name="name" required maxLength={160} />
        </Field>
      </div>
      <Field label={translate(locale, "apqp.project.site")}>
        <select name="siteId" required defaultValue="">
          <option value="" disabled>
            {translate(locale, "common.none")}
          </option>
          {sites.map((site) => (
            <option key={site.id} value={site.id}>
              {site.label}
            </option>
          ))}
        </select>
      </Field>
      <Field label={translate(locale, "apqp.project.template")}>
        <select name="templateId" required defaultValue="">
          <option value="" disabled>
            {translate(locale, "common.none")}
          </option>
          {templates.map((template) => (
            <option key={template.id} value={template.id}>
              {template.label}
            </option>
          ))}
        </select>
      </Field>
      <p className="muted">{translate(locale, "apqp.template.demoNote")}</p>
      <ActionMessages state={state} locale={locale} />
      <SubmitButton
        label={translate(locale, "apqp.project.create")}
        pendingLabel={translate(locale, "common.loading")}
      />
    </form>
  );
}

export function InitializeApqpProjectForm({
  projectId,
  templates,
  locale,
}: {
  projectId: string;
  templates: Option[];
  locale: Locale;
}) {
  const [state, formAction] = useActionState(initializeApqpProjectAction, EMPTY_FORM_STATE);
  return (
    <form action={formAction} className="form">
      <input type="hidden" name="projectId" value={projectId} />
      <Field label={translate(locale, "apqp.project.template")}>
        <select name="templateId" required defaultValue="">
          <option value="" disabled>
            {translate(locale, "common.none")}
          </option>
          {templates.map((template) => (
            <option key={template.id} value={template.id}>
              {template.label}
            </option>
          ))}
        </select>
      </Field>
      <p className="muted">{translate(locale, "apqp.template.demoNote")}</p>
      <ActionMessages state={state} locale={locale} />
      <SubmitButton
        label={translate(locale, "apqp.project.initialize")}
        pendingLabel={translate(locale, "common.loading")}
      />
    </form>
  );
}

export function AssignProjectMemberForm({
  projectId,
  memberships: options,
  locale,
}: {
  projectId: string;
  memberships: Option[];
  locale: Locale;
}) {
  const [state, formAction] = useActionState(assignApqpProjectMemberAction, EMPTY_FORM_STATE);
  return (
    <form action={formAction} className="form">
      <input type="hidden" name="projectId" value={projectId} />
      <Field label={translate(locale, "apqp.team.member")}>
        <select name="membershipId" required defaultValue="">
          <option value="" disabled>
            {translate(locale, "common.none")}
          </option>
          {options.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
      </Field>
      <ActionMessages state={state} locale={locale} />
      <SubmitButton
        label={translate(locale, "apqp.team.assign")}
        pendingLabel={translate(locale, "common.loading")}
      />
    </form>
  );
}

export function ProjectPhaseScheduleForm({
  projectId,
  phaseId,
  plannedStartDate,
  dueDate,
  locale,
}: {
  projectId: string;
  phaseId: string;
  plannedStartDate: string | null;
  dueDate: string | null;
  locale: Locale;
}) {
  const [state, formAction] = useActionState(updateProjectPhaseScheduleAction, EMPTY_FORM_STATE);
  return (
    <form action={formAction} className="form compact-form">
      <input type="hidden" name="projectId" value={projectId} />
      <input type="hidden" name="phaseId" value={phaseId} />
      <div className="form-grid">
        <Field label={translate(locale, "apqp.phase.start")}>
          <input type="date" name="plannedStartDate" defaultValue={plannedStartDate ?? ""} />
        </Field>
        <Field label={translate(locale, "apqp.phase.dueDate")}>
          <input type="date" name="dueDate" defaultValue={dueDate ?? ""} />
        </Field>
      </div>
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
  );
}

export function ProjectPhaseStatusForm({
  projectId,
  phaseId,
  nextStatus,
  locale,
}: {
  projectId: string;
  phaseId: string;
  nextStatus: "in_progress" | "complete";
  locale: Locale;
}) {
  const [state, formAction] = useActionState(setProjectPhaseStatusAction, EMPTY_FORM_STATE);
  return (
    <form action={formAction} className="form compact-form">
      <input type="hidden" name="projectId" value={projectId} />
      <input type="hidden" name="phaseId" value={phaseId} />
      <input type="hidden" name="status" value={nextStatus} />
      <Field label={translate(locale, "apqp.changeReason")}>
        <input name="comment" required maxLength={2000} />
      </Field>
      <ActionMessages state={state} locale={locale} />
      <SubmitButton
        label={translate(
          locale,
          nextStatus === "complete" ? "apqp.phase.complete" : "apqp.phase.startAction",
        )}
        pendingLabel={translate(locale, "common.loading")}
      />
    </form>
  );
}

export function ProjectDeliverableForm({
  projectId,
  phaseId,
  deliverable,
  members,
  locale,
}: {
  projectId: string;
  phaseId: string;
  deliverable: {
    id: string;
    status: string;
    ownerUserId: string | null;
    dueDate: string | null;
  };
  members: Array<{ id: string; userId: string; label: string }>;
  locale: Locale;
}) {
  const [state, formAction] = useActionState(updateProjectDeliverableAction, EMPTY_FORM_STATE);
  const currentMembership =
    members.find((item) => item.userId === deliverable.ownerUserId)?.id ?? "";
  return (
    <form action={formAction} className="form compact-form deliverable-edit-form">
      <input type="hidden" name="projectId" value={projectId} />
      <input type="hidden" name="phaseId" value={phaseId} />
      <input type="hidden" name="deliverableId" value={deliverable.id} />
      <Field label={translate(locale, "apqp.deliverable.status")}>
        <select name="status" defaultValue={deliverable.status}>
          <option value="pending">{translate(locale, "apqp.deliverable.pending")}</option>
          <option value="in_progress">{translate(locale, "apqp.deliverable.inProgress")}</option>
          <option value="complete">{translate(locale, "apqp.deliverable.complete")}</option>
          <option value="blocked">{translate(locale, "apqp.deliverable.blocked")}</option>
        </select>
      </Field>
      <Field label={translate(locale, "apqp.deliverable.owner")}>
        <select name="assigneeMembershipId" defaultValue={currentMembership}>
          <option value="">{translate(locale, "common.none")}</option>
          {members.map((member) => (
            <option key={member.id} value={member.id}>
              {member.label}
            </option>
          ))}
        </select>
      </Field>
      <Field label={translate(locale, "apqp.deliverable.dueDate")}>
        <input type="date" name="dueDate" defaultValue={deliverable.dueDate ?? ""} />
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
  );
}

export function ProjectGateReviewForm({
  projectId,
  phaseId,
  locale,
}: {
  projectId: string;
  phaseId: string;
  locale: Locale;
}) {
  const [state, formAction] = useActionState(recordProjectGateReviewAction, EMPTY_FORM_STATE);
  return (
    <form action={formAction} className="form">
      <input type="hidden" name="projectId" value={projectId} />
      <input type="hidden" name="phaseId" value={phaseId} />
      <Field label={translate(locale, "apqp.gate.decision")}>
        <select name="decision" required defaultValue="">
          <option value="" disabled>
            {translate(locale, "common.none")}
          </option>
          <option value="go">{translate(locale, "apqp.gate.go")}</option>
          <option value="go_with_conditions">{translate(locale, "apqp.gate.conditional")}</option>
          <option value="stop">{translate(locale, "apqp.gate.stop")}</option>
        </select>
      </Field>
      <Field label={translate(locale, "apqp.gate.comment")}>
        <textarea name="comment" rows={3} required maxLength={2000} />
      </Field>
      <label className="checkbox-field">
        <input type="checkbox" name="confirmed" required />
        <span>{translate(locale, "apqp.gate.confirmation")}</span>
      </label>
      <p className="muted">{translate(locale, "apqp.gate.signatureNote")}</p>
      <ActionMessages state={state} locale={locale} />
      <SubmitButton
        label={translate(locale, "apqp.gate.record")}
        pendingLabel={translate(locale, "common.loading")}
      />
    </form>
  );
}
