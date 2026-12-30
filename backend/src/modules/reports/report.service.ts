import { createHash, randomBytes, randomUUID } from "node:crypto";
import {
  CollaborationStatus,
  EventStatus,
  MembershipStatus,
  OpportunityStatus,
  Prisma,
  ReportStatus,
  type Report,
} from "../../generated/prisma/client.js";
import { decodeCursor, page } from "../../lib/cursor.js";
import { sendMail } from "../../lib/mailer.js";
import { env } from "../../config/env.js";
import { prisma } from "../../lib/prisma.js";
import { afterCommit, pushReportChanged, transaction } from "../../lib/realtime.js";
import { GUEST_UPLOAD_OWNER } from "../../lib/storage.js";
import { notifyReportFollowers } from "./followers.js";
import { presentMedia, resolveMedia } from "./media.js";
import type { MediaInput } from "./report.schema.js";
import { canViewEventReports } from "../events/event.service.js";
import { notify, organizationUserIds } from "../notifications/notification.service.js";
import { findOrganizationsServing } from "../organizations/organization.service.js";

const GUEST_TOKEN_TTL_HOURS = 24;
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

// Emails the managers of the organizations matched by a verified
// independent report (they were just offered the report). Like the report
// update emails: sent after commit, only to verified addresses of users
// who did not turn emails off.
const emailMatchedOrganizations = async (organizationIds: string[], reportId: string, title: string) => {
  if (organizationIds.length === 0) return;
  const userIds = await organizationUserIds(prisma, organizationIds);
  const users = await prisma.user.findMany({
    where: { id: { in: userIds }, emailVerifiedAt: { not: null }, emailNotifications: true },
    select: { email: true },
  });
  if (users.length === 0) return;
  afterCommit(() => {
    void Promise.all(
      users.map((user) =>
        sendMail({
          to: user.email,
          subject: `A new report near your area: ${title}`,
          text: [
            `A new report was verified and is now offered to your organization area: ${title}`,
            "",
            `See the report: ${env.APP_URL}/reports/${reportId}`,
            "",
            `You get these emails because your organization was matched by the report. Turn them off in your account settings: ${env.APP_URL}/settings`,
          ].join("\n"),
        })
      )
    );
  });
};

// `location` is geography(Point, 4326), which Prisma cannot read or write, so
// inserts and reads of full reports are raw SQL. Status updates and child
// tables (media, history) use the normal client inside the same transaction.

export type ReportView = Omit<Report, "guestEmail"> & { location: { lat: number; lng: number } };

export const REPORT_COLUMNS = Prisma.sql`
  r."id", r."title", r."description", r."categoryId", r."eventId", r."submittedByUserId", r."guestName",
  r."status", r."version", r."duplicateOfReportId", r."createdAt", r."updatedAt",
  json_build_object('lat', ST_Y(r."location"::geometry), 'lng', ST_X(r."location"::geometry)) AS "location"
`;

const findReport = async (reportId: string) => {
  const rows = await prisma.$queryRaw<ReportView[]>`
    SELECT ${REPORT_COLUMNS} FROM "Report" r WHERE r."id" = ${reportId}
  `;
  return rows[0];
};

// ------------------------------------
// Submission (design doc §6.1)
// ------------------------------------

