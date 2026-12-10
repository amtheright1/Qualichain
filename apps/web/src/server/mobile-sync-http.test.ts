import type { Database } from "@qualichain/db/client";
import { describe, expect, it } from "vitest";
import { handleMobileSyncHttp } from "./mobile-sync-http";
import type { syncMobileMutations } from "./mobile-sync-services";
import { type Actor, ServiceError } from "./services";

const tenantId = "57edab54-6999-4ce8-88db-583c24f37d7d";
const actor: Actor = { tenantId, siteId: null, userId: tenantId, role: "quality_engineer" };
const batch = {
  mutations: [
    {
      clientMutationId: "m-1",
      kind: "measurement",
      measurement: { characteristicId: tenantId, instrumentId: tenantId, value: 10 },
    },
  ],
};
const request = (body: unknown, token = "valid-session") =>
  new Request("https://example.test/api/mobile/sync", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "X-Tenant-Id": tenantId,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
const authenticate = async (token: string, tenant: string) =>
  token === "valid-session" && tenant === tenantId ? { db: {} as Database, actor } : null;

describe("mobile sync HTTP boundary", () => {
  it("rejects missing/invalid authorization and malformed or oversized batches before service", async () => {
    let calls = 0;
    const ingest: typeof syncMobileMutations = async () => {
      calls += 1;
      throw new Error("should not reach service");
    };
    const missing = new Request("https://example.test/api/mobile/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(batch),
    });
    expect((await handleMobileSyncHttp(missing, authenticate, ingest)).status).toBe(401);
    expect((await handleMobileSyncHttp(request(batch, "wrong"), authenticate, ingest)).status).toBe(
      401,
    );
    expect(
      (await handleMobileSyncHttp(request({ mutations: [{}] }), authenticate, ingest)).status,
    ).toBe(400);
    expect(
      (
        await handleMobileSyncHttp(
          request({
            mutations: Array.from({ length: 101 }, () => batch.mutations[0]),
          }),
          authenticate,
          ingest,
        )
      ).status,
    ).toBe(400);
    expect(calls).toBe(0);
  });

  it("delegates to the unchanged quality:write service and returns only its outcomes", async () => {
    const ingest: typeof syncMobileMutations = async (_db, current, input) => {
      expect(current).toEqual(actor);
      expect(input.mutations).toHaveLength(1);
      return {
        packageId: null,
        packageEtag: null,
        results: [
          { clientMutationId: "m-1", status: "rejected", errorCode: "spc_instrument_invalid" },
        ],
        summary: { synced: 0, duplicate: 0, conflict: 0, rejected: 1 },
        truncated: false,
      };
    };
    const response = await handleMobileSyncHttp(request(batch), authenticate, ingest);
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect((await response.json()).results[0]).toMatchObject({
      clientMutationId: "m-1",
      status: "rejected",
    });
    const forbidden = await handleMobileSyncHttp(request(batch), authenticate, async () => {
      throw new ServiceError("forbidden", 403);
    });
    expect(forbidden.status).toBe(403);
    expect(await forbidden.json()).toEqual({ error: "forbidden" });
  });
});
