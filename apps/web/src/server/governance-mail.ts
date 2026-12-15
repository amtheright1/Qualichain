import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import nodemailer from "nodemailer";

export type MailLanguage = "fr" | "en";
export type GovernanceMail = {
  to: string;
  locale: MailLanguage;
  kind:
    | "external_ppap"
    | "spc_alert"
    | "verify"
    | "organization_active"
    | "organization_rejected"
    | "organization_suspended"
    | "organization_reactivated"
    | "invite"
    | "account_active"
    | "reset"
    | "password_changed"
    | "project_assigned"
    | "email_change";
  organization?: string;
  token?: string;
  message?: string;
};

const copy = {
  fr: {
    external_ppap: [
      "Accès personnel au dossier PPAP",
      "Saisissez votre adresse et ce code à usage unique. Ne le transmettez pas.",
    ],
    spc_alert: [
      "Alerte SPC",
      "Une réaction vous est attribuée. Consultez les alertes SPC dans votre espace.",
    ],
    verify: [
      "Vérifiez votre adresse e-mail",
      "Confirmez votre adresse pour soumettre votre demande d’espace entreprise.",
    ],
    organization_active: [
      "Votre espace QualiChain est actif",
      "Connectez-vous pour configurer votre espace entreprise.",
    ],
    organization_rejected: [
      "Demande d’espace refusée",
      "Consultez l’état de votre demande dans QualiChain.",
    ],
    organization_suspended: [
      "Espace QualiChain suspendu",
      "L’accès à votre organisation est temporairement suspendu.",
    ],
    organization_reactivated: [
      "Espace QualiChain réactivé",
      "Reconnectez-vous pour accéder à votre organisation.",
    ],
    invite: [
      "Invitation à rejoindre QualiChain",
      "Ouvrez ce lien pour activer votre accès à l’organisation.",
    ],
    account_active: [
      "Votre accès est actif",
      "Vous pouvez maintenant vous connecter à votre espace de travail.",
    ],
    reset: [
      "Réinitialisez votre mot de passe",
      "Suivez ce lien pour choisir un nouveau mot de passe.",
    ],
    password_changed: [
      "Votre mot de passe a changé",
      "Votre mot de passe QualiChain a été modifié. Contactez votre administrateur si vous n’avez pas demandé cette modification.",
    ],
    project_assigned: [
      "Affectation à un projet",
      "Une affectation vous a été attribuée. Retrouvez le projet dans votre espace.",
    ],
    email_change: [
      "Confirmez votre nouvelle adresse",
      "Ouvrez ce lien depuis votre session QualiChain pour confirmer votre nouvelle adresse.",
    ],
  },
  en: {
    external_ppap: [
      "Personal PPAP dossier access",
      "Enter your address and this single-use code. Do not forward it.",
    ],
    spc_alert: [
      "SPC alert",
      "You have been assigned a reaction. Check SPC alerts in your workspace.",
    ],
    verify: [
      "Verify your email address",
      "Confirm your address to submit your company workspace request.",
    ],
    organization_active: [
      "Your QualiChain workspace is active",
      "Sign in to set up your company workspace.",
    ],
    organization_rejected: [
      "Workspace request declined",
      "Check the status of your request in QualiChain.",
    ],
    organization_suspended: [
      "QualiChain workspace suspended",
      "Access to your organization is temporarily suspended.",
    ],
    organization_reactivated: [
      "QualiChain workspace reactivated",
      "Sign in again to access your organization.",
    ],
    invite: [
      "Invitation to join QualiChain",
      "Open this link to activate your access to the organization.",
    ],
    account_active: ["Your access is active", "You can now sign in to your workspace."],
    reset: ["Reset your password", "Follow this link to choose a new password."],
    password_changed: [
      "Your password changed",
      "Your QualiChain password was changed. Contact your administrator if you did not request this.",
    ],
    project_assigned: [
      "Project assignment",
      "You have been assigned to a project. Open your workspace to view it.",
    ],
    email_change: [
      "Confirm your new email",
      "Open this link from your QualiChain session to confirm your new email address.",
    ],
  },
} as const;

