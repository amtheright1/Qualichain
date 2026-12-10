import {
  characteristics,
  fmeaActions,
  fmeas,
  ppapSubmissions,
  productRevisions,
  spcAlerts,
  spcCapabilityStudies,
} from "@qualichain/db/schema";
import { hasPermission } from "@qualichain/domain";
import { and, desc, eq, inArray } from "drizzle-orm";
import { getProgramMetrics } from "./apqp-risk-services";
import { listApqpProjects } from "./apqp-services";
import type { Actor, DbExecutor } from "./services";

type CapabilityResult = { capability?: { cpk?: unknown; conclusion?: unknown } };

/** Counts only current rows from projects visible to this actor. No quality verdict is inferred. */
export async function getOperationalDashboard(db: DbExecutor, actor: Actor, at = new Date()) {
  const canApqp = hasPermission(actor.role, "apqp:read");
  const canFmea = hasPermission(actor.role, "fmea:read");
  const canSpc = hasPermission(actor.role, "quality:read");
  const canPpap = hasPermission(actor.role, "ppap:read");
  const projects = canApqp ? await listApqpProjects(db, actor) : [];
  const projectIds = projects.map((project) => project.id);
  const empty = !projectIds.length;
  const apqp = canApqp
    ? await getProgramMetrics(db, actor, { asOf: at.toISOString().slice(0, 10) })
    : null;

  const fmeaRows =
    canFmea && !empty
      ? await db
          .select({
            id: fmeaActions.id,
            status: fmeaActions.status,
            dueDate: fmeaActions.dueDate,
            projectId: fmeas.projectId,
          })
          .from(fmeaActions)
          .innerJoin(
            fmeas,
            and(
              eq(fmeaActions.fmeaId, fmeas.id),
              eq(fmeas.tenantId, actor.tenantId),
              inArray(fmeas.projectId, projectIds),
            ),
          )
          .where(eq(fmeaActions.tenantId, actor.tenantId))
      : [];
  const spcRows =
    canSpc && !empty
      ? await db
          .select({
            id: spcAlerts.id,
            status: spcAlerts.status,
            code: characteristics.code,
            name: characteristics.name,
          })
          .from(spcAlerts)
          .innerJoin(
            characteristics,
            and(
              eq(spcAlerts.characteristicId, characteristics.id),
              eq(characteristics.tenantId, actor.tenantId),
            ),
          )
          .innerJoin(
            productRevisions,
            and(
              eq(characteristics.productRevisionId, productRevisions.id),
              eq(productRevisions.tenantId, actor.tenantId),
              inArray(productRevisions.projectId, projectIds),
            ),
          )
          .where(eq(spcAlerts.tenantId, actor.tenantId))
      : [];
  const capabilities =
    canSpc && !empty
      ? await db
          .select({
            characteristicId: characteristics.id,
            code: characteristics.code,
            name: characteristics.name,
            studyId: spcCapabilityStudies.id,
            result: spcCapabilityStudies.result,
            createdAt: spcCapabilityStudies.createdAt,
          })
          .from(spcCapabilityStudies)
          .innerJoin(
            characteristics,
            and(
              eq(spcCapabilityStudies.characteristicId, characteristics.id),
              eq(characteristics.tenantId, actor.tenantId),
            ),
          )
          .innerJoin(
            productRevisions,
            and(
              eq(characteristics.productRevisionId, productRevisions.id),
              eq(productRevisions.tenantId, actor.tenantId),
              inArray(productRevisions.projectId, projectIds),
            ),
          )
          .where(eq(spcCapabilityStudies.tenantId, actor.tenantId))
          .orderBy(desc(spcCapabilityStudies.createdAt), desc(spcCapabilityStudies.id))
      : [];
  const latest = new Map<string, (typeof capabilities)[number]>();
  for (const study of capabilities) {
    if (!latest.has(study.characteristicId)) latest.set(study.characteristicId, study);
  }
  const submissions =
    canPpap && !empty
      ? await db
          .select({ status: ppapSubmissions.status })
          .from(ppapSubmissions)
          .where(
            and(
              eq(ppapSubmissions.tenantId, actor.tenantId),
              inArray(ppapSubmissions.projectId, projectIds),
            ),
          )
      : [];
  const asOf = at.toISOString().slice(0, 10);
  const openActions = fmeaRows.filter(
    (row) => row.status !== "completed" && row.status !== "cancelled",
  );
  const alertCounts = new Map<string, { code: string; name: string; count: number }>();
  for (const row of spcRows) {
    if (row.status !== "open") continue;
    const previous = alertCounts.get(row.code);
    alertCounts.set(row.code, {
      code: row.code,
      name: row.name,
      count: (previous?.count ?? 0) + 1,
    });
  }
  return {
    asOf,
    projects: projects.map(({ id, code, name, siteName }) => ({ id, code, name, siteName })),
    apqp,
    fmea: canFmea
      ? {
          open: openActions.length,
          overdue: openActions.filter((row) => row.dueDate < asOf).length,
        }
      : null,
    spc: canSpc
      ? {
          openAlerts: spcRows.filter((row) => row.status === "open").length,
          alertsByCharacteristic: [...alertCounts.values()].sort((a, b) =>
            a.code.localeCompare(b.code),
          ),
          capability: [...latest.values()]
            .map((row) => {
              const result = row.result as CapabilityResult;
              const value = result.capability?.cpk;
              return {
                code: row.code,
                name: row.name,
                cpk: typeof value === "number" && Number.isFinite(value) ? value : null,
                createdAt: row.createdAt,
              };
            })
            .sort((a, b) => a.code.localeCompare(b.code)),
        }
      : null,
    ppap: canPpap
      ? {
          total: submissions.length,
          signed: submissions.filter((row) => row.status === "psw_signed").length,
          draft: submissions.filter((row) => row.status !== "psw_signed").length,
        }
      : null,
  };
}
