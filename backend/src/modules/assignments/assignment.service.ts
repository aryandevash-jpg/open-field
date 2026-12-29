import {
  AssignmentStatus,
  CollaborationStatus,
  MembershipStatus,
  ParticipationStatus,
  Prisma,
  ReportStatus,
  type Assignment,
} from "../../generated/prisma/client.js";
import { prisma } from "../../lib/prisma.js";
import { pushReportChanged, transaction } from "../../lib/realtime.js";
import { notify, organizationUserIds } from "../notifications/notification.service.js";
import { notifyReportFollowers } from "../reports/followers.js";
import { resolveMedia } from "../reports/media.js";
import type { MediaInput } from "../reports/report.schema.js";
import {
  coordinators,
  getActiveMembership,
  requireOrganizationCoordinator,
} from "../organizations/organization.service.js";

// Assignment lifecycle (design doc §6.4-6.5, §7.2):
//
//   claim ──▶ CLAIMED ──start──▶ IN_PROGRESS ──complete──▶ COMPLETED
//               │ (deadline missed) ─▶ EXPIRED
//               ├──────── cancel ─────────┴──────────────▶ CANCELLED
//               └──────── transfer ───────┴──────────────▶ TRANSFERRED (+ new CLAIMED)
//
// "At most one active assignment per report" is enforced by the partial
// unique index "Assignment_one_active_per_report" (endedAt IS NULL).
//
// A CLAIMED assignment past its start deadline is expired by the maintenance
// job (runClaimMaintenance, every few minutes) and also lazily, right before
// anything that depends on it (claim, start), so correctness never waits on
// the job.

export const CLAIM_START_WINDOW_HOURS = 24;

const startDeadline = () => new Date(Date.now() + CLAIM_START_WINDOW_HOURS * 60 * 60 * 1000);

const expireOverdueClaims = (where: { reportId: string } | { id: string }, db: Prisma.TransactionClient = prisma) =>
  db.assignment.updateMany({
    where: { ...where, status: AssignmentStatus.CLAIMED, startDeadlineAt: { lt: new Date() } },
    data: { status: AssignmentStatus.EXPIRED, endedAt: new Date() },
  });

// Team capacity: maxActiveAssignments (null = unlimited). The team row is
// locked first, so concurrent claims for the same team serialize and cannot
// both pass the count. "Active" means the assignment has no endedAt (the
// schema ties active statuses to a null endedAt).
const assertTeamCapacity = async (tx: Prisma.TransactionClient, teamId: string) => {
  const [team] = await tx.$queryRaw<{ maxActiveAssignments: number | null }[]>`
    SELECT "maxActiveAssignments" FROM "Team" WHERE "id" = ${teamId} FOR UPDATE
  `;
  if (!team) throw new Error("TEAM_NOT_AVAILABLE");
  if (team.maxActiveAssignments === null) return;
  const active = await tx.assignment.count({ where: { teamId, endedAt: null } });
  if (active >= team.maxActiveAssignments) throw new Error("TEAM_CAPACITY_EXCEEDED");
};

// ------------------------------------
// Claim
// ------------------------------------

// Can this organization take on the report? Event reports: the host or an
// APPROVED participant. Independent reports: an opportunity was offered.
const canOrganizationClaim = async (
  db: Prisma.TransactionClient,
  organizationId: string,
  report: { id: string; eventId: string | null }
) => {
  if (report.eventId) {
    const count = await db.event.count({
      where: {
        id: report.eventId,
        OR: [
          { hostOrganizationId: organizationId },
          { participations: { some: { organizationId, status: ParticipationStatus.APPROVED } } },
        ],
      },
    });
    return count > 0;
  }
  return (await db.reportOpportunity.count({ where: { reportId: report.id, organizationId } })) > 0;
};

