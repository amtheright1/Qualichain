import { postgresOptions } from "./postgres";

// Only used by the hosted startup command. Local NEXA keeps its own launcher.
export function checkHostedEnvironment(env: Record<string, string | undefined>) {
  if (
    env.QUALICHAIN_DB !== "postgres" ||
    env.PGLITE_DATA_DIR ||
    env.ATTACHMENT_STORAGE_DIR ||
    env.NEXT_ISOLATED_BUILD ||
    env.DEMO_PASSWORD ||
    env.PLATFORM_ADMIN_PASSWORD ||
    env.PLATFORM_ADMIN_EMAIL ||
    env.NODE_TLS_REJECT_UNAUTHORIZED === "0"
  ) {
    throw Error("Expected isolated hosted PostgreSQL settings");
  }
  postgresOptions(env.DATABASE_URL);
  const database = new URL(env.DATABASE_URL ?? "");
  if (database.pathname !== "/qualichain_prod" || database.hostname.includes("-pooler.")) {
    throw Error("Use a direct connection to qualichain_prod");
  }
  const origin = env.APP_PUBLIC_URL;
  if (
    !origin ||
    !URL.canParse(origin) ||
    !origin.startsWith("https://") ||
    new URL(origin).origin !== origin ||
    new URL(origin).hostname === "localhost"
  ) {
    throw Error("APP_PUBLIC_URL must be the exact public HTTPS origin");
  }
  if ((env.AUTH_SECRET?.trim().length ?? 0) < 32) throw Error("Missing production session secret");
  if (!env.MAIL_FROM_ADDRESS?.includes("@")) throw Error("Missing production sender");
  if (env.MAIL_PROVIDER === "resend" && env.MAIL_API_KEY?.trim()) return;
  if (
    env.MAIL_PROVIDER === "smtp" &&
    env.MAIL_SMTP_HOST?.trim() &&
    env.MAIL_SMTP_USER?.trim() &&
    env.MAIL_SMTP_PASSWORD &&
    env.MAIL_SMTP_PORT === "587" &&
    env.MAIL_SMTP_TLS === "starttls"
  )
    return;
  throw Error("Configure Resend or SMTP with mandatory STARTTLS on port 587");
}
