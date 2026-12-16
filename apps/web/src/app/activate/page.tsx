import { AccountTokenFlow } from "@/components/account-token-flow";
import { AuthShell } from "@/components/auth-shell";
import { getLocale } from "@/lib/i18n";

export default async function ActivatePage() {
  const locale = await getLocale();
  return (
    <AuthShell
      locale={locale}
      title={locale === "fr" ? "Activer mon accès" : "Activate my access"}
      preserveFragment
    >
      <AccountTokenFlow locale={locale} kind="activate" />
    </AuthShell>
  );
}
