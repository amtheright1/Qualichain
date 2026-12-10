import type { SyncTransport } from "../offline/outbox";
import type { SyncBatchResponse } from "../offline/types";

export type HttpSyncConfig = { baseUrl: string; tenantId: string; sessionToken: string };
type Fetch = typeof fetch;
const STATUS = new Set(["synced", "duplicate", "conflict", "rejected"]);

export function createHttpSyncTransport(
  config: HttpSyncConfig,
  fetcher: Fetch = fetch,
): SyncTransport {
  let url: URL;
  try {
    url = new URL(config.baseUrl);
  } catch {
    throw new Error("mobile_http_url_invalid");
  }
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (
    !(url.protocol === "https:" || (url.protocol === "http:" && local)) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== "/"
  )
    throw new Error("mobile_http_url_invalid");
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      config.tenantId.trim(),
    ) ||
    !config.sessionToken.trim() ||
    /\s/.test(config.sessionToken.trim())
  )
    throw new Error("mobile_http_session_required");
  const endpoint = new URL("/api/mobile/sync", url);
  return async (batch) => {
    const response = await fetcher(endpoint.toString(), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${config.sessionToken.trim()}`,
        "X-Tenant-Id": config.tenantId.trim(),
      },
      body: JSON.stringify(batch),
    });
    if (!response.ok) {
      throw new Error(
        response.status === 401 || response.status === 403
          ? "mobile_http_unauthorized"
          : `mobile_http_status_${response.status}`,
      );
    }
    let payload: unknown;
    try {
      payload = (await response.json()) as unknown;
    } catch {
      throw new Error("mobile_http_response_invalid");
    }
    if (
      !payload ||
      typeof payload !== "object" ||
      !("results" in payload) ||
      !Array.isArray(payload.results)
    )
      throw new Error("mobile_http_response_invalid");
    const expected = new Set(batch.mutations.map((item) => item.clientMutationId));
    const seen = new Set<string>();
    for (const item of payload.results) {
      if (
        !item ||
        typeof item !== "object" ||
        typeof item.clientMutationId !== "string" ||
        !expected.has(item.clientMutationId) ||
        seen.has(item.clientMutationId) ||
        !STATUS.has(item.status) ||
        (item.entityId !== undefined && typeof item.entityId !== "string") ||
        (item.errorCode !== undefined && typeof item.errorCode !== "string")
      )
        throw new Error("mobile_http_response_invalid");
      seen.add(item.clientMutationId);
    }
    if (seen.size !== expected.size) throw new Error("mobile_http_response_invalid");
    return { results: payload.results } as SyncBatchResponse;
  };
}
