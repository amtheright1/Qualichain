import { tenants } from "@qualichain/db/schema";
import { createTestDatabase } from "@qualichain/db/test-utils";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { requestOrganization, verifyOrganizationEmail } from "./account-governance";
import { sendGovernanceMail } from "./governance-mail";

const { createTransport, sendMail, mkdir, writeFile } = vi.hoisted(() => ({
  createTransport: vi.fn(),
  sendMail: vi.fn(),
  mkdir: vi.fn(),
  writeFile: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("nodemailer", () => ({ default: { createTransport } }));
vi.mock("node:fs/promises", async (importOriginal) => ({
  ...(await importOriginal<typeof import("node:fs/promises")>()),
  mkdir,
  writeFile,
}));

const fetchMail = vi.fn<typeof fetch>();
const mail = {
  to: "member@example.test",
  locale: "fr",
  kind: "verify",
  organization: "Atelier de recette",
  token: "verification-fixture",
} as const;

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal("fetch", fetchMail);
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("APP_PUBLIC_URL", "http://localhost:3001");
  vi.stubEnv("MAIL_PROVIDER", undefined);
  vi.stubEnv("MAIL_LOCAL_DIR", ".data/mail-regression-test");
  vi.stubEnv("MAIL_FROM_ADDRESS", "sender@gmail.com");
  vi.stubEnv("MAIL_FROM_NAME", "QualiChain");
  vi.stubEnv("MAIL_API_KEY", "resend-test-key");
  vi.stubEnv("MAIL_SMTP_HOST", "smtp.gmail.com");
  vi.stubEnv("MAIL_SMTP_PORT", "587");
  vi.stubEnv("MAIL_SMTP_TLS", "starttls");
  vi.stubEnv("MAIL_SMTP_USER", "sender@gmail.com");
  vi.stubEnv("MAIL_SMTP_PASSWORD", "smtp-test-password");
  createTransport.mockReturnValue({ sendMail });
  sendMail.mockResolvedValue({ accepted: [mail.to] });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("SMTP governance mail", () => {
  it.each([
    ["verify", "Vérifiez votre adresse e-mail", "/verify-email#token=verification-fixture"],
    ["organization_active", "Votre espace QualiChain est actif", "/workspace"],
    ["invite", "Invitation à rejoindre QualiChain", "/activate#token=verification-fixture"],
  ] as const)(
    "sends %s to any recipient domain over mandatory STARTTLS",
    async (kind, title, path) => {
      vi.stubEnv("MAIL_PROVIDER", "smtp");
      const token = kind === "organization_active" ? undefined : mail.token;

      expect(await sendGovernanceMail({ ...mail, kind, token })).toBe("sent");
      expect(createTransport).toHaveBeenCalledWith(
        expect.objectContaining({
          host: "smtp.gmail.com",
          port: 587,
          secure: false,
          requireTLS: true,
          tls: { rejectUnauthorized: true },
          auth: { user: "sender@gmail.com", pass: "smtp-test-password" },
          logger: false,
          debug: false,
        }),
      );
      expect(sendMail).toHaveBeenCalledWith({
        from: { name: "QualiChain", address: "sender@gmail.com" },
        to: { name: "", address: mail.to },
        subject: `QualiChain — ${title}`,
        text: expect.stringContaining(`http://localhost:3001${path}`),
      });
      expect(fetchMail).not.toHaveBeenCalled();
      expect(writeFile).not.toHaveBeenCalled();
    },
  );

  it("supports implicit TLS on port 465", async () => {
    vi.stubEnv("MAIL_PROVIDER", "smtp");
    vi.stubEnv("MAIL_SMTP_PORT", "465");
    vi.stubEnv("MAIL_SMTP_TLS", "implicit");

    expect(await sendGovernanceMail(mail)).toBe("sent");
    expect(createTransport).toHaveBeenCalledWith(
      expect.objectContaining({ port: 465, secure: true }),
    );
  });

  it.each([
    ["MAIL_SMTP_HOST", undefined],
    ["MAIL_SMTP_PORT", "invalid"],
    ["MAIL_SMTP_TLS", "off"],
    ["MAIL_SMTP_TLS", "implicit"],
    ["MAIL_SMTP_USER", undefined],
    ["MAIL_SMTP_PASSWORD", undefined],
    ["MAIL_FROM_ADDRESS", undefined],
  ] as const)("refuses invalid SMTP configuration %s=%s", async (name, value) => {
    vi.stubEnv("MAIL_PROVIDER", "smtp");
    vi.stubEnv(name, value);

    expect(await sendGovernanceMail(mail)).toBe("failed");
    expect(createTransport).not.toHaveBeenCalled();
  });

  it("returns a failure without logging transport errors or silently falling back", async () => {
    vi.stubEnv("MAIL_PROVIDER", "smtp");
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    sendMail.mockRejectedValue(new Error(`SMTP error smtp-test-password ${mail.token}`));

    expect(await sendGovernanceMail(mail)).toBe("failed");
    expect(log).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
    expect(fetchMail).not.toHaveBeenCalled();
    expect(writeFile).not.toHaveBeenCalled();
  });

  it("returns a failure if the SMTP server accepts no recipients", async () => {
    vi.stubEnv("MAIL_PROVIDER", "smtp");
    sendMail.mockResolvedValue({ accepted: [], rejected: [mail.to] });

    expect(await sendGovernanceMail(mail)).toBe("failed");
  });

  it("keeps a pending registration and lets the applicant retry after an SMTP failure", async () => {
    vi.stubEnv("MAIL_PROVIDER", "smtp");
    sendMail.mockRejectedValueOnce(new Error("SMTP unavailable"));
    const { db, client } = await createTestDatabase();
    const input = {
      tenantName: "Atelier SMTP",
      tradeName: "Atelier SMTP",
      sector: "mechanical",
      country: "FR",
      city: "Paris",
      address: "",
      website: "",
      contactEmail: mail.to,
      phone: "",
      firstName: "Camille",
      lastName: "Test",
      jobTitle: "",
      email: mail.to,
      password: "Registration-fixture-password!",
      confirmPassword: "Registration-fixture-password!",
    } as const;
    const secret = "governance-smtp-test-secret";
    try {
      const first = await requestOrganization(db, input, "fr", secret);
      if (!first?.token) throw new Error("Expected a verification token");
      expect(await sendGovernanceMail(first)).toBe("failed");
      const [organization] = await db
        .select()
        .from(tenants)
        .where(eq(tenants.name, input.tenantName));
      expect(organization).toMatchObject({ status: "pending", verifiedAt: null });

      const retry = await requestOrganization(db, input, "fr", secret);
      if (!retry?.token) throw new Error("Expected a replacement verification token");
      expect(await sendGovernanceMail(retry)).toBe("sent");
      await expect(
        verifyOrganizationEmail(db, first.token, input.password, secret),
      ).rejects.toMatchObject({
        code: "invalid_token",
      });
      expect(await verifyOrganizationEmail(db, retry.token, input.password, secret)).toBe(
        organization?.id,
      );
      const [verified] = await db.select().from(tenants).where(eq(tenants.name, input.tenantName));
      expect(verified).toMatchObject({ status: "pending", verifiedAt: expect.any(Date) });
    } finally {
      await client.close();
    }
  });
});

describe("existing governance mail providers", () => {
  it("writes a private local message by default in development", async () => {
    expect(await sendGovernanceMail(mail)).toBe("local");
    expect(mkdir).toHaveBeenCalledWith(expect.stringContaining("mail-regression-test"), {
      recursive: true,
      mode: 0o700,
    });
    expect(writeFile).toHaveBeenCalledWith(expect.stringMatching(/\.json$/), expect.any(String), {
      flag: "wx",
      mode: 0o600,
    });
    expect(JSON.parse(writeFile.mock.calls[0]?.[1])).toMatchObject({
      to: mail.to,
      subject: "QualiChain — Vérifiez votre adresse e-mail",
      text: expect.stringContaining(
        "http://localhost:3001/verify-email#token=verification-fixture",
      ),
    });
    expect(createTransport).not.toHaveBeenCalled();
    expect(fetchMail).not.toHaveBeenCalled();
  });

  it("continues to refuse local delivery in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("APP_PUBLIC_URL", "https://qualichain.example.test");
    vi.stubEnv("MAIL_PROVIDER", "local");

    expect(await sendGovernanceMail(mail)).toBe("failed");
    expect(writeFile).not.toHaveBeenCalled();
  });

  it("sends through the existing Resend API and propagates delivery failures", async () => {
    vi.stubEnv("MAIL_PROVIDER", "resend");
    fetchMail.mockResolvedValueOnce(new Response(null, { status: 200 }));
    fetchMail.mockResolvedValueOnce(new Response(null, { status: 403 }));

    expect(await sendGovernanceMail(mail)).toBe("sent");
    expect(await sendGovernanceMail(mail)).toBe("failed");
    expect(fetchMail).toHaveBeenCalledWith(
      "https://api.resend.com/emails",
      expect.objectContaining({
        method: "POST",
        headers: { Authorization: "Bearer resend-test-key", "Content-Type": "application/json" },
      }),
    );
    expect(JSON.parse(String(fetchMail.mock.calls[0]?.[1]?.body))).toMatchObject({
      from: "QualiChain <sender@gmail.com>",
      to: [mail.to],
      subject: "QualiChain — Vérifiez votre adresse e-mail",
      text: expect.stringContaining(
        "http://localhost:3001/verify-email#token=verification-fixture",
      ),
    });
    expect(createTransport).not.toHaveBeenCalled();
    expect(writeFile).not.toHaveBeenCalled();
  });
});