export const claimReport = async (userId: string, reportId: string, teamId: string) => {
  const team = await prisma.team.findUnique({ where: { id: teamId }, select: { organizationId: true, isActive: true } });
  if (!team || !team.isActive) throw new Error("TEAM_NOT_AVAILABLE");
  await requireOrganizationCoordinator(userId, team.organizationId);

  try {
    return await transaction(async (tx) => {
      // Lock the report so a concurrent verifier action or claim waits.
      const [report] = await tx.$queryRaw<
        { id: string; status: ReportStatus; eventId: string | null; title: string; submittedByUserId: string | null; guestEmail: string | null }[]
      >`
        SELECT "id", "status", "eventId", "title", "submittedByUserId", "guestEmail" FROM "Report" WHERE "id" = ${reportId} FOR UPDATE
      `;
      if (!report || !(await canOrganizationClaim(tx, team.organizationId, report))) {
        throw new Error("REPORT_NOT_FOUND");
      }
      if (report.status !== ReportStatus.VERIFIED) throw new Error("REPORT_NOT_CLAIMABLE");

      await expireOverdueClaims({ reportId }, tx);
      await assertTeamCapacity(tx, teamId);
      const assignment = await tx.assignment.create({
        data: {
          reportId,
          organizationId: team.organizationId,
          teamId,
          claimedByUserId: userId,
          startDeadlineAt: startDeadline(),
        },
      });
      await notifyReportFollowers(
        tx,
        { id: reportId, submittedByUserId: report.submittedByUserId, guestEmail: report.guestEmail },
        {
          type: "REPORT_CLAIMED",
          forSubmitter: `A team is taking on your report "${report.title}"`,
          forFollowers: `A team is taking on "${report.title}"`,
        },
        userId
      );
      pushReportChanged(reportId);
      return assignment;
    });
  } catch (error) {
    // The partial unique index rejected a second active assignment.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new Error("REPORT_ALREADY_CLAIMED", { cause: error });
    }
    throw error;
  }
};

// ------------------------------------
// Working on an assignment
// ------------------------------------

// The organization's coordinators (owner/admin/coordinator), members of
// the assigned team, and members of organizations with an ACCEPTED
// collaboration on this assignment may work on it. Users outside the
// organization get 404.
const loadForWorker = async (userId: string, assignmentId: string) => {
  const assignment = await prisma.assignment.findUnique({ where: { id: assignmentId } });
  if (!assignment) throw new Error("ASSIGNMENT_NOT_FOUND");
  const membership = await getActiveMembership(userId, assignment.organizationId);
  if (membership && coordinators.includes(membership.role)) return assignment;

  if (membership) {
    const onTeam = await prisma.teamMembership.count({
      where: { teamId: assignment.teamId, membershipId: membership.id },
    });
    if (onTeam > 0) return assignment;
  }

  // Collaborators of an accepted collaboration on this assignment may work.
  const collaborationOrgIds = (
    await prisma.assignmentCollaboration.findMany({
      where: { assignmentId, status: CollaborationStatus.ACCEPTED },
      select: { organizationId: true },
    })
  ).map((collaboration) => collaboration.organizationId);
  if (collaborationOrgIds.length > 0) {
    const membership = await prisma.organizationMembership.findFirst({
      where: { userId, organizationId: { in: collaborationOrgIds }, status: MembershipStatus.ACTIVE },
    });
    if (membership) return assignment;
  }

  // No relation at all.
  if (!membership) throw new Error("ASSIGNMENT_NOT_FOUND");
  throw new Error("FORBIDDEN");
};

// Explains why a guarded update matched no row.
const transitionError = async (assignmentId: string) => {
  const current = await prisma.assignment.findUniqueOrThrow({ where: { id: assignmentId }, select: { status: true } });
  return new Error(current.status === AssignmentStatus.EXPIRED ? "ASSIGNMENT_EXPIRED" : "ASSIGNMENT_INVALID_TRANSITION");
};

export const startAssignment = async (userId: string, assignmentId: string): Promise<Assignment> => {
  const assignment = await loadForWorker(userId, assignmentId);
  await expireOverdueClaims({ id: assignmentId });

  const { count } = await prisma.assignment.updateMany({
    where: { id: assignmentId, status: AssignmentStatus.CLAIMED },
    data: { status: AssignmentStatus.IN_PROGRESS, startedAt: new Date() },
  });
  if (count === 0) throw await transitionError(assignmentId);
  pushReportChanged(assignment.reportId);
  return prisma.assignment.findUniqueOrThrow({ where: { id: assignmentId } });
};

