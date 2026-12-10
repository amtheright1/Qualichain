import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import type { Database } from "./client";
import { DEFAULT_APQP_DEMO_TEMPLATE } from "./demo";
import { apqpProjectTemplates, apqpTemplateDeliverables, apqpTemplatePhases } from "./schema";

type ApqpTemplateExecutor = Pick<Database, "select" | "insert">;

/**
 * Installs one generic, tenant-local, explicitly non-normative template.
 * It deliberately contains only five empty phase slots and demo deliverables.
 */
export async function ensureApqpDemoTemplate(
  db: ApqpTemplateExecutor,
  tenantId: string,
): Promise<number> {
  let created = 0;
  const [existingTemplate] = await db
    .select({ id: apqpProjectTemplates.id })
    .from(apqpProjectTemplates)
    .where(
      and(
        eq(apqpProjectTemplates.tenantId, tenantId),
        eq(apqpProjectTemplates.code, DEFAULT_APQP_DEMO_TEMPLATE.code),
        eq(apqpProjectTemplates.version, DEFAULT_APQP_DEMO_TEMPLATE.version),
      ),
    )
    .limit(1);

  const templateId = existingTemplate?.id ?? randomUUID();
  if (!existingTemplate) {
    await db.insert(apqpProjectTemplates).values({
      id: templateId,
      tenantId,
      code: DEFAULT_APQP_DEMO_TEMPLATE.code,
      name: DEFAULT_APQP_DEMO_TEMPLATE.name,
      description: DEFAULT_APQP_DEMO_TEMPLATE.description,
      version: DEFAULT_APQP_DEMO_TEMPLATE.version,
      isDemo: true,
      isActive: true,
    });
    created += 1;
  }

  for (const phase of DEFAULT_APQP_DEMO_TEMPLATE.phases) {
    const [existingPhase] = await db
      .select({ id: apqpTemplatePhases.id })
      .from(apqpTemplatePhases)
      .where(
        and(
          eq(apqpTemplatePhases.tenantId, tenantId),
          eq(apqpTemplatePhases.templateId, templateId),
          eq(apqpTemplatePhases.sequence, phase.sequence),
        ),
      )
      .limit(1);
    const phaseId = existingPhase?.id ?? randomUUID();
    if (!existingPhase) {
      await db.insert(apqpTemplatePhases).values({
        id: phaseId,
        tenantId,
        templateId,
        sequence: phase.sequence,
        name: phase.name,
      });
      created += 1;
    }

    const [existingDeliverable] = await db
      .select({ id: apqpTemplateDeliverables.id })
      .from(apqpTemplateDeliverables)
      .where(
        and(
          eq(apqpTemplateDeliverables.tenantId, tenantId),
          eq(apqpTemplateDeliverables.templatePhaseId, phaseId),
          eq(apqpTemplateDeliverables.code, phase.deliverableCode),
        ),
      )
      .limit(1);
    if (!existingDeliverable) {
      await db.insert(apqpTemplateDeliverables).values({
        id: randomUUID(),
        tenantId,
        templatePhaseId: phaseId,
        code: phase.deliverableCode,
        title: phase.deliverableTitle,
        description: "DÉMO — à remplacer par le livrable défini par le projet.",
      });
      created += 1;
    }
  }
  return created;
}
