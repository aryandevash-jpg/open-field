import { EventStatus, MembershipStatus, ParticipationStatus, Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../lib/prisma.js";
import { transaction } from "../../lib/realtime.js";
import { checkViolationMessage } from "../../lib/prisma-errors.js";
import { MANAGER_ROLES, notify, organizationUserIds } from "../notifications/notification.service.js";

// Access model (design doc §4.3, MVP):
// - Any signed-in user can see event details and list active events, so an
//   organization can discover an event before asking to join. DRAFT events
//   are visible only to members of the host organization.
// - Lifecycle: DRAFT -> ACTIVE (publish) -> COMPLETED; DRAFT/ACTIVE -> CANCELLED.
//   Reports and participation requests are accepted only while ACTIVE.
// - The host organization's owner/admin manages the event and reviews requests.
// - Event reports are visible to active members of the host organization and
//   of organizations whose participation is APPROVED (see canViewEventReports).

const rethrowEventError = (error: unknown): never => {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2025") throw new Error("EVENT_NOT_FOUND", { cause: error });
    if (checkViolationMessage(error)?.includes("Event_dates_check")) {
      throw new Error("EVENT_INVALID_DATES", { cause: error });
    }
    if (checkViolationMessage(error)?.includes("Event_location_name_check")) {
      throw new Error("EVENT_LOCATION_NAME_WITHOUT_LOCATION", { cause: error });
    }
  }
  throw error;
};

// ------------------------------------
// Meeting point. `location` is geography(Point, 4326), which Prisma cannot
// read or write, so it goes through raw SQL and is merged into every event
// the service returns as `location: { lat, lng } | null`.
// ------------------------------------

type LatLng = { lat: number; lng: number };

const point = (location: LatLng) =>
  Prisma.sql`ST_SetSRID(ST_MakePoint(${location.lng}::double precision, ${location.lat}::double precision), 4326)::geography`;

const withLocations = async <T extends { id: string }>(events: T[]): Promise<(T & { location: LatLng | null })[]> => {
  const ids = events.map((event) => event.id);
  const rows = ids.length
    ? await prisma.$queryRaw<{ id: string; lat: number; lng: number }[]>`
        SELECT "id", ST_Y("location"::geometry) AS "lat", ST_X("location"::geometry) AS "lng"
        FROM "Event" WHERE "id" IN (${Prisma.join(ids)}) AND "location" IS NOT NULL`
    : [];
  const byId = new Map(rows.map((row) => [row.id, { lat: row.lat, lng: row.lng }]));
  return events.map((event) => ({ ...event, location: byId.get(event.id) ?? null }));
};

// Sets (or with null clears, together with its name) the meeting point of an
// event that can still be edited. Returns false if the event is not editable.
const setLocation = async (tx: Prisma.TransactionClient, eventId: string, location: LatLng | null) =>
  (location
    ? await tx.$executeRaw`
        UPDATE "Event" SET "location" = ${point(location)}, "updatedAt" = now()
        WHERE "id" = ${eventId} AND "status"::text IN ('DRAFT', 'ACTIVE')`
    : await tx.$executeRaw`
        UPDATE "Event" SET "location" = NULL, "locationName" = NULL, "updatedAt" = now()
        WHERE "id" = ${eventId} AND "status"::text IN ('DRAFT', 'ACTIVE')`) > 0;

const HOST = { hostOrganization: { select: { id: true, name: true } } } as const;

export const getEvent = async (eventId: string) => {
  const event = await prisma.event.findUnique({ where: { id: eventId }, include: HOST });
  if (!event) throw new Error("EVENT_NOT_FOUND");
  const [withLocation] = await withLocations([event]);
  return withLocation!;
};

export const listActiveEvents = async () =>
  withLocations(
    await prisma.event.findMany({ where: { status: EventStatus.ACTIVE }, include: HOST, orderBy: { startsAt: "asc" }, take: 100 })
  );