// Ends the assignment and moves the report to RESOLUTION_PENDING in one
// transaction; a verifier then resolves it or returns it to VERIFIED.
export const completeAssignment = async (
  userId: string,
  assignmentId: string,
  evidence: { note?: string; media: MediaInput[] }
): Promise<Assignment> => {
  const assignment = await loadForWorker(userId, assignmentId);
  const media = await resolveMedia(userId, evidence.media);
  const now = new Date();

  await transaction(async (tx) => {
    const { count } = await tx.assignment.updateMany({
      where: { id: assignmentId, status: AssignmentStatus.IN_PROGRESS },
      data: { status: AssignmentStatus.COMPLETED, completedAt: now, endedAt: now, completionNote: evidence.note },
    });
    if (count === 0) throw new Error("ASSIGNMENT_INVALID_TRANSITION");

    const { count: reportCount } = await tx.report.updateMany({
      where: { id: assignment.reportId, status: ReportStatus.VERIFIED },
      data: { status: ReportStatus.RESOLUTION_PENDING, version: { increment: 1 } },
    });
    if (reportCount === 0) throw new Error("REPORT_INVALID_TRANSITION");
    const report = await tx.report.findUniqueOrThrow({
      where: { id: assignment.reportId },
      select: { id: true, title: true, submittedByUserId: true, guestEmail: true },
    });
    await notifyReportFollowers(
      tx,
      report,
      {
        type: "REPORT_WORK_COMPLETED",
        forSubmitter: `The team finished work on your report "${report.title}"; a reviewer will confirm it`,
        forFollowers: `The team finished work on "${report.title}"`,
      },
      userId
    );

    await tx.reportHistory.create({
      data: {
        reportId: assignment.reportId,
        actorUserId: userId,
        action: "ASSIGNMENT_COMPLETED",
        fromStatus: ReportStatus.VERIFIED,
        toStatus: ReportStatus.RESOLUTION_PENDING,
        reason: evidence.note,
      },
    });
    if (media.length > 0) {
      await tx.reportMedia.createMany({ data: media.map((item) => ({ ...item, reportId: assignment.reportId })) });
    }
    pushReportChanged(assignment.reportId);
  });

  return prisma.assignment.findUniqueOrThrow({ where: { id: assignmentId } });
};

// Coordinators only. The report stays VERIFIED, so it can be claimed again.
export const cancelAssignment = async (userId: string, assignmentId: string): Promise<Assignment> => {
  const assignment = await prisma.assignment.findUnique({ where: { id: assignmentId } });
  if (!assignment || !(await getActiveMembership(userId, assignment.organizationId))) {
    throw new Error("ASSIGNMENT_NOT_FOUND");
  }
  await requireOrganizationCoordinator(userId, assignment.organizationId);

  const { count } = await prisma.assignment.updateMany({
    where: { id: assignmentId, status: { in: [AssignmentStatus.CLAIMED, AssignmentStatus.IN_PROGRESS] } },
    data: { status: AssignmentStatus.CANCELLED, endedAt: new Date() },
  });
  if (count === 0) throw await transitionError(assignmentId);
  pushReportChanged(assignment.reportId);
  return prisma.assignment.findUniqueOrThrow({ where: { id: assignmentId } });
};

// ------------------------------------
// Transfer (design doc §6.6)
// ------------------------------------
//
// One transaction: lock the report, end the active assignment as TRANSFERRED,
// revoke its collaborations, and create a new CLAIMED assignment for the
// replacement team pointing back via supersedesAssignmentId. The replacement
// team may be in another organization, as long as that organization could
// claim the report itself.
export const transferAssignment = async (userId: string, assignmentId: string, newTeamId: string) => {
  const assignment = await prisma.assignment.findUnique({ where: { id: assignmentId } });
  if (!assignment || !(await getActiveMembership(userId, assignment.organizationId))) {
    throw new Error("ASSIGNMENT_NOT_FOUND");
  }
  await requireOrganizationCoordinator(userId, assignment.organizationId);

  const newTeam = await prisma.team.findUnique({ where: { id: newTeamId }, select: { organizationId: true, isActive: true } });
  if (!newTeam || !newTeam.isActive) throw new Error("TEAM_NOT_AVAILABLE");
  if (newTeamId === assignment.teamId) throw new Error("TRANSFER_SAME_TEAM");

  await expireOverdueClaims({ id: assignmentId });

  try {
    return await transaction(async (tx) => {
      const [report] = await tx.$queryRaw<{ id: string; eventId: string | null }[]>`
        SELECT "id", "eventId" FROM "Report" WHERE "id" = ${assignment.reportId} FOR UPDATE
      `;
      if (!report) throw new Error("REPORT_NOT_FOUND");
      if (!(await canOrganizationClaim(tx, newTeam.organizationId, report))) throw new Error("TEAM_NOT_ELIGIBLE");
      await assertTeamCapacity(tx, newTeamId);

      const now = new Date();
      const { count } = await tx.assignment.updateMany({
        where: { id: assignmentId, status: { in: [AssignmentStatus.CLAIMED, AssignmentStatus.IN_PROGRESS] } },
        data: { status: AssignmentStatus.TRANSFERRED, endedAt: now },
      });
      if (count === 0) throw new Error("ASSIGNMENT_INVALID_TRANSITION");

      await tx.assignmentCollaboration.updateMany({
        where: { assignmentId, status: { in: [CollaborationStatus.INVITED, CollaborationStatus.ACCEPTED] } },
        data: { status: CollaborationStatus.REVOKED },
      });

      pushReportChanged(assignment.reportId);
      return tx.assignment.create({
        data: {
          reportId: assignment.reportId,
          organizationId: newTeam.organizationId,
          teamId: newTeamId,
          claimedByUserId: userId,
          startDeadlineAt: startDeadline(),
          supersedesAssignmentId: assignmentId,
        },
      });
    });
  } catch (error) {
    if (error instanceof Error && error.message === "ASSIGNMENT_INVALID_TRANSITION") throw await transitionError(assignmentId);
    throw error;
  }
};

