import { getLocale } from "@/lib/i18n";
import { UUID_PATTERN } from "@/lib/reference-workspace";
import { archiveSignedPpap, exportSignedPpap } from "@/server/ppap-export";
import { ServiceError } from "@/server/services";
import { getRequestContext } from "@/server/session";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const format = new URL(request.url).searchParams.get("format");
  if (!UUID_PATTERN.test(id) || (format !== "pdf" && format !== "xlsx" && format !== "zip")) {
    return new Response(null, { status: 404 });
  }
  const context = await getRequestContext();
  if (!context) return new Response(null, { status: 401 });
  try {
    const locale = await getLocale();
    const bytes =
      format === "zip"
        ? await archiveSignedPpap(context.db, context.actor, id, locale)
        : await exportSignedPpap(context.db, context.actor, id, format, locale);
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Cache-Control": "private, no-store",
        "Content-Disposition": `attachment; filename="qualichain-ppap-${id}.${format}"`,
        "Content-Type":
          format === "zip"
            ? "application/zip"
            : format === "pdf"
              ? "application/pdf"
              : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return new Response(null, { status: error instanceof ServiceError ? error.status : 500 });
  }
}
