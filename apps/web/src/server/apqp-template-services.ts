import { randomUUID } from "node:crypto";
import {
  apqpProjectTemplates,
  apqpTemplateDeliverables,
  apqpTemplatePhases,
} from "@qualichain/db/schema";
import { saveApqpTemplateSchema } from "@qualichain/validation";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { type Actor, type DbExecutor, recordAudit, ServiceError } from "./services";

export function canConfigureApqpTemplates(actor: Actor) {
  return actor.role === "admin_client" && actor.siteId === null && actor.industrialAccess !== false;
}

function requireTemplateAdministration(actor: Actor) {
  if (!canConfigureApqpTemplates(actor)) throw new ServiceError("forbidden", 403);
}

export async function readApqpTemplate(db: DbExecutor, actor: Actor, id: string) {
  requireTemplateAdministration(actor);
  const [template] = await db
    .select()
    .from(apqpProjectTemplates)
    .where(and(eq(apqpProjectTemplates.tenantId, actor.tenantId), eq(apqpProjectTemplates.id, id)));
  if (!template) throw new ServiceError("invalid_apqp_template", 404);
  const phases = await db
    .select()
    .from(apqpTemplatePhases)
    .where(
      and(
        eq(apqpTemplatePhases.tenantId, actor.tenantId),
        eq(apqpTemplatePhases.templateId, template.id),
      ),
    )
    .orderBy(asc(apqpTemplatePhases.sequence));
  const deliverables = await db
    .select()
    .from(apqpTemplateDeliverables)
    .where(
      and(
        eq(apqpTemplateDeliverables.tenantId, actor.tenantId),
        inArray(
          apqpTemplateDeliverables.templatePhaseId,
          phases.map((phase) => phase.id),
        ),
      ),
    )
    .orderBy(asc(apqpTemplateDeliverables.code));
  return {
    ...template,
    phases: phases.map((phase) => ({
      ...phase,
      deliverables: deliverables.filter((item) => item.templatePhaseId === phase.id),
    })),
  };
}

export async function saveApqpTemplate(db: DbExecutor, actor: Actor, raw: unknown) {
  requireTemplateAdministration(actor);
  const { phases, ...input } = saveApqpTemplateSchema.parse(raw);
  return db.transaction(async (tx) => {
    const [latest] = await tx
      .select({ version: apqpProjectTemplates.version, demo: apqpProjectTemplates.isDemo })
      .from(apqpProjectTemplates)
      .where(
        and(
          eq(apqpProjectTemplates.tenantId, actor.tenantId),
          eq(apqpProjectTemplates.code, input.code),
        ),
      )
      .orderBy(desc(apqpProjectTemplates.version))
      .limit(1);
    if (latest?.demo || input.version !== (latest?.version ?? 0) + 1) {
      throw new ServiceError("apqp_template_version_conflict", 409);
    }
    const [template] = await tx
      .insert(apqpProjectTemplates)
      .values({
        ...input,
        id: randomUUID(),
        tenantId: actor.tenantId,
        isDemo: false,
      })
      .onConflictDoNothing()
      .returning({ id: apqpProjectTemplates.id });
    if (!template) throw new ServiceError("apqp_template_version_conflict", 409);
    for (const [index, phase] of phases.entries()) {
      const phaseId = randomUUID();
      await tx.insert(apqpTemplatePhases).values({
        id: phaseId,
        tenantId: actor.tenantId,
        templateId: template.id,
        sequence: index + 1,
        name: phase.name,
      });
      await tx.insert(apqpTemplateDeliverables).values(
        phase.deliverables.map((item) => ({
          id: randomUUID(),
          tenantId: actor.tenantId,
          templatePhaseId: phaseId,
          ...item,
        })),
      );
    }
    await recordAudit(tx, {
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      action: "apqp.template.version_created",
      entityType: "apqp_template",
      entityId: template.id,
      metadata: { code: input.code, version: input.version, phases: phases.length },
    });
    return template;
  });
}