export const listReportAssignments = (reportId: string) =>
  prisma.assignment.findMany({
    where: { reportId },
    include: {
      team: { select: { id: true, name: true } },
      organization: { select: { id: true, name: true } },
      collaborations: {
        include: {
          organization: { select: { id: true, name: true } },
          teams: { include: { team: { select: { id: true, name: true } } } },
        },
      },
    },
    orderBy: { createdAt: "asc" },
  });


// Active and recent assignments of one organization, for its work board.
export const listOrganizationAssignments = (organizationId: string) =>
  prisma.assignment.findMany({
    where: { organizationId },
    include: {
      team: { select: { id: true, name: true } },
      report: { select: { id: true, title: true, status: true } },
    },
    orderBy: [{ endedAt: { sort: "desc", nulls: "first" } }, { createdAt: "desc" }],
    take: 100,
  });

// ------------------------------------
// Maintenance job (src/lib/jobs.ts runs this every few minutes)
// ------------------------------------
//
// 1. Expires CLAIMED assignments past their start deadline and tells the
//    organization's coordinators that the report is free again.
// 2. Reminds the team and coordinators once, CLAIM_REMINDER_HOURS before the
//    deadline. `reminderSentAt` is set in the same UPDATE that selects the
//    rows, so two workers never send the same reminder twice.

export const CLAIM_REMINDER_HOURS = 4;

type MaintainedAssignment = { id: string; reportId: string; organizationId: string; teamId: string; startDeadlineAt: Date };

const teamUserIds = async (tx: Prisma.TransactionClient, teamId: string) =>
  (
    await tx.teamMembership.findMany({
      where: { teamId, organizationMembership: { status: MembershipStatus.ACTIVE } },
      select: { organizationMembership: { select: { userId: true } } },
    })
  ).map((member) => member.organizationMembership.userId);

const reportTitleOf = async (tx: Prisma.TransactionClient, reportId: string) =>
  (await tx.report.findUniqueOrThrow({ where: { id: reportId }, select: { title: true } })).title;

export const runClaimMaintenance = async () => {
  const expired = await transaction(async (tx) => {
    const rows = await tx.$queryRaw<MaintainedAssignment[]>`
      UPDATE "Assignment" SET "status" = 'EXPIRED', "endedAt" = now(), "updatedAt" = now()
      WHERE "status" = 'CLAIMED' AND "startDeadlineAt" < now()
      RETURNING "id", "reportId", "organizationId", "teamId", "startDeadlineAt"
    `;
    for (const row of rows) {
      await notify(tx, await organizationUserIds(tx, [row.organizationId]), {
        type: "ASSIGNMENT_EXPIRED",
        title: `Your claim on "${await reportTitleOf(tx, row.reportId)}" expired before work started; the report is open again`,
        reportId: row.reportId,
      });
      pushReportChanged(row.reportId);
    }
    return rows.length;
  });

  const reminded = await transaction(async (tx) => {
    const rows = await tx.$queryRaw<MaintainedAssignment[]>`
      UPDATE "Assignment" SET "reminderSentAt" = now(), "updatedAt" = now()
      WHERE "status" = 'CLAIMED' AND "reminderSentAt" IS NULL
        AND "startDeadlineAt" >= now()
        AND "startDeadlineAt" < now() + make_interval(hours => ${CLAIM_REMINDER_HOURS})
      RETURNING "id", "reportId", "organizationId", "teamId", "startDeadlineAt"
    `;
    for (const row of rows) {
      const recipients = [...(await teamUserIds(tx, row.teamId)), ...(await organizationUserIds(tx, [row.organizationId]))];
      await notify(tx, recipients, {
        type: "ASSIGNMENT_START_REMINDER",
        title: `Start work on "${await reportTitleOf(tx, row.reportId)}" before ${row.startDeadlineAt.toISOString().slice(11, 16)} UTC or the claim expires`,
        reportId: row.reportId,
      });
    }
    return rows.length;
  });

  return { expired, reminded };
};