export const listOrganizationEvents = async (organizationId: string) =>
  withLocations(
    await prisma.event.findMany({ where: { hostOrganizationId: organizationId }, include: HOST, orderBy: { startsAt: "desc" }, take: 100 })
  );

// Active events whose meeting point is within `radiusMeters`, soonest first.
// Events without a location never show up here.
export const listNearbyEvents = (near: { lat: number; lng: number; radiusMeters: number }, limit = 5) =>
  prisma.$queryRaw<
    { id: string; title: string; startsAt: Date; endsAt: Date | null; locationName: string | null; distanceMeters: number; location: LatLng; hostOrganization: { name: string } }[]
  >`
    SELECT e."id", e."title", e."startsAt", e."endsAt", e."locationName",
           round(ST_Distance(e."location", ${point(near)}))::int AS "distanceMeters",
           json_build_object('lat', ST_Y(e."location"::geometry), 'lng', ST_X(e."location"::geometry)) AS "location",
           json_build_object('name', o."name") AS "hostOrganization"
    FROM "Event" e JOIN "Organization" o ON o."id" = e."hostOrganizationId"
    WHERE e."status" = 'ACTIVE'
      AND (e."endsAt" IS NULL OR e."endsAt" > now())
      AND ST_DWithin(e."location", ${point(near)}, ${near.radiusMeters})
    ORDER BY e."startsAt" ASC
    LIMIT ${limit}
  `;

export const createEvent = async (
  userId: string,
  data: {
    organizationId: string;
    title: string;
    description?: string;
    startsAt: Date;
    endsAt?: Date;
    location?: LatLng;
    locationName?: string;
    draft: boolean;
  }
) => {
  const event = await prisma
    .$transaction(async (tx) => {
      const created = await tx.event.create({
        data: {
          status: data.draft ? EventStatus.DRAFT : EventStatus.ACTIVE,
          hostOrganizationId: data.organizationId,
          createdByUserId: userId,
          title: data.title,
          description: data.description,
          startsAt: data.startsAt,
          endsAt: data.endsAt,
        },
      });
      if (data.location) {
        await setLocation(tx, created.id, data.location);
        if (data.locationName) await tx.event.update({ where: { id: created.id }, data: { locationName: data.locationName } });
      }
      return created;
    })
    .catch(rethrowEventError);
  return getEvent(event.id);
};

// Details can change while the event is DRAFT or ACTIVE. The point is written
// before the name so the "name needs a point" CHECK holds at every step.
export const updateEvent = async (
  eventId: string,
  data: {
    title?: string;
    description?: string | null;
    startsAt?: Date;
    endsAt?: Date | null;
    location?: LatLng | null;
    locationName?: string | null;
  }
) => {
  const { location, locationName, ...fields } = data;
  await prisma
    .$transaction(async (tx) => {
      if (location !== undefined && !(await setLocation(tx, eventId, location))) throw new Error("EVENT_NOT_EDITABLE");
      const { count } = await tx.event.updateMany({
        where: { id: eventId, status: { in: [EventStatus.DRAFT, EventStatus.ACTIVE] } },
        // Clearing the point already cleared the name.
        data: { ...fields, ...(locationName !== undefined && location !== null ? { locationName } : {}) },
      });
      if (count === 0) throw new Error("EVENT_NOT_EDITABLE");
    })
    .catch(rethrowEventError);
  return getEvent(eventId);
};

// DRAFT -> ACTIVE: the event becomes visible and accepts reports and requests.
export const publishEvent = async (eventId: string) => {
  const { count } = await prisma.event.updateMany({
    where: { id: eventId, status: EventStatus.DRAFT },
    data: { status: EventStatus.ACTIVE },
  });
  if (count === 0) throw new Error("EVENT_NOT_DRAFT");
  return getEvent(eventId);
};

