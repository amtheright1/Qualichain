import { UUID_PATTERN } from "@/lib/reference-workspace";
import { readIndustrialDocument } from "@/server/industrial-documents";
import { ServiceError } from "@/server/services";
import { getRequestContext } from "@/server/session";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await getRequestContext();
  if (!actor) return new Response(null, { status: 401 });
  if (!UUID_PATTERN.test(id)) return new Response(null, { status: 404 });
  const query = new URL(request.url).searchParams;
  try {
    const file = await readIndustrialDocument(
      actor.db,
      actor.actor,
      id,
      query.get("preview") === "1",
      query.get("project") ?? undefined,
      query.get("background") === "1",
    );
    const fileName = encodeURIComponent(file.name).replace(
      /['()]/g,
      (char) => `%${char.charCodeAt(0).toString(16)}`,
    );
    return new Response(new Uint8Array(file.bytes), {
      headers: {
        "Content-Type": file.inline ? "application/pdf" : "application/octet-stream",
        "Content-Disposition": `${file.inline ? "inline" : "attachment"}; filename*=UTF-8''${fileName}`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "sandbox; default-src 'none'; frame-ancestors 'self'",
      },
    });
  } catch (error) {
    return new Response(null, { status: error instanceof ServiceError ? error.status : 500 });
  }
}
