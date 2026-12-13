import { AuthShell } from "@/components/auth-shell";
import { getLocale } from "@/lib/i18n";
import { RegisterForm } from "./register-form";

export default async function RegisterPage() {
  const locale = await getLocale();
  return (
    <AuthShell
      locale={locale}
      wide
      title={locale === "fr" ? "Créer un espace entreprise" : "Create a company workspace"}
      subtitle={
        locale === "fr"
          ? "Présentez votre organisation. Un lien de vérification vous permettra de soumettre la demande."
          : "Tell us about your organization. A verification link lets you submit the request."
      }
    >
      <RegisterForm locale={locale} />
    </AuthShell>
  );
}
