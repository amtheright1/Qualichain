import {
  characteristics,
  fmeaActions,
  fmeas,
  industrialTasks,
  ppapSubmissions,
  productRevisions,
  projectDeliverables,
  spcAlerts,
  spcCapabilityStudies,
} from "@qualichain/db/schema";
import { hasPermission } from "@qualichain/domain";
import { and, asc, desc, eq, inArray, ne } from "drizzle-orm";
import { getProgramMetrics } from "./apqp-risk-services";
import { listApqpProjects } from "./apqp-services";
import { evidenceProject } from "./evidence-project";
import { assignedTaskTo } from "./industrial-work";
import type { Actor, DbExecutor } from "./services";

type CapabilityResult = { capability?: { cpk?: unknown; conclusion?: unknown } };

/** Counts only current rows from projects visible to this actor. No quality verdict is inferred. */
export async function getOperationalDashboard(db: DbExecutor, actor: Actor, at = new Date()) {
  const [projects, fmeaProjects, spcProjects, ppapProjects, planProjects, msaProjects] =
    await Promise.all([
      listApqpProjects(db, actor),
      listApqpProjects(db, actor, "fmea:read"),
      listApqpProjects(db, actor, "quality:read"),
      listApqpProjects(db, actor, "ppap:read"),
      listApqpProjects(db, actor, "control_plan:read"),
      listApqpProjects(db, actor, "msa:read"),
    ]);
  const canApqp = hasPermission(actor.role, "apqp:read") || projects.length > 0;
  const canFmea = hasPermission(actor.role, "fmea:read") || fmeaProjects.length > 0;
  const canSpc = hasPermission(actor.role, "quality:read") || spcProjects.length > 0;
  const canPpap = hasPermission(actor.role, "ppap:read") || ppapProjects.length > 0;
  const fmeaIds = fmeaProjects.map(({ id }) => id);
  const spcIds = spcProjects.map(({ id }) => id);
  const ppapIds = ppapProjects.map(({ id }) => id);
  const apqp = canApqp
    ? await getProgramMetrics(db, actor, { asOf: at.toISOString().slice(0, 10) })
    : null;

  const fmeaRows = fmeaIds.length
    ? await db
        .select({
          id: fmeaActions.id,
          status: fmeaActions.status,
          dueDate: fmeaActions.dueDate,
          projectId: fmeas.projectId,
          fmeaId: fmeas.id,
          title: fmeaActions.description,
          owner: fmeaActions.ownerUserId,
        })
        .from(fmeaActions)
        .innerJoin(
          fmeas,
          and(
            eq(fmeaActions.fmeaId, fmeas.id),
            eq(fmeas.tenantId, actor.tenantId),
            inArray(fmeas.projectId, fmeaIds),
          ),
        )
        .where(eq(fmeaActions.tenantId, actor.tenantId))
    : [];
  const spcRows = spcIds.length
    ? await db
        .select({
          id: spcAlerts.id,
          characteristicId: characteristics.id,
          projectId: productRevisions.projectId,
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
            inArray(productRevisions.projectId, spcIds),
          ),
        )
        .where(eq(spcAlerts.tenantId, actor.tenantId))
    : [];
  const capabilities = spcIds.length
    ? await db
        .select({
          characteristicId: characteristics.id,
          code: characteristics.code,
          name: characteristics.name,
          studyId: spcCapabilityStudies.id,
          projectId: evidenceProject(spcCapabilityStudies),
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
            inArray(evidenceProject(spcCapabilityStudies), spcIds),
          ),
        )
        .where(eq(spcCapabilityStudies.tenantId, actor.tenantId))
        .orderBy(desc(spcCapabilityStudies.createdAt), desc(spcCapabilityStudies.id))
    : [];
  const latest = new Map<string, (typeof capabilities)[number]>();
  for (const study of capabilities) {
    const key = `${study.projectId}/${study.characteristicId}`;
    if (!latest.has(key)) latest.set(key, study);
  }
  const submissions = ppapIds.length
    ? await db
        .select({ status: ppapSubmissions.status })
        .from(ppapSubmissions)
        .where(
          and(
            eq(ppapSubmissions.tenantId, actor.tenantId),
            inArray(ppapSubmissions.projectId, ppapIds),
          ),
        )
    : [];
  const asOf = at.toISOString().slice(0, 10);
  const openActions = fmeaRows.filter(
    (row) => row.status !== "completed" && row.status !== "cancelled",
  );
  const deliverables = projects.length
    ? await db
        .select({
          id: projectDeliverables.id,
          projectId: projectDeliverables.projectId,
          dueDate: projectDeliverables.dueDate,
          title: projectDeliverables.title,
        })
        .from(projectDeliverables)
        .where(
          and(
            eq(projectDeliverables.tenantId, actor.tenantId),
            inArray(
              projectDeliverables.projectId,
              projects.map(({ id }) => id),
            ),
            eq(projectDeliverables.ownerUserId, actor.userId),
            ne(projectDeliverables.status, "complete"),
          ),
        )
        .orderBy(asc(projectDeliverables.dueDate))
        .limit(8)
    : [];
  const ids = projects.map((p) => p.id);
  const progress = ids.length
    ? await db
        .select({
          project: projectDeliverables.projectId,
          status: projectDeliverables.status,
          due: projectDeliverables.dueDate,
        })
        .from(projectDeliverables)
        .where(
          and(
            eq(projectDeliverables.tenantId, actor.tenantId),
            inArray(projectDeliverables.projectId, ids),
          ),
        )
    : [];
  const assigned = ids.length
    ? await db
        .select()
        .from(industrialTasks)
        .where(
          and(
            eq(industrialTasks.tenantId, actor.tenantId),
            inArray(industrialTasks.projectId, ids),
            assignedTaskTo(actor.userId),
            ne(industrialTasks.status, "closed"),
            ne(industrialTasks.status, "obsolete"),
          ),
        )
        .orderBy(asc(industrialTasks.dueOn))
        .limit(8)
    : [];
  const projectLinks = new Map<string, { id: string; code: string; name: string; url: string }>();
  for (const [group, base] of [
    [projects, "/apqp/projects"],
    [fmeaProjects, "/fmea/projects"],
    [planProjects, "/control-plans/projects"],
    [msaProjects, "/msa/projects"],
    [ppapProjects, "/ppap/projects"],
    [spcProjects, "/spc"],
  ] as const) {
    for (const { id, code, name } of group) {
      if (!projectLinks.has(id))
        projectLinks.set(id, { id, code, name, url: base === "/spc" ? base : `${base}/${id}` });
    }
  }
  const alertCounts = new Map<string, { key: string; code: string; name: string; count: number }>();
  for (const row of spcRows) {
    if (row.status !== "open") continue;
    const key = `${row.projectId}/${row.characteristicId}`;
    const previous = alertCounts.get(key);
    alertCounts.set(key, {
      key,
      code: row.code,
      name: row.name,
      count: (previous?.count ?? 0) + 1,
    });
  }
  return {
    asOf,
    projects: projects.map(({ id, code, name, siteName }) => ({ id, code, name, siteName })),
    portfolio: projects.map((project) => {
      const rows = progress.filter((d) => d.project === project.id);
      const done = rows.filter((d) => d.status === "complete").length;
      return {
        id: project.id,
        done,
        total: rows.length,
        late: rows.filter((d) => d.status !== "complete" && d.due && d.due < asOf).length,
        percentage: rows.length ? Math.round((done * 100) / rows.length) : null,
      };
    }),
    projectLinks: [...projectLinks.values()],
    myWork: [
      ...assigned.map((task) => ({
        id: task.id,
        title: task.title,
        dueDate: task.dueOn,
        url: `/my-work/${task.projectId}#task-${task.id}`,
      })),
      ...deliverables.map((row) => ({ ...row, url: `/apqp/projects/${row.projectId}` })),
      ...openActions
        .filter(({ owner }) => owner === actor.userId)
        .map((row) => ({
          ...row,
          url: `/fmea/projects/${row.projectId}/${row.fmeaId}?step=6`,
        })),
    ]
      .sort((a, b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999"))
      .slice(0, 8),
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
                key: `${row.projectId}/${row.characteristicId}`,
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
