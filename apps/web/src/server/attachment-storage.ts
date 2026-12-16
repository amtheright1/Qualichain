import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { getDatabase } from "@qualichain/db";
import { privateAttachmentBytes } from "@qualichain/db/schema";
import { and, eq } from "drizzle-orm";
import { ServiceError } from "./services";

export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
export const ATTACHMENT_URL_TTL_MS = 5 * 60 * 1000;

const ALLOWED_EXTENSIONS: Record<string, readonly string[]> = {
  pdf: ["application/pdf"],
  dxf: ["application/dxf", "image/vnd.dxf", "application/octet-stream", "text/plain"],
  csv: ["text/csv", "application/csv", "text/plain", "application/vnd.ms-excel"],
  txt: ["text/plain"],
  png: ["image/png"],
  jpg: ["image/jpeg"],
  jpeg: ["image/jpeg"],
};

const MAGIC_SIGNATURES: Record<string, (buffer: Buffer) => boolean> = {
  pdf: (buffer) => buffer.subarray(0, 5).toString("latin1") === "%PDF-",
  png: (buffer) =>
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47,
  jpg: (buffer) => buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8,
  jpeg: (buffer) => buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8,
  dxf: (buffer) => buffer.subarray(0, 4096).toString("latin1").includes("SECTION"),
  csv: (buffer) => !buffer.subarray(0, 512).includes(0),
  txt: (buffer) => !buffer.subarray(0, 512).includes(0),
};

function findWorkspaceRoot(start: string): string {
  let current = start;
  for (let depth = 0; depth < 8; depth += 1) {
    if (existsSync(path.join(current, "pnpm-workspace.yaml"))) {
      return current;
    }
    const parent = path.dirname(current);
    if (parent === current) {
      break;
    }
    current = parent;
  }
  return start;
}

export function attachmentStorageRoot(): string {
  const configured = process.env.ATTACHMENT_STORAGE_DIR ?? ".data/attachments";
  if (path.isAbsolute(configured)) {
    return configured;
  }
  return path.resolve(findWorkspaceRoot(process.cwd()), configured);
}

