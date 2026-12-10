import { authorizeAttachmentDownload } from "@/server/attachment-services";
import { verifyAttachmentAccess } from "@/server/attachment-storage";
import { ServiceError } from "@/server/services";
import { getRequestContext } from "@/server/session";

function asciiFileName(name: string): string {
  return name.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await params;
  const url = new URL(request.url);
  const expires = Number(url.searchParams.get("expires"));
  const signature = url.searchParams.get("signature") ?? "";
  if (!verifyAttachmentAccess(id, expires, signature)) {
    return new Response("forbidden", { status: 403 });
  }
  const context = await getRequestContext();
  if (!context) {
    return new Response("unauthorized", { status: 401 });
  }
  try {
    const { attachment, bytes } = await authorizeAttachmentDownload(context.db, context.actor, id);
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type": attachment.mimeType,
        "Content-Length": String(bytes.length),
        "Content-Disposition": `attachment; filename="${asciiFileName(attachment.originalName)}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    if (error instanceof ServiceError) {
      return new Response(error.code, { status: error.status });
    }
    return new Response("error", { status: 500 });
  }
}