// DRAFT | ACTIVE -> CANCELLED. Reports already submitted stay (and keep their
// own workflow); participating organizations are told.
export const cancelEvent = async (eventId: string) => {
  await transaction(async (tx) => {
    const { count } = await tx.event.updateMany({
      where: { id: eventId, status: { in: [EventStatus.DRAFT, EventStatus.ACTIVE] } },
      data: { status: EventStatus.CANCELLED },
    });
    if (count === 0) throw new Error("EVENT_NOT_CANCELLABLE");
    const event = await tx.event.findUniqueOrThrow({ where: { id: eventId }, select: { title: true } });
    const participants = await tx.eventParticipation.findMany({
      where: { eventId, status: { in: [ParticipationStatus.PENDING, ParticipationStatus.APPROVED] } },
      select: { organizationId: true },
    });
    await notify(tx, await organizationUserIds(tx, participants.map((p) => p.organizationId), MANAGER_ROLES), {
      type: "EVENT_CANCELLED",
      title: `"${event.title}" was cancelled`,
      eventId,
    });
  });
  return getEvent(eventId);
};

// ACTIVE -> COMPLETED. Reports and participations are kept (§6.8).
export const completeEvent = async (eventId: string) => {
  const { count } = await prisma.event.updateMany({
    where: { id: eventId, status: EventStatus.ACTIVE },
    data: { status: EventStatus.COMPLETED },
  });
  if (count === 0) throw new Error("EVENT_NOT_ACTIVE");
  return getEvent(eventId);
};

// Returns the host organization id, used by controllers for permission checks.
export const getEventHostId = async (eventId: string) => (await getEvent(eventId)).hostOrganizationId;

// ------------------------------------
// Participation
// ------------------------------------

// Idempotent: returns an existing PENDING/APPROVED request unchanged and
// re-opens a REJECTED or REMOVED one as PENDING (the host decides again).
export const requestParticipation = async (eventId: string, organizationId: string) => {
  const event = await getEvent(eventId);
  if (event.status !== EventStatus.ACTIVE) throw new Error("EVENT_NOT_ACTIVE");
  if (event.hostOrganizationId === organizationId) throw new Error("EVENT_HOST_CANNOT_PARTICIPATE");

  const existing = await prisma.eventParticipation.findUnique({
    where: { eventId_organizationId: { eventId, organizationId } },
  });
  if (existing && (existing.status === ParticipationStatus.PENDING || existing.status === ParticipationStatus.APPROVED)) {
    return existing;
  }

  return transaction(async (tx) => {
    const participation = await tx.eventParticipation.upsert({
      where: { eventId_organizationId: { eventId, organizationId } },
      create: { eventId, organizationId },
      update: { status: ParticipationStatus.PENDING, reviewedByUserId: null, reviewedAt: null },
    });
    await notify(tx, await organizationUserIds(tx, [event.hostOrganizationId], MANAGER_ROLES), {
      type: "EVENT_PARTICIPATION_REQUESTED",
      title: `An organization asked to join "${event.title}"`,
      eventId,
    });
    return participation;
  });
};

// PENDING -> APPROVED | REJECTED. The status guard in the WHERE clause makes
// the decision atomic: two hosts reviewing at once cannot both succeed.
export const reviewParticipation = async (
  eventId: string,
  organizationId: string,
  reviewerUserId: string,
  decision: "APPROVED" | "REJECTED"
) => {
  const count = await transaction(async (tx) => {
    const result = await tx.eventParticipation.updateMany({
      where: { eventId, organizationId, status: ParticipationStatus.PENDING },
      data: { status: decision, reviewedByUserId: reviewerUserId, reviewedAt: new Date() },
    });
    if (result.count > 0) {
      const event = await tx.event.findUniqueOrThrow({ where: { id: eventId }, select: { title: true } });
      await notify(tx, await organizationUserIds(tx, [organizationId], MANAGER_ROLES), {
        type: `EVENT_PARTICIPATION_${decision}`,
        title: `Your request to join "${event.title}" was ${decision.toLowerCase()}`,
        eventId,
      });
    }
    return result.count;
  });
  const participation = await prisma.eventParticipation.findUnique({
    where: { eventId_organizationId: { eventId, organizationId } },
  });
  if (!participation) throw new Error("PARTICIPATION_NOT_FOUND");
  if (count === 0) throw new Error("PARTICIPATION_NOT_PENDING");
  return participation;
};

