import type { Response } from "express";
import type { AuthenticatedRequest } from "../../middleware/auth.js";
import { requireOrganizationManager, requireOrganizationMember } from "../organizations/organization.service.js";
import { listEventReports } from "../reports/report.service.js";
import { EventStatus } from "../../generated/prisma/client.js";
import { getActiveMembership } from "../organizations/organization.service.js";
import {
  createEventSchema,
  listEventsSchema,
  eventParamsSchema,
  participationParamsSchema,
  participationRequestSchema,
  updateEventSchema,
} from "./event.schema.js";
import * as eventService from "./event.service.js";

// Errors propagate to the central error handler.

// Without a filter: active events. With organizationId: all of that
// organization's events, drafts included (members only).
export const listEvents = async (req: AuthenticatedRequest, res: Response) => {
  const { organizationId } = listEventsSchema.parse(req.query);
  if (organizationId) {
    await requireOrganizationMember(req.auth!.userId, organizationId);
    return res.status(200).json({ success: true, data: await eventService.listOrganizationEvents(organizationId) });
  }
  res.status(200).json({ success: true, data: await eventService.listActiveEvents() });
};

// Drafts look like unknown events to anyone outside the host organization.
export const getEvent = async (req: AuthenticatedRequest, res: Response) => {
  const { eventId } = eventParamsSchema.parse(req.params);
  const event = await eventService.getEvent(eventId);
  if (event.status === EventStatus.DRAFT && !(await getActiveMembership(req.auth!.userId, event.hostOrganizationId))) {
    throw new Error("EVENT_NOT_FOUND");
  }
  res.status(200).json({ success: true, data: event });
};

export const createEvent = async (req: AuthenticatedRequest, res: Response) => {
  const data = createEventSchema.parse(req.body);
  await requireOrganizationManager(req.auth!.userId, data.organizationId);
  const event = await eventService.createEvent(req.auth!.userId, data);
  res.status(201).json({ success: true, data: event });
};

export const updateEvent = async (req: AuthenticatedRequest, res: Response) => {
  const { eventId } = eventParamsSchema.parse(req.params);
  const data = updateEventSchema.parse(req.body);
  await requireOrganizationManager(req.auth!.userId, await eventService.getEventHostId(eventId));
  res.status(200).json({ success: true, data: await eventService.updateEvent(eventId, data) });
};

const hostCommand = (run: (eventId: string) => Promise<unknown>) => async (req: AuthenticatedRequest, res: Response) => {
  const { eventId } = eventParamsSchema.parse(req.params);
  await requireOrganizationManager(req.auth!.userId, await eventService.getEventHostId(eventId));
  res.status(200).json({ success: true, data: await run(eventId) });
};
export const publishEvent = hostCommand(eventService.publishEvent);
export const cancelEvent = hostCommand(eventService.cancelEvent);

export const removeParticipant = async (req: AuthenticatedRequest, res: Response) => {
  const { eventId, organizationId } = participationParamsSchema.parse(req.params);
  await requireOrganizationManager(req.auth!.userId, await eventService.getEventHostId(eventId));
  const participation = await eventService.removeParticipant(eventId, organizationId, req.auth!.userId);
  res.status(200).json({ success: true, data: participation });
};

// The participating organization leaves (its own managers only).
export const withdrawParticipation = async (req: AuthenticatedRequest, res: Response) => {
  const { eventId, organizationId } = participationParamsSchema.parse(req.params);
  await requireOrganizationManager(req.auth!.userId, organizationId);
  const participation = await eventService.withdrawParticipation(eventId, organizationId, req.auth!.userId);
  res.status(200).json({ success: true, data: participation });
};

export const completeEvent = async (req: AuthenticatedRequest, res: Response) => {
  const { eventId } = eventParamsSchema.parse(req.params);
  await requireOrganizationManager(req.auth!.userId, await eventService.getEventHostId(eventId));
  res.status(200).json({ success: true, data: await eventService.completeEvent(eventId) });
};

export const requestParticipation = async (req: AuthenticatedRequest, res: Response) => {
  const { eventId } = eventParamsSchema.parse(req.params);
  const { organizationId } = participationRequestSchema.parse(req.body);
  await requireOrganizationManager(req.auth!.userId, organizationId);
  const participation = await eventService.requestParticipation(eventId, organizationId);
  res.status(200).json({ success: true, data: participation });
};

export const listParticipations = async (req: AuthenticatedRequest, res: Response) => {
  const { eventId } = eventParamsSchema.parse(req.params);
  await requireOrganizationMember(req.auth!.userId, await eventService.getEventHostId(eventId));
  res.status(200).json({ success: true, data: await eventService.listParticipations(eventId) });
};

export const listMyParticipations = async (req: AuthenticatedRequest, res: Response) => {
  const { eventId } = eventParamsSchema.parse(req.params);
  res.status(200).json({ success: true, data: await eventService.listMyParticipations(req.auth!.userId, eventId) });
};

const review = (decision: "APPROVED" | "REJECTED") => async (req: AuthenticatedRequest, res: Response) => {
  const { eventId, organizationId } = participationParamsSchema.parse(req.params);
  await requireOrganizationManager(req.auth!.userId, await eventService.getEventHostId(eventId));
  const participation = await eventService.reviewParticipation(eventId, organizationId, req.auth!.userId, decision);
  res.status(200).json({ success: true, data: participation });
};

export const approveParticipation = review("APPROVED");
export const rejectParticipation = review("REJECTED");

export const getEventReports = async (req: AuthenticatedRequest, res: Response) => {
  const { eventId } = eventParamsSchema.parse(req.params);
  await eventService.getEvent(eventId); // 404 for unknown events
  res.status(200).json({ success: true, data: await listEventReports(req.auth!.userId, eventId) });
};
