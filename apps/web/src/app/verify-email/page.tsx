import { AccountTokenFlow } from "@/components/account-token-flow";
import { AuthShell } from "@/components/auth-shell";
import { getLocale } from "@/lib/i18n";

export default async function VerifyEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ change?: string }>;
}) {
  const [locale, { change }] = await Promise.all([getLocale(), searchParams]);
  const fr = locale === "fr";
  return (
    <AuthShell
      locale={locale}
      title={fr ? "Vérifier l’adresse e-mail" : "Verify your email address"}
      next={change === "1" ? "/verify-email?change=1" : undefined}
      preserveFragment
      subtitle={
        change === "1"
          ? undefined
          : fr
            ? "Confirmez la demande avec le mot de passe choisi lors de l’inscription."
            : "Confirm the request using the password chosen during registration."
      }
    >
      <AccountTokenFlow locale={locale} kind="verify" change={change === "1"} />
    </AuthShell>
  );
}