const routes: Record<GovernanceMail["kind"], string> = {
  external_ppap: "/client-ppap",
  spc_alert: "/spc/alerts",
  verify: "/verify-email",
  organization_active: "/workspace",
  organization_rejected: "/workspace",
  organization_suspended: "/workspace",
  organization_reactivated: "/workspace",
  invite: "/activate",
  account_active: "/workspace",
  reset: "/reset-password",
  password_changed: "/workspace",
  project_assigned: "/apqp",
  email_change: "/verify-email?change=1",
};

function applicationUrl(): URL {
  const url = new URL(process.env.APP_PUBLIC_URL ?? "http://localhost:3000");
  if (
    url.username ||
    url.password ||
    !["http:", "https:"].includes(url.protocol) ||
    (process.env.NODE_ENV === "production" && url.protocol !== "https:")
  ) {
    throw new Error("Invalid public application URL");
  }
  return url;
}

async function sendSmtpMail(
  to: string,
  subject: string,
  message: string,
): Promise<"sent" | "failed"> {
  const host = process.env.MAIL_SMTP_HOST?.trim();
  const tls = process.env.MAIL_SMTP_TLS ?? "starttls";
  if (tls !== "starttls" && tls !== "implicit") return "failed";

  const secure = tls === "implicit";
  const port = Number(process.env.MAIL_SMTP_PORT ?? (secure ? 465 : 587));
  const user = process.env.MAIL_SMTP_USER?.trim();
  const pass = process.env.MAIL_SMTP_PASSWORD;
  const address = process.env.MAIL_FROM_ADDRESS?.trim();
  if (
    !host ||
    !user ||
    !pass ||
    !address ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535 ||
    (port === 587 && secure)
  ) {
    return "failed";
  }

  const transport = nodemailer.createTransport({
    host,
    port,
    secure,
    requireTLS: !secure,
    tls: { rejectUnauthorized: true },
    auth: { user, pass },
    dnsTimeout: 8_000,
    connectionTimeout: 8_000,
    greetingTimeout: 8_000,
    socketTimeout: 8_000,
    logger: false,
    debug: false,
  });
  const result = await transport.sendMail({
    from: { name: process.env.MAIL_FROM_NAME ?? "QualiChain", address },
    to: { name: "", address: to },
    subject,
    text: message,
  });
  return result.accepted.length > 0 ? "sent" : "failed";
}

export async function sendGovernanceMail(
  mail: GovernanceMail,
): Promise<"local" | "sent" | "failed"> {
  try {
    const [title, body] = copy[mail.locale][mail.kind];
    const link = new URL(routes[mail.kind], applicationUrl());
    if (mail.token) link.hash = new URLSearchParams({ token: mail.token }).toString();
    const subject = `QualiChain — ${title}`;
    const message = [mail.organization, body, mail.message, link.href, "QualiChain"]
      .filter(Boolean)
      .join("\n\n");
    const provider = process.env.MAIL_PROVIDER ?? "local";
    if (provider === "local" && process.env.NODE_ENV !== "production") {
      const directory = path.resolve(
        process.env.MAIL_LOCAL_DIR ?? path.join("..", "..", ".data", "mail"),
      );
      if (directory.split(path.sep).includes("public")) return "failed";
      await mkdir(directory, { recursive: true, mode: 0o700 });
      await writeFile(
        path.join(directory, `${Date.now()}-${randomUUID()}.json`),
        JSON.stringify({ to: mail.to, subject, text: message }, null, 2),
        { flag: "wx", mode: 0o600 },
      );
      return "local";
    }
    if (provider === "smtp") return await sendSmtpMail(mail.to, subject, message);
    if (provider !== "resend" || !process.env.MAIL_API_KEY || !process.env.MAIL_FROM_ADDRESS)
      return "failed";
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.MAIL_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: `${process.env.MAIL_FROM_NAME ?? "QualiChain"} <${process.env.MAIL_FROM_ADDRESS}>`,
        to: [mail.to],
        subject,
        text: message,
      }),
      signal: AbortSignal.timeout(8_000),
    });
    return response.ok ? "sent" : "failed";
  } catch {
    return "failed";
  }
}
