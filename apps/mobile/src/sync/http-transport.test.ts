import { describe, expect, it } from "vitest";
import { createHttpSyncTransport } from "./http-transport";

const config = {
  baseUrl: "https://quality.example.test/",
  tenantId: "57edab54-6999-4ce8-88db-583c24f37d7d",
  sessionToken: "runtime-token",
};
const batch = {
  packageEtag: "etag-1",
  mutations: [
    {
      clientMutationId: "m-1",
      kind: "measurement" as const,
      measurement: { value: 10 },
    },
  ],
};

describe("real mobile HTTP transport", () => {
  it("POSTs one batch to the authenticated route and validates returned results", async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const fetcher: typeof fetch = async (url, init) => {
      calls.push({ url: String(url), init: init ?? {} });
      return Response.json({
        results: [{ clientMutationId: "m-1", status: "duplicate", entityId: "server-1" }],
      });
    };
    const result = await createHttpSyncTransport(config, fetcher)(batch);
    expect(result.results[0]).toMatchObject({ status: "duplicate", entityId: "server-1" });
    expect(calls[0]?.url).toBe("https://quality.example.test/api/mobile/sync");
    expect(calls[0]?.init.headers).toMatchObject({
      Authorization: "Bearer runtime-token",
      "X-Tenant-Id": config.tenantId,
    });
    expect(JSON.parse(String(calls[0]?.init.body))).toEqual(batch);
  });

  it("fails closed on unauthorized, invalid response and non-TLS server", async () => {
    expect(() =>
      createHttpSyncTransport({ ...config, baseUrl: "http://quality.example.test/" }),
    ).toThrow("mobile_http_url_invalid");
    expect(() => createHttpSyncTransport({ ...config, sessionToken: "" })).toThrow(
      "mobile_http_session_required",
    );
    const unauthorized = createHttpSyncTransport(
      config,
      async () =>
        new Response(null, {
          status: 403,
        }),
    );
    await expect(unauthorized(batch)).rejects.toThrow("mobile_http_unauthorized");
    const missing = createHttpSyncTransport(config, async () => Response.json({ results: [] }));
    await expect(missing(batch)).rejects.toThrow("mobile_http_response_invalid");
    const bogus = createHttpSyncTransport(config, async () =>
      Response.json({
        results: [
          {
            clientMutationId: "m-1",
            status: "accepted",
          },
        ],
      }),
    );
    await expect(bogus(batch)).rejects.toThrow("mobile_http_response_invalid");
  });
});