export const createReport = async (
  userId: string,
  data: {
    title: string;
    description: string;
    categoryId: string;
    location: { lat: number; lng: number };
    eventId?: string;
    media: MediaInput[];
  }
) => {
  // Policy: signed-in reporters must verify their email before submitting.
  const submitter = await prisma.user.findUnique({ where: { id: userId }, select: { emailVerifiedAt: true } });
  if (!submitter?.emailVerifiedAt) throw new Error("EMAIL_NOT_VERIFIED");

  // "Only active categories / active events accept new reports" is a rule
  // about this action, checked here (same reasoning as category capabilities).
  const category = await prisma.category.findUnique({ where: { id: data.categoryId }, select: { isActive: true } });
  if (!category) throw new Error("CATEGORY_NOT_FOUND");
  if (!category.isActive) throw new Error("CATEGORY_INACTIVE");

  if (data.eventId) {
    const event = await prisma.event.findUnique({ where: { id: data.eventId }, select: { status: true } });
    if (!event) throw new Error("EVENT_NOT_FOUND");
    if (event.status !== EventStatus.ACTIVE) throw new Error("EVENT_NOT_ACTIVE");
  }

  const media = await resolveMedia(userId, data.media);
  const reportId = randomUUID();
  await transaction(async (tx) => {
    // Raw insert: Prisma's @default(uuid()) / @updatedAt don't apply, so set them here.
    await tx.$executeRaw`
      INSERT INTO "Report" ("id", "title", "description", "categoryId", "location", "eventId", "submittedByUserId", "updatedAt")
      VALUES (
        ${reportId}, ${data.title}, ${data.description}, ${data.categoryId},
        ST_SetSRID(ST_MakePoint(${data.location.lng}::double precision, ${data.location.lat}::double precision), 4326)::geography,
        ${data.eventId ?? null}, ${userId}, now()
      )
    `;
    if (media.length > 0) {
      await tx.reportMedia.createMany({ data: media.map((item) => ({ ...item, reportId })) });
    }
    await tx.reportHistory.create({
      data: { reportId, actorUserId: userId, action: "SUBMITTED", toStatus: ReportStatus.SUBMITTED },
    });
  });

  return getReportDetail(reportId);
};

// Guest reporting step 1: validate & stage the submission, then email a
// one-time confirmation link via Resend (or SMTP/console fallback). Nothing is
// written to Report until the guest proves they own the email address.
export const createGuestReport = async (data: {
  title: string;
  description: string;
  categoryId: string;
  location: { lat: number; lng: number };
  email: string;
  name?: string;
  media: MediaInput[];
}) => {
  await assertActiveCategory(data.categoryId);
  const resolvedMedia = await resolveMedia(GUEST_UPLOAD_OWNER, data.media);

  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + GUEST_TOKEN_TTL_HOURS * 3_600_000);
  const submissionId = randomUUID();

  await prisma.$executeRaw`
    INSERT INTO "GuestReportSubmission" (
      "id", "title", "description", "categoryId", "location", "media",
      "guestEmail", "guestName", "tokenHash", "expiresAt"
    )
    VALUES (
      ${submissionId}, ${data.title}, ${data.description}, ${data.categoryId},
      ST_SetSRID(ST_MakePoint(${data.location.lng}::double precision, ${data.location.lat}::double precision), 4326)::geography,
      ${JSON.stringify(resolvedMedia)}::jsonb,
      ${data.email}, ${data.name ?? null}, ${hashToken(token)}, ${expiresAt}
    )
  `;

  const confirmUrl = `${env.APP_URL}/reports/guest/confirm?token=${encodeURIComponent(token)}`;
  await sendMail({
    to: data.email,
    subject: `Confirm your OpenField report: ${data.title}`,
    text: [
      `Hi${data.name ? ` ${data.name}` : ""},`,
      "",
      `Please confirm your email address to publish your report "${data.title}" (link valid for ${GUEST_TOKEN_TTL_HOURS} hours):`,
      confirmUrl,
      "",
      "If you did not submit this report, ignore this email and nothing will be published.",
    ].join("\n"),
  });

  return {
    message: "Check your email to confirm and publish your report.",
    expiresAt,
  };
};

type StagedGuestMedia = { storageKey?: string; url?: string; contentType?: string | null };

