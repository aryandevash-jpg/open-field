import { CollaborationStatus, EventStatus, MembershipStatus, Prisma, ReportStatus } from "../../generated/prisma/client.js";
import { prisma } from "../../lib/prisma.js";
import { canViewEventReports } from "../events/event.service.js";

// Home feed: what is happening around a point. Items are summaries (title,
// category, status, distance, latest activity, who is working on it), the
// same exposure as duplicate suggestions; descriptions, photos and reporters
// stay behind the normal report access check. `canView` tells the client
// whether opening the report will succeed.

export const FEED_DAYS = 30;
const HIDDEN = [ReportStatus.REJECTED, ReportStatus.DUPLICATE];

type FeedRow = {
  id: string;
  title: string;
  status: ReportStatus;
  categoryName: string;
  eventId: string | null;
  submittedByUserId: string;
  createdAt: Date;
  updatedAt: Date;
  distanceMeters: number;
  location: { lat: number; lng: number };
  lastAction: string | null;
  lastActionAt: Date | null;
  workingOrganization: string | null;
};

const point = (lat: number, lng: number) =>
  Prisma.sql`ST_SetSRID(ST_MakePoint(${lng}::double precision, ${lat}::double precision), 4326)::geography`;

// Reports in `rows` the user may open, beyond their own: admins see all;
// otherwise via an organization that was offered / worked on / collaborates on
// the report, or an event the user's organization hosts or joined.
const viewableIds = async (userId: string, rows: FeedRow[]) => {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { isPlatformAdmin: true } });
  if (user?.isPlatformAdmin) return new Set(rows.map((row) => row.id));

  const ids = rows.map((row) => row.id);
  const organizations = { memberships: { some: { userId, status: MembershipStatus.ACTIVE } }, isActive: true };
  const [offered, assigned, collaborating] = await Promise.all([
    prisma.reportOpportunity.findMany({ where: { reportId: { in: ids }, organization: organizations }, select: { reportId: true } }),
    prisma.assignment.findMany({ where: { reportId: { in: ids }, organization: organizations }, select: { reportId: true } }),
    prisma.assignmentCollaboration.findMany({
      where: {
        assignment: { reportId: { in: ids } },
        organization: organizations,
        status: { in: [CollaborationStatus.INVITED, CollaborationStatus.ACCEPTED] },
      },
      select: { assignment: { select: { reportId: true } } },
    }),
  ]);
  const visible = new Set([
    ...rows.filter((row) => row.submittedByUserId === userId).map((row) => row.id),
    ...offered.map((row) => row.reportId),
    ...assigned.map((row) => row.reportId),
    ...collaborating.map((row) => row.assignment.reportId),
  ]);

  const eventIds = [...new Set(rows.flatMap((row) => (row.eventId && !visible.has(row.id) ? [row.eventId] : [])))];
  for (const eventId of eventIds) {
    if (await canViewEventReports(userId, eventId)) {
      rows.filter((row) => row.eventId === eventId).forEach((row) => visible.add(row.id));
    }
  }
  return visible;
};

// Visitors who are not signed in (the landing page) get the same summaries
// with the location rounded to ~100 m and the distance to 50 m, so a pin
// cannot be used to find a reporter's doorstep. Nothing is openable.
const coarse = (value: number) => Math.round(value * 1000) / 1000;

export const getFeed = async (userId: string | null, query: { lat: number; lng: number; radiusMeters: number }) => {
  const here = point(query.lat, query.lng);
  const inArea = Prisma.sql`
    r."status"::text NOT IN (${Prisma.join(HIDDEN)})
    AND r."updatedAt" > now() - make_interval(days => ${FEED_DAYS})
    AND ST_DWithin(r."location", ${here}, ${query.radiusMeters})
  `;

  const [rows, counts, organizations, events] = await Promise.all([
    prisma.$queryRaw<FeedRow[]>`
      SELECT r."id", r."title", r."status", c."name" AS "categoryName", r."eventId", r."submittedByUserId",
             r."createdAt", r."updatedAt",
             round(ST_Distance(r."location", ${here}))::int AS "distanceMeters",
             json_build_object('lat', ST_Y(r."location"::geometry), 'lng', ST_X(r."location"::geometry)) AS "location",
             h."action" AS "lastAction", h."createdAt" AS "lastActionAt",
             o."name" AS "workingOrganization"
      FROM "Report" r
      JOIN "Category" c ON c."id" = r."categoryId"
      LEFT JOIN LATERAL (
        SELECT "action", "createdAt" FROM "ReportHistory" WHERE "reportId" = r."id" ORDER BY "createdAt" DESC LIMIT 1
      ) h ON true
      LEFT JOIN LATERAL (
        SELECT org."name" FROM "Assignment" a JOIN "Organization" org ON org."id" = a."organizationId"
        WHERE a."reportId" = r."id" AND a."status" IN ('CLAIMED', 'IN_PROGRESS', 'COMPLETED')
        ORDER BY a."createdAt" DESC LIMIT 1
      ) o ON true
      WHERE ${inArea}
      ORDER BY r."updatedAt" DESC
      LIMIT 30
    `,
    prisma.$queryRaw<{ status: ReportStatus; count: number }[]>`
      SELECT r."status", count(*)::int AS "count" FROM "Report" r WHERE ${inArea} GROUP BY r."status"
    `,
    prisma.$queryRaw<{ id: string; name: string }[]>`
      SELECT DISTINCT o."id", o."name"
      FROM "OrganizationServiceArea" sa JOIN "Organization" o ON o."id" = sa."organizationId"
      WHERE sa."isActive" AND o."isActive" AND ST_Covers(sa."area", ${here})
      ORDER BY o."name"
      LIMIT 10
    `,
    prisma.event.findMany({
      where: { status: EventStatus.ACTIVE },
      orderBy: { startsAt: "asc" },
      take: 5,
      select: { id: true, title: true, startsAt: true, endsAt: true, hostOrganization: { select: { name: true } } },
    }),
  ]);

  const visible = userId ? await viewableIds(userId, rows) : new Set<string>();
  const count = (statuses: ReportStatus[]) =>
    counts.filter((row) => statuses.includes(row.status)).reduce((sum, row) => sum + row.count, 0);

  return {
    radiusMeters: query.radiusMeters,
    days: FEED_DAYS,
    stats: {
      reported: count([ReportStatus.SUBMITTED, ReportStatus.UNDER_REVIEW, ReportStatus.REOPENED]),
      inProgress: count([ReportStatus.VERIFIED, ReportStatus.RESOLUTION_PENDING]),
      resolved: count([ReportStatus.RESOLVED]),
    },
    items: rows.map(({ submittedByUserId, eventId: _eventId, ...row }) => ({
      ...row,
      ...(userId ? {} : {
        location: { lat: coarse(row.location.lat), lng: coarse(row.location.lng) },
        distanceMeters: Math.round(row.distanceMeters / 50) * 50,
      }),
      isMine: userId !== null && submittedByUserId === userId,
      canView: visible.has(row.id),
    })),
    organizations,
    events,
  };
};