// PENDING | APPROVED -> REMOVED by the host. A removed organization loses
// access to the event's reports immediately (canViewEventReports needs
// APPROVED) and can no longer claim them.
export const removeParticipant = async (eventId: string, organizationId: string, actorUserId: string) => {
  const count = await transaction(async (tx) => {
    const result = await tx.eventParticipation.updateMany({
      where: { eventId, organizationId, status: { in: [ParticipationStatus.PENDING, ParticipationStatus.APPROVED] } },
      data: { status: ParticipationStatus.REMOVED, reviewedByUserId: actorUserId, reviewedAt: new Date() },
    });
    if (result.count > 0) {
      const event = await tx.event.findUniqueOrThrow({ where: { id: eventId }, select: { title: true } });
      await notify(tx, await organizationUserIds(tx, [organizationId], MANAGER_ROLES), {
        type: "EVENT_PARTICIPATION_REMOVED",
        title: `Your organization was removed from "${event.title}"`,
        eventId,
      });
    }
    return result.count;
  });
  const participation = await prisma.eventParticipation.findUnique({
    where: { eventId_organizationId: { eventId, organizationId } },
  });
  if (!participation) throw new Error("PARTICIPATION_NOT_FOUND");
  if (count === 0) throw new Error("PARTICIPATION_NOT_ACTIVE");
  return participation;
};

// PENDING | APPROVED -> WITHDRAWN by the participating organization itself.
// Like removal, access to the event's reports ends at once. Asking again
// later reopens the request as PENDING (requestParticipation).
export const withdrawParticipation = async (eventId: string, organizationId: string, actorUserId: string) => {
  const count = await transaction(async (tx) => {
    const result = await tx.eventParticipation.updateMany({
      where: { eventId, organizationId, status: { in: [ParticipationStatus.PENDING, ParticipationStatus.APPROVED] } },
      data: { status: ParticipationStatus.WITHDRAWN, reviewedByUserId: actorUserId, reviewedAt: new Date() },
    });
    if (result.count > 0) {
      const event = await tx.event.findUniqueOrThrow({ where: { id: eventId }, select: { title: true, hostOrganizationId: true } });
      const organization = await tx.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { name: true } });
      await notify(tx, await organizationUserIds(tx, [event.hostOrganizationId], MANAGER_ROLES), {
        type: "EVENT_PARTICIPATION_WITHDRAWN",
        title: `${organization.name} left "${event.title}"`,
        eventId,
      });
    }
    return result.count;
  });
  const participation = await prisma.eventParticipation.findUnique({
    where: { eventId_organizationId: { eventId, organizationId } },
  });
  if (!participation) throw new Error("PARTICIPATION_NOT_FOUND");
  if (count === 0) throw new Error("PARTICIPATION_NOT_ACTIVE");
  return participation;
};

// The signed-in user's own organizations' participation in an event, so a
// participant can see where its request stands (and leave).
export const listMyParticipations = (userId: string, eventId: string) =>
  prisma.eventParticipation.findMany({
    where: { eventId, organization: { memberships: { some: { userId, status: MembershipStatus.ACTIVE } } } },
    include: { organization: { select: { id: true, name: true } } },
    orderBy: { createdAt: "asc" },
  });

export const listParticipations = (eventId: string) =>
  prisma.eventParticipation.findMany({
    where: { eventId },
    include: { organization: { select: { id: true, name: true } } },
    orderBy: { createdAt: "asc" },
  });

// One query: is the user an active member of the host organization or of an
// organization with APPROVED participation?
export const canViewEventReports = async (userId: string, eventId: string) =>
  (await prisma.organizationMembership.count({
    where: {
      userId,
      status: MembershipStatus.ACTIVE,
      organization: {
        isActive: true,
        OR: [
          { hostedEvents: { some: { id: eventId } } },
          { eventParticipations: { some: { eventId, status: ParticipationStatus.APPROVED } } },
        ],
      },
    },
  })) > 0;
