import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { checkHostedEnvironment } from "./production";

const config = {
  QUALICHAIN_DB: "postgres",
  DATABASE_URL: `postgresql://owner:${randomUUID()}@db.invalid/qualichain_prod?sslmode=require`,
  APP_PUBLIC_URL: "https://app.invalid",
  AUTH_SECRET: randomUUID(),
  MAIL_FROM_ADDRESS: "quality@example.invalid",
  MAIL_PROVIDER: "resend",
  MAIL_API_KEY: randomUUID(),
};

it("allows a dedicated direct TLS database and an HTTPS origin with transactional mail", () => {
  expect(() => checkHostedEnvironment(config)).not.toThrow();
  expect(() =>
    checkHostedEnvironment({
      ...config,
      MAIL_PROVIDER: "smtp",
      MAIL_SMTP_HOST: "smtp.invalid",
      MAIL_SMTP_PORT: "587",
      MAIL_SMTP_TLS: "starttls",
      MAIL_SMTP_USER: "qa",
      MAIL_SMTP_PASSWORD: randomUUID(),
    }),
  ).not.toThrow();
});
it("rejects demo data sources, leaked provisioning inputs and incomplete hosted settings", () => {
  for (const override of [
    { QUALICHAIN_DB: "pglite" },
    { DATABASE_URL: config.DATABASE_URL.replace("_prod", "_nexa") },
    { DATABASE_URL: config.DATABASE_URL.replace("db.invalid", "db-pooler.invalid") },
    { APP_PUBLIC_URL: "http://localhost:3130" },
    { APP_PUBLIC_URL: "https://app.invalid/path" },
    { PLATFORM_ADMIN_PASSWORD: randomUUID() },
    { AUTH_SECRET: "" },
    { MAIL_PROVIDER: "local" },
    { MAIL_API_KEY: "" },
    { MAIL_PROVIDER: "smtp", MAIL_SMTP_TLS: "implicit" },
    { PGLITE_DATA_DIR: "local" },
  ])
    expect(() => checkHostedEnvironment({ ...config, ...override })).toThrow();
});