export function sanitizeOriginalName(rawName: string): string {
  const base = rawName.split(/[\\/]/).pop() ?? "";
  const cleaned = base
    .normalize("NFKC")
    .split("")
    .filter((char) => {
      const code = char.charCodeAt(0);
      return code >= 32 && code !== 127;
    })
    .join("")
    .replace(/["<>|:*?]/g, "_")
    .trim()
    .slice(0, 200);
  return cleaned.length > 0 ? cleaned : "fichier";
}

export function logicalAttachmentName(rawName: string): string {
  return sanitizeOriginalName(rawName).toLowerCase();
}

export function attachmentExtension(rawName: string): string {
  const extension = path.extname(sanitizeOriginalName(rawName)).slice(1).toLowerCase();
  return extension;
}

export function validateAttachmentFile(input: {
  name: string;
  mimeType: string;
  sizeBytes: number;
}): { extension: string; originalName: string } {
  const originalName = sanitizeOriginalName(input.name);
  const extension = attachmentExtension(originalName);
  const allowedMimes = ALLOWED_EXTENSIONS[extension];
  if (!allowedMimes) {
    throw new ServiceError("attachment_type_not_allowed", 400);
  }
  if (input.sizeBytes <= 0 || input.sizeBytes > MAX_ATTACHMENT_BYTES) {
    throw new ServiceError("attachment_size_invalid", 400);
  }
  const mimeType = input.mimeType.toLowerCase().split(";")[0]?.trim() ?? "";
  if (!allowedMimes.includes(mimeType)) {
    throw new ServiceError("attachment_type_not_allowed", 400);
  }
  return { extension, originalName };
}

export function validateAttachmentSignature(extension: string, buffer: Buffer): void {
  const check = MAGIC_SIGNATURES[extension];
  if (!check?.(buffer)) {
    throw new ServiceError("attachment_content_mismatch", 400);
  }
}

function storageFilter(tenantId: string, key: string) {
  return and(
    eq(privateAttachmentBytes.tenantId, tenantId),
    eq(privateAttachmentBytes.storageKey, key),
  );
}

export async function saveAttachmentBytes(
  tenantId: string,
  attachmentId: string,
  buffer: Buffer,
): Promise<{ storageKey: string; sha256: string }> {
  if (buffer.length === 0 || buffer.length > MAX_ATTACHMENT_BYTES) {
    throw new ServiceError("attachment_size_invalid", 400);
  }
  const storageKey = `${tenantId}/${attachmentId}`;
  if (process.env.QUALICHAIN_DB === "postgres") {
    const { db } = await getDatabase();
    await db
      .insert(privateAttachmentBytes)
      .values({ tenantId, storageKey, contentBase64: buffer.toString("base64") });
    return { storageKey, sha256: createHash("sha256").update(buffer).digest("hex") };
  }
  const target = path.resolve(attachmentStorageRoot(), storageKey);
  const root = attachmentStorageRoot();
  if (!target.startsWith(root + path.sep)) {
    throw new ServiceError("attachment_storage_invalid", 500);
  }
  await mkdir(/*turbopackIgnore: true*/ path.dirname(target), { recursive: true });
  await writeFile(/*turbopackIgnore: true*/ target, buffer, { flag: "wx" });
  return { storageKey, sha256: createHash("sha256").update(buffer).digest("hex") };
}

export async function readAttachmentBytes(tenantId: string, storageKey: string): Promise<Buffer> {
  if (!storageKey.startsWith(`${tenantId}/`) || storageKey.includes("..")) {
    throw new ServiceError("attachment_storage_invalid", 500);
  }
  if (process.env.QUALICHAIN_DB === "postgres") {
    const { db } = await getDatabase();
    const [blob] = await db
      .select()
      .from(privateAttachmentBytes)
      .where(storageFilter(tenantId, storageKey));
    if (!blob) throw new ServiceError("attachment_not_found", 404);
    return Buffer.from(blob.contentBase64, "base64");
  }
  const root = attachmentStorageRoot();
  const target = path.resolve(root, storageKey);
  if (!target.startsWith(root + path.sep)) {
    throw new ServiceError("attachment_storage_invalid", 500);
  }
  return readFile(/*turbopackIgnore: true*/ target);
}

export async function removeAttachmentBytes(tenantId: string, storageKey: string): Promise<void> {
  try {
    if (process.env.QUALICHAIN_DB === "postgres") {
      const { db } = await getDatabase();
      await db.delete(privateAttachmentBytes).where(storageFilter(tenantId, storageKey));
      return;
    }
    const root = attachmentStorageRoot();
    const target = path.resolve(root, storageKey);
    if (storageKey.startsWith(`${tenantId}/`) && target.startsWith(root + path.sep)) {
      await rm(/*turbopackIgnore: true*/ target, { force: true });
    }
  } catch {
    // Best-effort cleanup when the database transaction fails.
  }
}

function signingSecret(): string {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 16) {
    throw new ServiceError("config_error", 500);
  }
  return secret;
}

export function signAttachmentAccess(attachmentId: string, expiresAt: number): string {
  return createHmac("sha256", signingSecret())
    .update(`${attachmentId}.${expiresAt}`)
    .digest("base64url");
}

export function verifyAttachmentAccess(
  attachmentId: string,
  expiresAt: number,
  signature: string,
): boolean {
  if (!Number.isFinite(expiresAt) || expiresAt < Date.now()) {
    return false;
  }
  const expected = signAttachmentAccess(attachmentId, expiresAt);
  const provided = Buffer.from(signature);
  const reference = Buffer.from(expected);
  return provided.length === reference.length && timingSafeEqual(provided, reference);
}

export function signedAttachmentUrl(attachmentId: string): string {
  const expiresAt = Date.now() + ATTACHMENT_URL_TTL_MS;
  const signature = signAttachmentAccess(attachmentId, expiresAt);
  return `/api/attachments/${attachmentId}/download?expires=${expiresAt}&signature=${signature}`;
}
