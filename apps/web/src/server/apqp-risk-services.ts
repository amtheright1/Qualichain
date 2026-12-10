import { randomUUID } from "node:crypto";
import type { ProjectRiskStatus } from "@qualichain/db/schema";
import {
  memberships,
  projectDeliverables,
  projectGateReviews,
  projectPhases,
  projectRisks,
  projects,
  projectTeamMembers,
  riskRatingBands,
  riskRatingProfiles,
  users,
} from "@qualichain/db/schema";
import { hasPermission } from "@qualichain/domain";
import type {
  CreateProjectRiskInput,
  CreateRiskRatingProfileInput,
  UpdateProjectRiskInput,
} from "@qualichain/validation";
import { and, asc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { assertProjectManage, assertProjectRead, withAudit } from "./apqp-services";
import {
  type Actor,
  assertPermission,
  type DbExecutor,
  isUniqueViolation,
  ServiceError,
} from "./services";

const RISK_STATUSES: ProjectRiskStatus[] = ["open", "mitigating", "accepted", "closed"];

export type RiskBandRow = {
  id: string;
  sequence: number;
  minScore: number;
  maxScore: number;
  label: string;
};

export type RiskRatingProfileRow = {
  id: string;
  code: string;
  name: string;
  version: number;
  scaleMin: number;
  scaleMax: number;
  isDefault: boolean;
  isDemo: boolean;
  bands: RiskBandRow[];
};

export type ProjectRiskRow = {
  id: string;
  code: string;
  title: string;
  description: string | null;
  category: string | null;
  probability: number;
  severity: number;
  score: number;
  bandLabel: string | null;
  status: ProjectRiskStatus;
  ownerUserId: string | null;
  ownerName: string | null;
  dueDate: string | null;
  mitigationPlan: string | null;
  profileId: string;
  profileName: string;
  updatedAt: Date;
};

export type ProgramMetrics = {
  asOf: string;
  projectsTotal: number;
  projectsActive: number;
  phasesTotal: number;
  phasesComplete: number;
  deliverablesTotal: number;
  deliverablesComplete: number;
  deliverablesOverdue: number;
  gateStops: number;
  risksTotal: number;
  risksOpen: number;
  risksOverdue: number;
  averageOpenRiskScore: number | null;
  risksByStatus: Record<ProjectRiskStatus, number>;
};

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

async function loadBands(
  db: DbExecutor,
  actor: Actor,
  profileIds: string[],
): Promise<Map<string, RiskBandRow[]>> {
  const map = new Map<string, RiskBandRow[]>();
  if (profileIds.length === 0) {
    return map;
  }
  const rows = await db
    .select({
      id: riskRatingBands.id,
      profileId: riskRatingBands.profileId,
      sequence: riskRatingBands.sequence,
      minScore: riskRatingBands.minScore,
      maxScore: riskRatingBands.maxScore,
      label: riskRatingBands.label,
    })
    .from(riskRatingBands)
    .where(
      and(
        eq(riskRatingBands.tenantId, actor.tenantId),
        inArray(riskRatingBands.profileId, profileIds),
      ),
    )
    .orderBy(asc(riskRatingBands.sequence));
  for (const row of rows) {
    const bands = map.get(row.profileId) ?? [];
    bands.push(row);
    map.set(row.profileId, bands);
  }
  return map;
}

export function bandLabelForScore(bands: RiskBandRow[], score: number): string | null {
  const band = bands.find((item) => score >= item.minScore && score <= item.maxScore);
  return band?.label ?? null;
}

export async function listRiskRatingProfiles(
  db: DbExecutor,
  actor: Actor,
): Promise<RiskRatingProfileRow[]> {
  assertPermission(actor, "apqp:read");
  const profiles = await db
    .select({
      id: riskRatingProfiles.id,
      code: riskRatingProfiles.code,
      name: riskRatingProfiles.name,
      version: riskRatingProfiles.version,
      scaleMin: riskRatingProfiles.scaleMin,
      scaleMax: riskRatingProfiles.scaleMax,
      isDefault: riskRatingProfiles.isDefault,
      isDemo: riskRatingProfiles.isDemo,
    })
    .from(riskRatingProfiles)
    .where(eq(riskRatingProfiles.tenantId, actor.tenantId))
    .orderBy(
      asc(riskRatingProfiles.name),
      asc(riskRatingProfiles.version),
      asc(riskRatingProfiles.code),
    );
  const bands = await loadBands(
    db,
    actor,
    profiles.map((profile) => profile.id),
  );
  return profiles.map((profile) => ({
    ...profile,
    bands: bands.get(profile.id) ?? [],
  }));
}

function validateBands(
  bands: Array<{ sequence: number; minScore: number; maxScore: number; label: string }>,
  scaleMax: number,
): void {
  const maxScore = scaleMax * scaleMax;
  const sorted = [...bands].sort((a, b) => a.minScore - b.minScore);
  let previousMax = -1;
  for (const band of sorted) {
    if (band.minScore > band.maxScore || band.maxScore > maxScore) {
      throw new ServiceError("risk_bands_invalid", 400);
    }
    if (band.minScore <= previousMax) {
      throw new ServiceError("risk_bands_overlap", 400);
    }
    previousMax = band.maxScore;
  }
  if (bands.length > 0 && sorted[0] && sorted[0].minScore !== 0) {
    throw new ServiceError("risk_bands_incomplete", 400);
  }
}

export async function createRiskRatingProfile(
  db: DbExecutor,
  actor: Actor,
  input: CreateRiskRatingProfileInput,
): Promise<{ id: string }> {
  assertPermission(actor, "apqp:manage");
  if (actor.role !== "admin_client") {
    throw new ServiceError("forbidden", 403);
  }
  if (input.scaleMin >= input.scaleMax) {
    throw new ServiceError("risk_scale_invalid", 400);
  }
  validateBands(input.bands, input.scaleMax);
  const id = randomUUID();
  try {
    await withAudit(
      db,
      async (tx) => {
        await tx.insert(riskRatingProfiles).values({
          id,
          tenantId: actor.tenantId,
          code: input.code,
          name: input.name,
          version: input.version,
          scaleMin: input.scaleMin,
          scaleMax: input.scaleMax,
          isDefault: false,
          isDemo: false,
        });
        if (input.bands.length > 0) {
          await tx.insert(riskRatingBands).values(
            input.bands.map((band) => ({
              id: randomUUID(),
              tenantId: actor.tenantId,
              profileId: id,
              sequence: band.sequence,
              minScore: band.minScore,
              maxScore: band.maxScore,
              label: band.label,
            })),
          );
        }
      },
      {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        action: "apqp.risk_profile.created",
        entityType: "risk_rating_profile",
        entityId: id,
        metadata: {
          code: input.code,
          version: input.version,
          scaleMin: input.scaleMin,
          scaleMax: input.scaleMax,
          bandCount: input.bands.length,
        },
      },
    );
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new ServiceError("risk_profile_duplicate", 409);
    }
    throw error;
  }
  return { id };
}

