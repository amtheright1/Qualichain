import { exchangeCategory } from "@qualichain/validation";
import { exportIndustrialCatalogue } from "@/server/industrial-import";
import { ServiceError } from "@/server/services";
import { getRequestContext } from "@/server/session";

export async function GET(request: Request) {
  const context = await getRequestContext();
  if (!context) return new Response(null, { status: 401 });
  const query = new URL(request.url).searchParams;
  const category = exchangeCategory.safeParse(query.get("category"));
  const mode = query.get("mode");
  if (!category.success || (mode !== "sample" && mode !== "template" && mode !== "catalogue"))
    return new Response(null, { status: 400 });
  try {
    const data = await exportIndustrialCatalogue(context.db, context.actor, category.data, mode);
    return new Response(new Uint8Array(data), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="qualichain-${category.data}-${mode}.xlsx"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return new Response(null, { status: error instanceof ServiceError ? error.status : 500 });
  }
}
