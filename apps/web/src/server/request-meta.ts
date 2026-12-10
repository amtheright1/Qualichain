import "server-only";
import { headers } from "next/headers";

export type RequestMeta = {
  ipAddress: string | null;
  userAgent: string | null;
};

export async function getRequestMeta(): Promise<RequestMeta> {
  const store = await headers();
  const forwarded = store.get("x-forwarded-for");
  return {
    ipAddress: forwarded ? (forwarded.split(",")[0]?.trim() ?? null) : null,
    userAgent: store.get("user-agent"),
  };
}
