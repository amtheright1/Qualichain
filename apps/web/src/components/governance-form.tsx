"use client";

import Link from "next/link";
import { type ReactNode, useActionState, useEffect } from "react";
import { SubmitButton } from "@/components/submit-button";
import { EMPTY_FORM_STATE, type FormState } from "@/lib/form-state";
import { type Locale, translateDynamic } from "@/lib/i18n/dictionaries";

const messages: Record<string, [string, string]> = {
  saved: ["Modifications enregistrées.", "Changes saved."],
  verify_local: [
    "Si la demande est valide, le lien est disponible dans la boîte locale de test.",
    "If the request is valid, the link is available in the local test mailbox.",
  ],
  verify_requested: [
    "Si la demande est valide, vous recevrez un lien de vérification.",
    "If the request is valid, you will receive a verification link.",
  ],
  verified: [
    "Adresse vérifiée. Votre espace attend la validation de QualiChain.",
    "Email verified. Your workspace is awaiting QualiChain approval.",
  ],
  request_saved: ["La demande a été enregistrée.", "The request was saved."],
  reset_local: [
    "Si le compte est éligible, un lien sera disponible dans la boîte locale de test.",
    "If the account is eligible, a link will be available in the local test mailbox.",
  ],
  reset_requested: [
    "Si le compte est éligible, un lien de réinitialisation vous sera adressé.",
    "If the account is eligible, you will receive a reset link.",
  ],
  reset_done: ["Mot de passe mis à jour. Reconnectez-vous.", "Password updated. Sign in again."],
  invitation_accepted: [
    "Accès activé. Connectez-vous avec le compte invité.",
    "Access activated. Sign in with the invited account.",
  ],
  invitation_existing: [
    "Accès activé. Votre organisation est disponible dans votre espace.",
    "Access activated. Your organization is available in your workspace.",
  ],
  email_changed: [
    "Adresse mise à jour. Reconnectez-vous avec la nouvelle adresse.",
    "Email updated. Sign in with your new address.",
  ],
  email_sent: [
    "Le lien de confirmation a été transmis au service de messagerie.",
    "The confirmation link was submitted to the mail provider.",
  ],
  invite_local: [
    "L’invitation est disponible dans la boîte locale de test.",
    "The invitation is available in the local test mailbox.",
  ],
  invite_sent: [
    "L’invitation a été transmise au service de messagerie.",
    "The invitation was submitted to the mail provider.",
  ],
  mail_failed: [
    "Le message n’a pas pu être transmis. Réessayez ou contactez l’administrateur.",
    "The message could not be submitted to the mail provider. Try again or contact your administrator.",
  ],
};

export function FormFeedback({ locale, state }: { locale: Locale; state: FormState }) {
  const index = locale === "fr" ? 0 : 1;
  return (
    <>
      {state.error ? (
        <div className="alert alert-error" role="alert">
          {messages[state.error]?.[index] ?? translateDynamic(locale, `errors.${state.error}`)}
        </div>
      ) : null}
      {state.success ? (
        <div className="alert alert-success" role="status">
          {messages[state.success]?.[index] ?? messages.saved?.[index]}
        </div>
      ) : null}
      {state.warning ? (
        <div className="alert alert-info" role="status">
          {messages[state.warning]?.[index]}
        </div>
      ) : null}
    </>
  );
}

export function GovernanceForm({
  locale,
  action,
  label,
  children,
  finishHref,
  onSuccess,
  confirm,
  className = "form",
}: {
  locale: Locale;
  action: (state: FormState, form: FormData) => Promise<FormState>;
  label: string;
  children: ReactNode;
  finishHref?: string;
  onSuccess?: () => void;
  confirm?: string;
  className?: string;
}) {
  const [state, dispatch] = useActionState(action, EMPTY_FORM_STATE);
  useEffect(() => {
    if (state.success) onSuccess?.();
  }, [state, onSuccess]);
  if (state.success && finishHref)
    return (
      <div className="form">
        <FormFeedback locale={locale} state={state} />
        <Link className="btn btn-primary" href={finishHref}>
          {locale === "fr" ? "Continuer" : "Continue"}
        </Link>
      </div>
    );
  return (
    <form
      action={dispatch}
      className={className}
      onSubmit={
        confirm
          ? (event) => {
              if (!window.confirm(confirm)) event.preventDefault();
            }
          : undefined
      }
    >
      {children}
      <FormFeedback locale={locale} state={state} />
      <SubmitButton label={label} pendingLabel={locale === "fr" ? "En cours…" : "Working…"} />
    </form>
  );
}