async function getRiskProfile(
  db: DbExecutor,
  actor: Actor,
  profileId: string,
): Promise<{ id: string; scaleMin: number; scaleMax: number }> {
  const [profile] = await db
    .select({
      id: riskRatingProfiles.id,
      scaleMin: riskRatingProfiles.scaleMin,
      scaleMax: riskRatingProfiles.scaleMax,
    })
    .from(riskRatingProfiles)
    .where(
      and(eq(riskRatingProfiles.id, profileId), eq(riskRatingProfiles.tenantId, actor.tenantId)),
    )
    .limit(1);
  if (!profile) {
    throw new ServiceError("invalid_risk_profile", 400);
  }
  return profile;
}

async function assertRiskOwner(
  db: DbExecutor,
  actor: Actor,
  projectId: string,
  ownerUserId: string,
): Promise<void> {
  const [membership] = await db
    .select({ id: memberships.id })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .innerJoin(
      projectTeamMembers,
      and(
        eq(projectTeamMembers.membershipId, memberships.id),
        eq(projectTeamMembers.projectId, projectId),
        eq(projectTeamMembers.tenantId, actor.tenantId),
      ),
    )
    .where(
      and(
        eq(memberships.tenantId, actor.tenantId),
        eq(memberships.userId, ownerUserId),
        eq(users.isActive, true),
      ),
    )
    .limit(1);
  if (!membership) {
    throw new ServiceError("invalid_risk_owner", 400);
  }
}

export async function listProjectRisks(
  db: DbExecutor,
  actor: Actor,
  projectId: string,
): Promise<ProjectRiskRow[]> {
  await assertProjectRead(db, actor, projectId);
  const rows = await db
    .select({
      id: projectRisks.id,
      code: projectRisks.code,
      title: projectRisks.title,
      description: projectRisks.description,
      category: projectRisks.category,
      probability: projectRisks.probability,
      severity: projectRisks.severity,
      status: projectRisks.status,
      ownerUserId: projectRisks.ownerUserId,
      ownerName: users.displayName,
      dueDate: projectRisks.dueDate,
      mitigationPlan: projectRisks.mitigationPlan,
      profileId: projectRisks.profileId,
      profileName: riskRatingProfiles.name,
      updatedAt: projectRisks.updatedAt,
    })
    .from(projectRisks)
    .innerJoin(riskRatingProfiles, eq(riskRatingProfiles.id, projectRisks.profileId))
    .leftJoin(users, eq(users.id, projectRisks.ownerUserId))
    .where(and(eq(projectRisks.tenantId, actor.tenantId), eq(projectRisks.projectId, projectId)))
    .orderBy(asc(projectRisks.code));
  const bands = await loadBands(db, actor, [...new Set(rows.map((row) => row.profileId))]);
  return rows.map((row) => {
    const score = row.probability * row.severity;
    return {
      ...row,
      score,
      bandLabel: bandLabelForScore(bands.get(row.profileId) ?? [], score),
    };
  });
}

