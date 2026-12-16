"use client";

import Link from "next/link";
import { type FormEvent, startTransition, useActionState, useEffect, useState } from "react";
import { requestOrganizationAction } from "@/actions/account-governance";
import {
  Field,
  OrganizationFields,
  PasswordFields,
  PersonFields,
} from "@/components/governance-fields";
import { FormFeedback } from "@/components/governance-form";
import { EMPTY_FORM_STATE } from "@/lib/form-state";
import type { Locale } from "@/lib/i18n/dictionaries";
import {
  companyFields,
  registrationFieldMessage,
  validateRegistration,
} from "@/lib/registration-validation";

export function RegisterForm({ locale }: { locale: Locale }) {
  const fr = locale === "fr";
  const [state, action, pending] = useActionState(requestOrganizationAction, EMPTY_FORM_STATE);
  const [step, setStep] = useState(1);
  const [ready, setReady] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  useEffect(() => setReady(true), []);
  useEffect(() => {
    if (!state.fieldErrors) return;
    setFieldErrors(state.fieldErrors);
    setStep(companyFields.some((field) => state.fieldErrors?.[field]) ? 1 : 2);
  }, [state]);
  const messages = Object.fromEntries(
    Object.entries(fieldErrors).map(([field, code]) => [
      field,
      registrationFieldMessage(locale, code),
    ]),
  );

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready || pending) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const errors = validateRegistration(data, step === 1);
    setFieldErrors(errors);
    if (Object.keys(errors).length) {
      setStep(companyFields.some((field) => errors[field]) ? 1 : 2);
      requestAnimationFrame(() =>
        form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
      );
      return;
    }
    if (step === 1) {
      setStep(2);
      return;
    }

    // Dispatch without a native form action reset. Keep the company and contact fields in place.
    for (const field of form.querySelectorAll<HTMLInputElement>('input[type="password"]')) {
      field.value = "";
    }
    startTransition(() => action(data));
  }
  if (state.success && !state.warning)
    return (
      <div className="form">
        <FormFeedback locale={locale} state={state} />
        <Link href="/login" className="btn btn-primary">
          {fr ? "Se connecter" : "Sign in"}
        </Link>
      </div>
    );
  return (
    <form action={action} onSubmit={submit} className="form" noValidate>
      <ol className="governance-steps">
        <li aria-current={step === 1 ? "step" : undefined}>{fr ? "Entreprise" : "Company"}</li>
        <li aria-current={step === 2 ? "step" : undefined}>
          {fr ? "Premier administrateur" : "First administrator"}
        </li>
      </ol>
      <fieldset hidden={step !== 1} className="governance-fieldset">
        <legend className="sr-only">
          {fr ? "Informations de l’entreprise" : "Company information"}
        </legend>
        <OrganizationFields locale={locale} errors={messages} />
      </fieldset>
      <fieldset hidden={step !== 2} className="governance-fieldset">
        <legend className="sr-only">{fr ? "Premier administrateur" : "First administrator"}</legend>
        <PersonFields locale={locale} errors={messages} />
        <Field
          name="email"
          error={messages.email}
          type="email"
          label={fr ? "Votre adresse e-mail professionnelle" : "Your business email address"}
          autoComplete="username"
          required
          maxLength={254}
        />
        <p className="field-hint" id="registration-password-hint">
          {fr
            ? "Choisissez au moins 8 caractères, dans la limite de 72 octets. Les caractères accentués et les emojis peuvent occuper plusieurs octets."
            : "Choose at least 8 characters and no more than 72 bytes. Accented characters and emoji can take more than one byte."}
        </p>
        <PasswordFields locale={locale} errors={messages} hintId="registration-password-hint" />
        <p className="field-hint">
          {fr
            ? "Conditions d’utilisation et politique de confidentialité à publier."
            : "Terms of use and privacy policy pending publication."}
        </p>
      </fieldset>
      {Object.keys(messages).length > 0 && (
        <p role="alert" className="field-error">
          {fr ? "Corrigez les champs signalés." : "Correct the highlighted fields."}
        </p>
      )}
      <FormFeedback locale={locale} state={state} />
      <div className="form-actions">
        {step === 1 ? (
          <button type="submit" className="btn btn-primary" disabled={!ready}>
            {fr ? "Continuer" : "Continue"}
          </button>
        ) : (
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setStep(1)}>
              {fr ? "Retour" : "Back"}
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={pending}
              aria-busy={pending}
            >
              {pending
                ? fr
                  ? "En cours…"
                  : "Working…"
                : state.warning
                  ? fr
                    ? "Renvoyer la vérification"
                    : "Resend verification"
                  : fr
                    ? "Demander l’ouverture de l’espace"
                    : "Request a workspace"}
            </button>
          </>
        )}
      </div>
      <Link href="/login">{fr ? "Vous avez déjà un compte ?" : "Already have an account?"}</Link>
    </form>
  );
}
