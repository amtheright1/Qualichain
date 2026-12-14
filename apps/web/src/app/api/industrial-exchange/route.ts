import { exchangeCategory } from "@qualichain/validation";
import { getLocale } from "@/lib/i18n";
import { exportIndustrialCatalogue } from "@/server/industrial-import";
import { ServiceError } from "@/server/services";
import { getRequestContext } from "@/server/session";

export async function GET(request: Request) {
  const context = await getRequestContext();
  if (!context) return new Response(null, { status: 401 });
  const query = new URL(request.url).searchParams;
  const category = exchangeCategory.safeParse(query.get("category"));
  const mode = query.get("mode");
  const format = query.get("format") ?? "xlsx";
  if (!category.success || (mode !== "sample" && mode !== "template" && mode !== "catalogue"))
    return new Response(null, { status: 400 });
  if (format !== "xlsx" && (format !== "pdf" || mode !== "catalogue"))
    return new Response(null, { status: 400 });
  try {
    const data = await exportIndustrialCatalogue(
      context.db,
      context.actor,
      category.data,
      mode,
      format,
      format === "pdf" ? await getLocale() : undefined,
    );
    return new Response(new Uint8Array(data), {
      headers: {
        "Content-Type":
          format === "pdf"
            ? "application/pdf"
            : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="qualichain-${category.data}-${mode}.${format}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return new Response(null, { status: error instanceof ServiceError ? error.status : 500 });
  }
}
