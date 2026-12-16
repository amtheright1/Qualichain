import { UUID_PATTERN } from "@/lib/reference-workspace";
import { prepareDraftControlPlanPackage } from "@/server/control-plan-services";
import { recordAudit, ServiceError } from "@/server/services";
import { getRequestContext } from "@/server/session";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const stationId = new URL(request.url).searchParams.get("workstation");
  if (!UUID_PATTERN.test(id) || !stationId || !UUID_PATTERN.test(stationId))
    return new Response(null, { status: 404 });
  const context = await getRequestContext();
  if (!context) return new Response(null, { status: 401 });
  const { db, actor } = context;
  try {
    const data = await prepareDraftControlPlanPackage(db, actor, id, stationId);
    await recordAudit(db, {
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      action: "control_plan.draft_package.downloaded",
      entityType: "control_plan_revision",
      entityId: id,
      metadata: { stationId, projectId: data.projectId },
    });
    return Response.json(data, {
      headers: {
        "Cache-Control": "private, no-store",
        "Content-Disposition": `attachment; filename="qualichain-pds-brouillon-${id}.json"`,
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return new Response(null, { status: error instanceof ServiceError ? error.status : 500 });
  }
}
