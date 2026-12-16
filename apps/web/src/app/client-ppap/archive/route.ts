import { getDatabase } from "@qualichain/db/client";
import { cookies } from "next/headers";
import { downloadClient } from "@/server/ppap-external";
export async function GET() {
  try {
    const key = (await cookies()).get("qc_ppap")?.value;
    if (key) {
      const bytes = await downloadClient((await getDatabase()).db, key);
      return new Response(new Uint8Array(bytes), {
        headers: {
          "Content-Type": "application/zip",
          "Content-Disposition": "attachment; filename=ppap.zip",
          "Cache-Control": "private, no-store",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }
  } catch {}
  return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
}
