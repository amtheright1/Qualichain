import { getDatabase } from "@qualichain/db/client";
import { DEMO_PASSWORD } from "@qualichain/db/demo";
import { ROLE_LABEL_KEYS } from "@qualichain/domain";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth-shell";
import { Alert } from "@/components/ui";
import { createTranslator, getLocale, type MessageKey } from "@/lib/i18n";
import { listDemoAccounts } from "@/server/services";
import { getRequestContext } from "@/server/session";
import { type DemoAccount, LoginForm } from "./login-form";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ signedOut?: string }>;
}) {
  const context = await getRequestContext();
  if (context) {
    redirect("/dashboard");
  }

  const locale = await getLocale();
  const t = createTranslator(locale);
  const params = await searchParams;
  const { db } = await getDatabase();

  let demoAccounts: DemoAccount[] = [];
  try {
    const accounts = await listDemoAccounts(db);
    demoAccounts = accounts.map((account) => ({
      email: account.email,
      displayName: account.displayName,
      roleLabel: t(ROLE_LABEL_KEYS[account.role] as MessageKey),
      tenantName: account.tenantName,
    }));
  } catch {
    demoAccounts = [];
  }

  return (
    <AuthShell locale={locale} title={t("auth.login.title")} subtitle={t("auth.login.subtitle")}>
      {params.signedOut ? <Alert tone="info">{t("auth.login.signedOut")}</Alert> : null}
      <LoginForm locale={locale} demoAccounts={demoAccounts} demoPassword={DEMO_PASSWORD} />
    </AuthShell>
  );
}
