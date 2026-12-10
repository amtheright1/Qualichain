import type { Database } from "@qualichain/db/client";
import {
  MOBILE_BATCH_LIMIT,
  type MobileMeasurementMutation,
  syncMobileMutations,
} from "./mobile-sync-services";
import { type Actor, ServiceError } from "./services";

const MAX_BODY_BYTES = 256 * 1024;
type Context = { db: Database; actor: Actor };
type Authenticate = (token: string, tenantId: string) => Promise<Context | null>;

function json(body: unknown, status: number): Response {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

async function boundedJson(request: Request): Promise<unknown> {
  if (request.headers.get("content-type")?.split(";")[0]?.trim() !== "application/json")
    throw new ServiceError("mobile_invalid_content_type", 415);
  const length = Number(request.headers.get("content-length"));
  if (Number.isFinite(length) && length > MAX_BODY_BYTES)
    throw new ServiceError("mobile_payload_too_large", 413);
  const reader = request.body?.getReader();
  if (!reader) throw new ServiceError("mobile_invalid_payload", 400);
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel();
      throw new ServiceError("mobile_payload_too_large", 413);
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) as unknown;
  } catch {
    throw new ServiceError("mobile_invalid_payload", 400);
  }
}

function parseBatch(body: unknown) {
  if (
    !isObject(body) ||
    !Array.isArray(body.mutations) ||
    body.mutations.length > MOBILE_BATCH_LIMIT ||
    body.mutations.some(
      (mutation: unknown) =>
        !isObject(mutation) ||
        typeof mutation.clientMutationId !== "string" ||
        mutation.clientMutationId.length > 128 ||
        mutation.kind !== "measurement" ||
        !isObject(mutation.measurement),
    )
  ) {
    throw new ServiceError("mobile_invalid_payload", 400);
  }
  for (const key of ["packageEtag", "deviceId"]) {
    if (body[key] !== undefined && (typeof body[key] !== "string" || body[key].length > 256))
      throw new ServiceError("mobile_invalid_payload", 400);
  }
  return {
    packageEtag: body.packageEtag as string | undefined,
    deviceId: body.deviceId as string | undefined,
    mutations: body.mutations as MobileMeasurementMutation[],
  };
}

/** HTTP adapter only: authorization, MSA and idempotency remain in syncMobileMutations. */
export async function handleMobileSyncHttp(
  request: Request,
  authenticate: Authenticate,
  ingest: typeof syncMobileMutations = syncMobileMutations,
): Promise<Response> {
  const bearer = request.headers.get("authorization");
  const token = bearer?.match(/^Bearer ([^\s]+)$/i)?.[1];
  const tenantId = request.headers.get("x-tenant-id");
  if (!token || !tenantId || !/^[0-9a-f-]{36}$/i.test(tenantId))
    return json({ error: "unauthorized" }, 401);
  try {
    const context = await authenticate(token, tenantId);
    if (!context) return json({ error: "unauthorized" }, 401);
    const batch = parseBatch(await boundedJson(request));
    const result = await ingest(context.db, context.actor, batch);
    return json(result, 200);
  } catch (error) {
    if (error instanceof ServiceError) return json({ error: error.code }, error.status);
    return json({ error: "mobile_sync_unavailable" }, 500);
  }
}
