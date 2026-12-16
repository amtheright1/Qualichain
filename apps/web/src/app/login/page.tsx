import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth-shell";
import { Alert } from "@/components/ui";
import { createTranslator, getLocale } from "@/lib/i18n";
import { getIdentityContext } from "@/server/session";
import { LoginForm } from "./login-form";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ signedOut?: string }>;
}) {
  const [identity, locale, params] = await Promise.all([
    getIdentityContext(),
    getLocale(),
    searchParams,
  ]);
  if (identity) redirect("/workspace");
  const t = createTranslator(locale);
  return (
    <AuthShell locale={locale} title={t("auth.login.title")} subtitle={t("auth.login.subtitle")}>
      {params.signedOut ? <Alert tone="info">{t("auth.login.signedOut")}</Alert> : null}
      <LoginForm locale={locale} />
    </AuthShell>
  );
}
