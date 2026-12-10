import { downloadFmeaExport } from "@/server/fmea-export";
import { ServiceError } from "@/server/services";
import { getRequestContext } from "@/server/session";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const context = await getRequestContext();
  if (!context) return new Response("unauthorized", { status: 401 });
  try {
    const { bytes, format } = await downloadFmeaExport(
      context.db,
      context.actor,
      (await params).id,
    );
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type":
          format === "pdf"
            ? "application/pdf"
            : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="fmea-export.${format}"`,
        "Content-Length": String(bytes.length),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    if (error instanceof ServiceError) return new Response(error.code, { status: error.status });
    return new Response("error", { status: 500 });
  }
}