export async function createProjectRisk(
  db: DbExecutor,
  actor: Actor,
  input: CreateProjectRiskInput,
): Promise<{ id: string }> {
  const project = await assertProjectManage(db, actor, input.projectId);
  const profile = await getRiskProfile(db, actor, input.profileId);
  if (
    input.probability < profile.scaleMin ||
    input.probability > profile.scaleMax ||
    input.severity < profile.scaleMin ||
    input.severity > profile.scaleMax
  ) {
    throw new ServiceError("invalid_risk_score", 400);
  }
  if (!input.ownerUserId) {
    throw new ServiceError("risk_owner_required", 400);
  }
  if (!input.dueDate) {
    throw new ServiceError("risk_due_date_required", 400);
  }
  await assertRiskOwner(db, actor, project.id, input.ownerUserId);
  const id = randomUUID();
  try {
    await withAudit(
      db,
      async (tx) => {
        await tx.insert(projectRisks).values({
          id,
          tenantId: actor.tenantId,
          projectId: project.id,
          profileId: profile.id,
          code: input.code,
          title: input.title,
          description: input.description,
          category: input.category,
          probability: input.probability,
          severity: input.severity,
          status: "open",
          ownerUserId: input.ownerUserId,
          dueDate: input.dueDate,
          mitigationPlan: input.mitigationPlan,
          createdByUserId: actor.userId,
        });
      },
      {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        action: "apqp.risk.created",
        entityType: "project_risk",
        entityId: id,
        metadata: {
          projectId: project.id,
          code: input.code,
          score: input.probability * input.severity,
          profileId: profile.id,
        },
      },
    );
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new ServiceError("risk_duplicate", 409);
    }
    throw error;
  }
  return { id };
}

export async function updateProjectRisk(
  db: DbExecutor,
  actor: Actor,
  input: UpdateProjectRiskInput,
): Promise<void> {
  const project = await assertProjectManage(db, actor, input.projectId);
  const [existing] = await db
    .select({
      id: projectRisks.id,
      profileId: projectRisks.profileId,
      status: projectRisks.status,
      probability: projectRisks.probability,
      severity: projectRisks.severity,
      updatedAt: projectRisks.updatedAt,
    })
    .from(projectRisks)
    .where(
      and(
        eq(projectRisks.id, input.riskId),
        eq(projectRisks.tenantId, actor.tenantId),
        eq(projectRisks.projectId, project.id),
      ),
    )
    .limit(1);
  if (!existing) {
    throw new ServiceError("invalid_risk", 404);
  }
  const profile = await getRiskProfile(db, actor, existing.profileId);
  if (
    input.probability < profile.scaleMin ||
    input.probability > profile.scaleMax ||
    input.severity < profile.scaleMin ||
    input.severity > profile.scaleMax
  ) {
    throw new ServiceError("invalid_risk_score", 400);
  }
  if (!input.ownerUserId) {
    throw new ServiceError("risk_owner_required", 400);
  }
  if (!input.dueDate) {
    throw new ServiceError("risk_due_date_required", 400);
  }
  await assertRiskOwner(db, actor, project.id, input.ownerUserId);
  await withAudit(
    db,
    async (tx) => {
      await tx
        .update(projectRisks)
        .set({
          title: input.title,
          description: input.description,
          category: input.category,
          probability: input.probability,
          severity: input.severity,
          status: input.status,
          ownerUserId: input.ownerUserId,
          dueDate: input.dueDate,
          mitigationPlan: input.mitigationPlan,
          updatedAt: new Date(),
        })
        .where(and(eq(projectRisks.id, existing.id), eq(projectRisks.tenantId, actor.tenantId)));
    },
    {
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      action: "apqp.risk.updated",
      entityType: "project_risk",
      entityId: existing.id,
      metadata: {
        projectId: project.id,
        comment: input.comment,
        fromStatus: existing.status,
        toStatus: input.status,
        previousScore: existing.probability * existing.severity,
        score: input.probability * input.severity,
      },
    },
  );
}

