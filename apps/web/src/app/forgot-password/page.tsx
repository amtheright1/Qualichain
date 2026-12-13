import Link from "next/link";
import { forgotPasswordAction } from "@/actions/account-governance";
import { AuthShell } from "@/components/auth-shell";
import { Field } from "@/components/governance-fields";
import { GovernanceForm } from "@/components/governance-form";
import { getLocale } from "@/lib/i18n";

export default async function ForgotPasswordPage() {
  const locale = await getLocale();
  const fr = locale === "fr";
  return (
    <AuthShell
      locale={locale}
      title={fr ? "Mot de passe oublié" : "Forgot password"}
      subtitle={
        fr
          ? "Saisissez l’adresse associée à votre compte."
          : "Enter the email address associated with your account."
      }
    >
      <GovernanceForm
        locale={locale}
        action={forgotPasswordAction}
        label={fr ? "Demander un lien" : "Request a link"}
        finishHref="/login"
      >
        <Field
          name="email"
          type="email"
          label={fr ? "Adresse e-mail" : "Email address"}
          autoComplete="email"
          required
        />
        <Link href="/login">{fr ? "Retour à la connexion" : "Back to sign in"}</Link>
      </GovernanceForm>
    </AuthShell>
  );
}
