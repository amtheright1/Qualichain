import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth-shell";
import { createTranslator, getLocale } from "@/lib/i18n";
import { getRequestContext } from "@/server/session";
import { RegisterForm } from "./register-form";

export const dynamic = "force-dynamic";

export default async function RegisterPage() {
  const context = await getRequestContext();
  if (context) {
    redirect("/dashboard");
  }

  const locale = await getLocale();
  const t = createTranslator(locale);

  return (
    <AuthShell
      locale={locale}
      title={t("auth.register.title")}
      subtitle={t("auth.register.subtitle")}
    >
      <RegisterForm locale={locale} />
    </AuthShell>
  );
}