async function accessibleProjectIds(db: DbExecutor, actor: Actor): Promise<string[]> {
  const isTenantAdmin = actor.role === "admin_client" && actor.siteId === null;
  const rows = await db
    .select({ id: projects.id })
    .from(projects)
    .where(
      and(
        eq(projects.tenantId, actor.tenantId),
        ...(actor.siteId ? [eq(projects.siteId, actor.siteId)] : []),
        ...(isTenantAdmin
          ? []
          : [
              or(
                sql`EXISTS (
                  SELECT 1 FROM project_team_members ptm
                  INNER JOIN memberships m ON m.id = ptm.membership_id
                  WHERE ptm.project_id = projects.id
                    AND ptm.tenant_id = ${actor.tenantId}
                    AND m.user_id = ${actor.userId}
                    AND m.tenant_id = ${actor.tenantId}
                    AND (m.site_id IS NULL OR m.site_id = projects.site_id)
                )`,
                ...(hasPermission(actor.role, "apqp:manage")
                  ? [isNull(projects.apqpTemplateId)]
                  : []),
              ) ?? sql`false`,
            ]),
      ),
    );
  return rows.map((row) => row.id);
}

export async function getProgramMetrics(
  db: DbExecutor,
  actor: Actor,
  options: { asOf?: string } = {},
): Promise<ProgramMetrics> {
  assertPermission(actor, "apqp:read");
  const asOf = options.asOf ?? todayIsoDate();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(asOf)) {
    throw new ServiceError("apqp_invalid_date", 400);
  }
  const projectIds = await accessibleProjectIds(db, actor);
  const emptyMetrics: ProgramMetrics = {
    asOf,
    projectsTotal: 0,
    projectsActive: 0,
    phasesTotal: 0,
    phasesComplete: 0,
    deliverablesTotal: 0,
    deliverablesComplete: 0,
    deliverablesOverdue: 0,
    gateStops: 0,
    risksTotal: 0,
    risksOpen: 0,
    risksOverdue: 0,
    averageOpenRiskScore: null,
    risksByStatus: { open: 0, mitigating: 0, accepted: 0, closed: 0 },
  };
  if (projectIds.length === 0) {
    return emptyMetrics;
  }

  const projectRows = await db
    .select({ id: projects.id, status: projects.status })
    .from(projects)
    .where(and(eq(projects.tenantId, actor.tenantId), inArray(projects.id, projectIds)));
  const phaseRows = await db
    .select({ status: projectPhases.status })
    .from(projectPhases)
    .where(
      and(eq(projectPhases.tenantId, actor.tenantId), inArray(projectPhases.projectId, projectIds)),
    );
  const deliverableRows = await db
    .select({ status: projectDeliverables.status, dueDate: projectDeliverables.dueDate })
    .from(projectDeliverables)
    .where(
      and(
        eq(projectDeliverables.tenantId, actor.tenantId),
        inArray(projectDeliverables.projectId, projectIds),
      ),
    );
  const stopRows = await db
    .select({ id: projectGateReviews.id })
    .from(projectGateReviews)
    .where(
      and(
        eq(projectGateReviews.tenantId, actor.tenantId),
        inArray(projectGateReviews.projectId, projectIds),
        eq(projectGateReviews.decision, "stop"),
      ),
    );
  const riskRows = await db
    .select({
      status: projectRisks.status,
      dueDate: projectRisks.dueDate,
      probability: projectRisks.probability,
      severity: projectRisks.severity,
    })
    .from(projectRisks)
    .where(
      and(eq(projectRisks.tenantId, actor.tenantId), inArray(projectRisks.projectId, projectIds)),
    );

  const risksByStatus: Record<ProjectRiskStatus, number> = {
    open: 0,
    mitigating: 0,
    accepted: 0,
    closed: 0,
  };
  let openScoreTotal = 0;
  let openRiskCount = 0;
  let risksOverdue = 0;
  for (const risk of riskRows) {
    risksByStatus[risk.status] += 1;
    if (risk.dueDate && risk.dueDate < asOf && risk.status !== "closed") {
      risksOverdue += 1;
    }
    if (risk.status !== "closed") {
      openScoreTotal += risk.probability * risk.severity;
      openRiskCount += 1;
    }
  }

  return {
    ...emptyMetrics,
    projectsTotal: projectRows.length,
    projectsActive: projectRows.filter((row) => row.status === "active").length,
    phasesTotal: phaseRows.length,
    phasesComplete: phaseRows.filter((row) => row.status === "complete").length,
    deliverablesTotal: deliverableRows.length,
    deliverablesComplete: deliverableRows.filter((row) => row.status === "complete").length,
    deliverablesOverdue: deliverableRows.filter(
      (row) => row.dueDate !== null && row.dueDate < asOf && row.status !== "complete",
    ).length,
    gateStops: stopRows.length,
    risksTotal: riskRows.length,
    risksOpen: risksByStatus.open + risksByStatus.mitigating,
    risksOverdue,
    averageOpenRiskScore: openRiskCount > 0 ? openScoreTotal / openRiskCount : null,
    risksByStatus,
  };
}

export function riskStatuses(): ProjectRiskStatus[] {
  return RISK_STATUSES;
}
