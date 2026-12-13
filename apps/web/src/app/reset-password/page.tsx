import { AccountTokenFlow } from "@/components/account-token-flow";
import { AuthShell } from "@/components/auth-shell";
import { getLocale } from "@/lib/i18n";

export default async function ResetPasswordPage() {
  const locale = await getLocale();
  return (
    <AuthShell
      locale={locale}
      title={locale === "fr" ? "Nouveau mot de passe" : "New password"}
      preserveFragment
    >
      <AccountTokenFlow locale={locale} kind="reset" />
    </AuthShell>
  );
}