// Guest reporting step 2: consume the confirmation token and publish the
// report as SUBMITTED (independent, no event, submittedByUserId = null).
export const confirmGuestReport = async (token: string) => {
  const tokenHash = hashToken(token);
  const staged = await prisma.$queryRaw<
    {
      id: string;
      title: string;
      description: string;
      categoryId: string;
      lat: number;
      lng: number;
      media: StagedGuestMedia[];
      guestEmail: string;
      guestName: string | null;
      expiresAt: Date;
      confirmedAt: Date | null;
    }[]
  >`
    SELECT "id", "title", "description", "categoryId",
           ST_Y("location"::geometry) AS "lat", ST_X("location"::geometry) AS "lng",
           "media", "guestEmail", "guestName", "expiresAt", "confirmedAt"
    FROM "GuestReportSubmission"
    WHERE "tokenHash" = ${tokenHash}
  `;
  const row = staged[0];
  if (!row || row.confirmedAt || row.expiresAt < new Date()) throw new Error("TOKEN_INVALID");

  await assertActiveCategory(row.categoryId);

  const reportId = randomUUID();
  const mediaItems = Array.isArray(row.media) ? row.media : [];
  const storageKeys = mediaItems.flatMap((m) => (m.storageKey ? [m.storageKey] : []));

  try {
    await transaction(async (tx) => {
      // Lock the staged row so double clicks or concurrent requests cannot
      // both publish a report for the same confirmation link.
      const [locked] = await tx.$queryRaw<{ confirmedAt: Date | null }[]>`
        SELECT "confirmedAt" FROM "GuestReportSubmission" WHERE "id" = ${row.id} FOR UPDATE
      `;
      if (!locked || locked.confirmedAt) throw new Error("TOKEN_INVALID");

      if (storageKeys.length > 0 && (await tx.reportMedia.count({ where: { storageKey: { in: storageKeys } } })) > 0) {
        throw new Error("UPLOAD_ALREADY_USED");
      }

      await tx.$executeRaw`
        INSERT INTO "Report" (
          "id", "title", "description", "categoryId", "location",
          "eventId", "submittedByUserId", "guestEmail", "guestName", "updatedAt"
        )
        VALUES (
          ${reportId}, ${row.title}, ${row.description}, ${row.categoryId},
          ST_SetSRID(ST_MakePoint(${row.lng}::double precision, ${row.lat}::double precision), 4326)::geography,
          NULL, NULL, ${row.guestEmail}, ${row.guestName}, now()
        )
      `;

      if (mediaItems.length > 0) {
        await tx.reportMedia.createMany({
          data: mediaItems.map((item) => ({
            reportId,
            storageKey: item.storageKey ?? null,
            url: item.url ?? null,
            contentType: item.contentType ?? null,
          })),
        });
      }

      await tx.reportHistory.create({
        data: {
          reportId,
          actorUserId: null,
          action: "SUBMITTED",
          toStatus: ReportStatus.SUBMITTED,
          reason: row.guestName ? `Submitted by guest (${row.guestName})` : "Submitted by guest",
        },
      });

      // Set both columns together to satisfy GuestReportSubmission_confirmed_report_check.
      await tx.guestReportSubmission.update({
        where: { id: row.id },
        data: { confirmedAt: new Date(), reportId },
      });
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new Error("UPLOAD_ALREADY_USED", { cause: error });
    }
    throw error;
  }

  return prisma.report.findUniqueOrThrow({
    where: { id: reportId },
    select: { id: true, title: true, status: true, createdAt: true },
  });
};

// ------------------------------------
// Reading
// ------------------------------------

const getReportDetail = async (reportId: string) => {
  const report = await findReport(reportId);
  if (!report) throw new Error("REPORT_NOT_FOUND");
  const media = await prisma.reportMedia.findMany({ where: { reportId }, orderBy: { createdAt: "asc" } });
  return { ...report, media: await presentMedia(media) };
};

const isPlatformAdmin = async (userId: string) =>
  (await prisma.user.findUnique({ where: { id: userId }, select: { isPlatformAdmin: true } }))?.isPlatformAdmin ??
  false;

// Active member of an organization that was offered the report, has held an
// assignment on it, or was invited to collaborate on one (one query).
const isMemberOfInvolvedOrganization = async (userId: string, reportId: string) =>
  (await prisma.organizationMembership.count({
    where: {
      userId,
      status: MembershipStatus.ACTIVE,
      organization: {
        isActive: true,
        OR: [
          { reportOpportunities: { some: { reportId } } },
          { assignments: { some: { reportId } } },
          {
            collaborations: {
              some: {
                status: { in: [CollaborationStatus.INVITED, CollaborationStatus.ACCEPTED] },
                assignment: { reportId },
              },
            },
          },
        ],
      },
    },
  })) > 0;

// MVP visibility (§4.3): the submitter; platform admins (verifiers); for event
// reports the host and approved participant organizations; and organizations
// that were offered the report or have worked on it.
// A report the user may not see is reported as not found (§11.1).
const assertCanView = async (userId: string, report: Pick<ReportView, "id" | "submittedByUserId" | "eventId">) => {
  if (report.submittedByUserId !== null && report.submittedByUserId === userId) return;
  if (report.eventId && (await canViewEventReports(userId, report.eventId))) return;
  if (await isMemberOfInvolvedOrganization(userId, report.id)) return;
  if (await isPlatformAdmin(userId)) return;
  throw new Error("REPORT_NOT_FOUND");
};

// Exported for modules that act on a report (assignments, comments).
export const assertCanViewReport = async (userId: string, reportId: string) => {
  const report = await findReport(reportId);
  if (!report) throw new Error("REPORT_NOT_FOUND");
  await assertCanView(userId, report);
  return report;
};

export const getReportForUser = async (userId: string, reportId: string) => {
  const report = await getReportDetail(reportId);
  await assertCanView(userId, report);
  return { ...report, isSubscribed: await isSubscribed(userId, reportId) };
};

export const getReportHistory = async (userId: string, reportId: string) => {
  await assertCanViewReport(userId, reportId);
  return prisma.reportHistory.findMany({
    where: { reportId },
    include: { actor: { select: { id: true, name: true } } },
    orderBy: { createdAt: "asc" },
  });
};

// Independent verified reports offered to an organization that nobody is
// working on. A CLAIMED assignment past its start deadline counts as free
// (it is expired lazily when someone next claims or starts).
// Listing an organization's opportunities is the "view" action: the rows
// OPEN offers move to VIEWED when listed and remain available until declined.
export const listOpportunities = async (organizationId: string, limit = 100) => {
  return transaction(async (tx) => {
    const rows = await tx.$queryRaw<ReportView[]>`
      SELECT ${REPORT_COLUMNS} FROM "Report" r
      JOIN "ReportOpportunity" o ON o."reportId" = r."id" AND o."organizationId" = ${organizationId}
      WHERE r."status" = 'VERIFIED'
        AND o."status" IN ('OPEN', 'VIEWED')
        AND NOT EXISTS (
          SELECT 1 FROM "Assignment" a
          WHERE a."reportId" = r."id" AND a."endedAt" IS NULL
            AND NOT (a."status" = 'CLAIMED' AND a."startDeadlineAt" < now())
        )
      ORDER BY o."createdAt" DESC
      LIMIT ${limit}
    `;
    await tx.reportOpportunity.updateMany({
      where: { organizationId, status: OpportunityStatus.OPEN },
      data: { status: OpportunityStatus.VIEWED },
    });
    return rows;
  });
};

// An organization declines an offer. The row is kept (history) but drops out
// of the open list.
export const declineOpportunity = async (reportId: string, organizationId: string) => {
  const existing = await prisma.reportOpportunity.findFirst({
    where: { reportId, organizationId },
    select: { reportId: true },
  });
  if (!existing) throw new Error("OPPORTUNITY_NOT_FOUND");
  await prisma.reportOpportunity.updateMany({
    where: { reportId, organizationId, status: { in: [OpportunityStatus.OPEN, OpportunityStatus.VIEWED] } },
    data: { status: OpportunityStatus.DECLINED },
  });
  return prisma.reportOpportunity.findUniqueOrThrow({
    where: { reportId_organizationId: { reportId, organizationId } },
  });
};

// Platform admins see every report (their review queue); everyone else sees
// the reports they submitted. MVP: newest first, capped by `limit`.
// Newest first, keyset-paginated: pass the previous page's nextCursor.
export const listReports = async (userId: string, filter: { status?: ReportStatus; limit: number; cursor?: string }) => {
  const cursor = decodeCursor(filter.cursor);
  const scope = (await isPlatformAdmin(userId)) ? Prisma.empty : Prisma.sql`AND r."submittedByUserId" = ${userId}`;
  const status = filter.status ? Prisma.sql`AND r."status" = ${filter.status}::"ReportStatus"` : Prisma.empty;
  const after = cursor ? Prisma.sql`AND (r."createdAt", r."id") < (${cursor.createdAt}, ${cursor.id})` : Prisma.empty;
  const rows = await prisma.$queryRaw<ReportView[]>`
    SELECT ${REPORT_COLUMNS} FROM "Report" r
    WHERE TRUE ${scope} ${status} ${after}
    ORDER BY r."createdAt" DESC, r."id" DESC
    LIMIT ${filter.limit + 1}
  `;
  return page(rows, filter.limit);
};

export const listEventReports = async (userId: string, eventId: string, limit = 100) => {
  if (!(await canViewEventReports(userId, eventId))) throw new Error("FORBIDDEN");
  return prisma.$queryRaw<ReportView[]>`
    SELECT ${REPORT_COLUMNS} FROM "Report" r
    WHERE r."eventId" = ${eventId}
    ORDER BY r."createdAt" DESC
    LIMIT ${limit}
  `;
};

// ------------------------------------
// Verification (design doc §6.2, §7.1)
// ------------------------------------
//
// Each command is a controlled transition; clients never set `status`.
// VERIFIED -> RESOLUTION_PENDING is not here: it happens when the lead team
// completes its assignment (assignment.service.ts).

const TRANSITIONS = {
  START_REVIEW: { from: [ReportStatus.SUBMITTED, ReportStatus.REOPENED], to: ReportStatus.UNDER_REVIEW },
  VERIFY: { from: [ReportStatus.UNDER_REVIEW, ReportStatus.REOPENED], to: ReportStatus.VERIFIED },
  REJECT: { from: [ReportStatus.UNDER_REVIEW], to: ReportStatus.REJECTED },
  REQUEST_INFORMATION: { from: [ReportStatus.UNDER_REVIEW], to: ReportStatus.SUBMITTED },
  MARK_DUPLICATE: { from: [ReportStatus.UNDER_REVIEW], to: ReportStatus.DUPLICATE },
  RESOLVE: { from: [ReportStatus.RESOLUTION_PENDING], to: ReportStatus.RESOLVED },
  // Completion evidence was not good enough: the report is claimable again.
  RETURN_TO_VERIFIED: { from: [ReportStatus.RESOLUTION_PENDING], to: ReportStatus.VERIFIED },
  REOPEN: { from: [ReportStatus.RESOLVED], to: ReportStatus.REOPENED },
} satisfies Record<string, { from: ReportStatus[]; to: ReportStatus }>;

export type ReportCommand = keyof typeof TRANSITIONS;

const STATUS_PHRASES: Record<ReportStatus, string> = {
  SUBMITTED: "needs more information",
  UNDER_REVIEW: "is being reviewed",
  VERIFIED: "was verified",
  RESOLUTION_PENDING: "is awaiting resolution review",
  RESOLVED: "was resolved",
  REOPENED: "was reopened",
  REJECTED: "was rejected",
  DUPLICATE: "was marked as a duplicate",
};

// ------------------------------------
// Comments (append-only; anyone who can see the report)
// ------------------------------------

export const listComments = async (userId: string, reportId: string) => {
  await assertCanViewReport(userId, reportId);
  return prisma.reportComment.findMany({
    where: { reportId },
    include: { author: { select: { id: true, name: true } } },
    orderBy: { createdAt: "asc" },
  });
};

export const addComment = async (userId: string, reportId: string, body: string) => {
  const report = await assertCanViewReport(userId, reportId);
  return transaction(async (tx) => {
    const comment = await tx.reportComment.create({
      data: { reportId, authorUserId: userId, body },
      include: { author: { select: { id: true, name: true } } },
    });
    await notifyReportFollowers(
      tx,
      report,
      { type: "REPORT_COMMENT", forSubmitter: `New comment on your report "${report.title}"`, forFollowers: `New comment on "${report.title}"` },
      userId
    );
    pushReportChanged(reportId);
    return comment;
  });
};

export const transitionReport = async (
  reportId: string,
  actorUserId: string,
  command: ReportCommand,
  options: { reason?: string; duplicateOfReportId?: string } = {}
) => {
  const { from, to } = TRANSITIONS[command];

  await transaction(async (tx) => {
    // Row lock: a second verifier acting on the same report waits here, then
    // sees the new status and gets REPORT_INVALID_TRANSITION.
    const [current] = await tx.$queryRaw<
      {
        status: ReportStatus;
        title: string;
        submittedByUserId: string | null;
        guestEmail: string | null;
        eventId: string | null;
        categoryId: string;
        lat: number;
        lng: number;
      }[]
    >`
      SELECT "status", "title", "submittedByUserId", "guestEmail", "eventId", "categoryId",
             ST_Y("location"::geometry) AS "lat", ST_X("location"::geometry) AS "lng"
      FROM "Report" WHERE "id" = ${reportId} FOR UPDATE
    `;
    if (!current) throw new Error("REPORT_NOT_FOUND");
    if (!(from as ReportStatus[]).includes(current.status)) throw new Error("REPORT_INVALID_TRANSITION");

    if (command === "MARK_DUPLICATE") {
      const target = options.duplicateOfReportId;
      const exists = target && target !== reportId && (await tx.report.count({ where: { id: target } })) > 0;
      if (!exists) throw new Error("DUPLICATE_TARGET_INVALID");
    }

    await tx.report.update({
      where: { id: reportId },
      data: {
        status: to,
        version: { increment: 1 },
        duplicateOfReportId: command === "MARK_DUPLICATE" ? options.duplicateOfReportId : undefined,
      },
    });
    await tx.reportHistory.create({
      data: { reportId, actorUserId, action: command, fromStatus: current.status, toStatus: to, reason: options.reason },
    });

    // Distribution (§6.3): an independent report is offered to every matching
    // organization when it is verified. Event reports are discovered through
    // the event instead. Re-verifying after REOPENED adds any new matches.
    if (command === "VERIFY" && current.eventId === null) {
      const organizationIds = await findOrganizationsServing(current, current.categoryId, tx);
      await tx.reportOpportunity.createMany({
        data: organizationIds.map((organizationId) => ({ reportId, organizationId })),
        skipDuplicates: true,
      });
      await notify(tx, await organizationUserIds(tx, organizationIds), {
        type: "REPORT_OPPORTUNITY",
        title: `New report you can take on: ${current.title}`,
        reportId,
      });
      await emailMatchedOrganizations(organizationIds, reportId, current.title);
    }

    await notifyReportFollowers(
      tx,
      { id: reportId, submittedByUserId: current.submittedByUserId, guestEmail: current.guestEmail },
      {
        type: `REPORT_${to}`,
        forSubmitter: `Your report "${current.title}" ${STATUS_PHRASES[to]}`,
        forFollowers: `"${current.title}" ${STATUS_PHRASES[to]}`,
      },
      actorUserId
    );
    pushReportChanged(reportId);
  });

  return getReportDetail(reportId);
};

// ------------------------------------
// Duplicate suggestions (design doc phase 6, simplified)
// ------------------------------------
//
// Open reports of the same category within NEARBY_RADIUS_METERS submitted in
// the last NEARBY_DAYS days, closest first. Shown to a reporter before they
// submit and to verifiers deciding MARK_DUPLICATE. Only a summary is
// returned (no description, media or reporter), since the caller may not be
// allowed to open the report itself. ST_DWithin on geography uses the GiST
// index on "location".
export const NEARBY_RADIUS_METERS = 150;
export const NEARBY_DAYS = 30;
const OPEN_STATUSES = [
  ReportStatus.SUBMITTED,
  ReportStatus.UNDER_REVIEW,
  ReportStatus.VERIFIED,
  ReportStatus.RESOLUTION_PENDING,
  ReportStatus.REOPENED,
];

export const findNearbyReports = (query: { lat: number; lng: number; categoryId: string; excludeReportId?: string }) => {
  const point = Prisma.sql`ST_SetSRID(ST_MakePoint(${query.lng}::double precision, ${query.lat}::double precision), 4326)::geography`;
  return prisma.$queryRaw<
    { id: string; title: string; status: ReportStatus; createdAt: Date; distanceMeters: number; location: { lat: number; lng: number } }[]
  >`
    SELECT r."id", r."title", r."status", r."createdAt",
           round(ST_Distance(r."location", ${point}))::int AS "distanceMeters",
           json_build_object('lat', ST_Y(r."location"::geometry), 'lng', ST_X(r."location"::geometry)) AS "location"
    FROM "Report" r
    WHERE r."categoryId" = ${query.categoryId}
      AND r."status"::text IN (${Prisma.join(OPEN_STATUSES)})
      AND r."createdAt" > now() - make_interval(days => ${NEARBY_DAYS})
      AND r."id" IS DISTINCT FROM ${query.excludeReportId ?? null}::text
      AND ST_DWithin(r."location", ${point}, ${NEARBY_RADIUS_METERS})
    ORDER BY ST_Distance(r."location", ${point}), r."createdAt" DESC
    LIMIT 10
  `;
};

// ------------------------------------
// Editing by the submitter, corrections by verifiers
// ------------------------------------
//
// Both lock the row and bump `version`. The submitter must send the version
// they edited (`expectedVersion`); if anyone changed the report since, the edit
// is refused with REPORT_VERSION_CONFLICT instead of silently overwriting.

const EDITABLE_BY_SUBMITTER: ReportStatus[] = [ReportStatus.SUBMITTED];
const CORRECTABLE: ReportStatus[] = [ReportStatus.SUBMITTED, ReportStatus.UNDER_REVIEW, ReportStatus.REOPENED];

type LockedReport = {
  status: ReportStatus;
  version: number;
  submittedByUserId: string | null;
  guestEmail: string | null;
  title: string;
  description: string;
  categoryId: string;
  // The geography point, as { lat, lng }; null when the report has none.
  location: { lat: number; lng: number } | null;
};

const lockReport = async (tx: Prisma.TransactionClient, reportId: string) => {
  const [row] = await tx.$queryRaw<LockedReport[]>`
    SELECT "status", "version", "submittedByUserId", "guestEmail", "title", "description", "categoryId",
      CASE WHEN "location" IS NULL THEN NULL
        ELSE json_build_object('lat', ST_Y("location"::geometry), 'lng', ST_X("location"::geometry))
      END AS "location"
    FROM "Report" WHERE "id" = ${reportId} FOR UPDATE
  `;
  if (!row) throw new Error("REPORT_NOT_FOUND");
  return row;
};

const assertActiveCategory = async (categoryId: string) => {
  const category = await prisma.category.findUnique({ where: { id: categoryId }, select: { isActive: true } });
  if (!category) throw new Error("CATEGORY_NOT_FOUND");
  if (!category.isActive) throw new Error("CATEGORY_INACTIVE");
};

const moveReport = (tx: Prisma.TransactionClient, reportId: string, location: { lat: number; lng: number }) =>
  tx.$executeRaw`
    UPDATE "Report"
    SET "location" = ST_SetSRID(ST_MakePoint(${location.lng}::double precision, ${location.lat}::double precision), 4326)::geography
    WHERE "id" = ${reportId}
  `;

// While the report waits for review (SUBMITTED, including after a reviewer
// asked for more information), its submitter can fix the details and add photos.
export const editReport = async (
  userId: string,
  reportId: string,
  data: {
    expectedVersion: number;
    title?: string;
    description?: string;
    categoryId?: string;
    location?: { lat: number; lng: number };
    addMedia: MediaInput[];
  }
) => {
  if (data.categoryId) await assertActiveCategory(data.categoryId);
  const media = await resolveMedia(userId, data.addMedia);

  await transaction(async (tx) => {
    const current = await lockReport(tx, reportId);
    // Others get the same answer as for a report that does not exist.
    if (current.submittedByUserId === null || current.submittedByUserId !== userId) throw new Error("REPORT_NOT_FOUND");
    if (!EDITABLE_BY_SUBMITTER.includes(current.status)) throw new Error("REPORT_NOT_EDITABLE");
    if (current.version !== data.expectedVersion) throw new Error("REPORT_VERSION_CONFLICT");

    const changed = [
      data.title !== undefined && "title",
      data.description !== undefined && "description",
      data.categoryId !== undefined && data.categoryId !== current.categoryId && "category",
      data.location !== undefined && "location",
      media.length > 0 && `${media.length} photo(s)`,
    ].filter(Boolean);

    // Per-field diff for the edit history: which fields actually changed
    // and from where to where.
    const diff: Record<string, { from: unknown; to: unknown }> = {};
    if (data.title !== undefined && data.title !== current.title) diff.title = { from: current.title, to: data.title };
    if (data.description !== undefined && data.description !== current.description) diff.description = { from: current.description, to: data.description };
    if (data.categoryId !== undefined && data.categoryId !== current.categoryId) diff.category = { from: current.categoryId, to: data.categoryId };
    if (data.location !== undefined) diff.location = { from: current.location, to: data.location };
    if (media.length > 0) {
      const mediaCountBefore = await tx.reportMedia.count({ where: { reportId } });
      diff.media = { from: mediaCountBefore, to: mediaCountBefore + media.length };
    }

    await tx.report.update({
      where: { id: reportId },
      data: { title: data.title, description: data.description, categoryId: data.categoryId, version: { increment: 1 } },
    });
    if (data.location) await moveReport(tx, reportId, data.location);
    if (media.length > 0) await tx.reportMedia.createMany({ data: media.map((item) => ({ ...item, reportId })) });
    await tx.reportHistory.create({
      data: {
        reportId,
        actorUserId: userId,
        action: "EDITED",
        fromStatus: current.status,
        toStatus: current.status,
        reason: changed.length > 0 ? `Changed ${changed.join(", ")}` : "No changes",
        details: diff as Prisma.InputJsonObject,
      },
    });
    pushReportChanged(reportId);
  });
  return getReportDetail(reportId);
};

// A verifier fixes the category or location before the report is verified
// (afterwards, organizations have already been matched on them). The reason
// is required and kept in the history; the submitter is told.
export const correctReport = async (
  actorUserId: string,
  reportId: string,
  data: { categoryId?: string; location?: { lat: number; lng: number }; reason: string }
) => {
  if (data.categoryId) await assertActiveCategory(data.categoryId);

  await transaction(async (tx) => {
    const current = await lockReport(tx, reportId);
    if (!CORRECTABLE.includes(current.status)) throw new Error("REPORT_NOT_CORRECTABLE");

    await tx.report.update({ where: { id: reportId }, data: { categoryId: data.categoryId, version: { increment: 1 } } });
    if (data.location) await moveReport(tx, reportId, data.location);
    const what = [data.categoryId && "category", data.location && "location"].filter(Boolean).join(" and ");
    await tx.reportHistory.create({
      data: {
        reportId,
        actorUserId,
        action: "CORRECTED",
        fromStatus: current.status,
        toStatus: current.status,
        reason: `Corrected ${what}: ${data.reason}`,
      },
    });
    await notifyReportFollowers(
      tx,
      { id: reportId, submittedByUserId: current.submittedByUserId, guestEmail: current.guestEmail },
      {
        type: "REPORT_CORRECTED",
        forSubmitter: `A reviewer corrected the ${what} of your report "${current.title}"`,
        forFollowers: `A reviewer corrected the ${what} of "${current.title}"`,
      },
      actorUserId
    );
    pushReportChanged(reportId);
  });
  return getReportDetail(reportId);
};

// ------------------------------------
// Following a report
// ------------------------------------

// Idempotent. Only someone who can see the report may follow it.
export const subscribe = async (userId: string, reportId: string) => {
  await assertCanViewReport(userId, reportId);
  await prisma.reportSubscription.createMany({ data: [{ userId, reportId }], skipDuplicates: true });
};

export const unsubscribe = (userId: string, reportId: string) =>
  prisma.reportSubscription.deleteMany({ where: { userId, reportId } });

export const isSubscribed = async (userId: string, reportId: string) =>
  (await prisma.reportSubscription.count({ where: { userId, reportId } })) > 0;
