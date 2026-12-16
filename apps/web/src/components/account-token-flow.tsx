"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  acceptInvitationAction,
  activationPreviewAction,
  resetPasswordAction,
  verifyEmailAction,
} from "@/actions/account-governance";
import { CompanyMark } from "@/components/company-mark";
import { Field, PasswordFields } from "@/components/governance-fields";
import { GovernanceForm } from "@/components/governance-form";
import type { Locale } from "@/lib/i18n/dictionaries";

type Preview = Awaited<ReturnType<typeof activationPreviewAction>>;
type View = { token: string; preview?: Preview };

export function AccountTokenFlow({
  locale,
  kind,
  change,
}: {
  locale: Locale;
  kind: "activate" | "reset" | "verify";
  change?: boolean;
}) {
  const [view, setView] = useState<View | null>(null);
  const fr = locale === "fr";
  useEffect(() => {
    let active = true;
    const load = async () => {
      const token = new URLSearchParams(window.location.hash.slice(1)).get("token") ?? "";
      if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
        setView({ token: "" });
        return;
      }
      if (kind !== "activate") {
        setView({ token });
        return;
      }
      try {
        const form = new FormData();
        form.set("token", token);
        const preview = await activationPreviewAction(form);
        if (active) setView({ token, preview });
      } catch {
        if (active) setView({ token, preview: null });
      }
    };
    void load();
    window.addEventListener("hashchange", load);
    return () => {
      active = false;
      window.removeEventListener("hashchange", load);
    };
  }, [kind]);

  if (!view) return <p role="status">{fr ? "Vérification du lien…" : "Checking the link…"}</p>;
  const { token, preview } = view;
  if (!token || (kind === "activate" && !preview))
    return (
      <div className="form">
        <p role="status">
          {fr
            ? "Ce lien est invalide, expiré ou déjà utilisé."
            : "This link is invalid, expired or already used."}
        </p>
        {kind === "reset" ? (
          <Link href="/forgot-password">
            {fr ? "Demander un nouveau lien" : "Request a new link"}
          </Link>
        ) : null}
        {kind === "verify" && !change ? (
          <Link href="/register">{fr ? "Reprendre l’inscription" : "Return to registration"}</Link>
        ) : null}
      </div>
    );

  if (kind === "activate" && preview)
    return (
      <GovernanceForm
        locale={locale}
        action={acceptInvitationAction}
        finishHref={preview.signedIn ? "/workspace" : "/login"}
        label={fr ? "Accepter l’invitation" : "Accept invitation"}
      >
        <div className="governance-identity">
          <CompanyMark name={preview.name} logo={preview.logo} />
          <div>
            <strong>{preview.name}</strong>
            <br />
            {preview.email}
          </div>
        </div>
        <input type="hidden" name="token" value={token} />
        {preview.signedIn ? null : preview.existing ? (
          <>
            <input type="hidden" name="username" autoComplete="username" value={preview.email} />
            <Field
              name="password"
              type="password"
              label={fr ? "Mot de passe de votre compte" : "Your account password"}
              autoComplete="current-password"
              required
              maxLength={128}
            />
          </>
        ) : (
          <PasswordFields locale={locale} />
        )}
      </GovernanceForm>
    );
  if (kind === "reset")
    return (
      <GovernanceForm
        locale={locale}
        action={resetPasswordAction}
        finishHref="/login"
        label={fr ? "Enregistrer le mot de passe" : "Save password"}
      >
        <input type="hidden" name="token" value={token} />
        <PasswordFields locale={locale} />
      </GovernanceForm>
    );
  return (
    <GovernanceForm
      locale={locale}
      action={verifyEmailAction}
      finishHref="/login"
      label={fr ? "Confirmer mon adresse" : "Confirm email"}
    >
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="change" value={change ? "1" : ""} />
      {change ? null : (
        <Field
          name="password"
          type="password"
          label={fr ? "Mot de passe" : "Password"}
          autoComplete="current-password"
          required
          maxLength={128}
        />
      )}
    </GovernanceForm>
  );
}
