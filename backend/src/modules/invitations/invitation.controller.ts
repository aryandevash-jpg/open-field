import type { Request, Response } from "express";
import type { AuthenticatedRequest } from "../../middleware/auth.js";
import { requireOrganizationManager } from "../organizations/organization.service.js";
import {
  createInvitationSchema,
  invitationOrganizationParamsSchema,
  invitationParamsSchema,
  invitationTokenSchema,
} from "./invitation.schema.js";
import * as invitationService from "./invitation.service.js";

export const createInvitation = async (req: AuthenticatedRequest, res: Response) => {
  const { organizationId } = invitationOrganizationParamsSchema.parse(req.params);
  const data = createInvitationSchema.parse(req.body);
  await requireOrganizationManager(req.auth!.userId, organizationId);
  res.status(201).json({ success: true, data: await invitationService.createInvitation(organizationId, req.auth!.userId, data) });
};

export const listInvitations = async (req: AuthenticatedRequest, res: Response) => {
  const { organizationId } = invitationOrganizationParamsSchema.parse(req.params);
  await requireOrganizationManager(req.auth!.userId, organizationId);
  res.status(200).json({ success: true, data: await invitationService.listInvitations(organizationId) });
};

export const revokeInvitation = async (req: AuthenticatedRequest, res: Response) => {
  const { organizationId, invitationId } = invitationParamsSchema.parse(req.params);
  await requireOrganizationManager(req.auth!.userId, organizationId);
  await invitationService.revokeInvitation(organizationId, invitationId);
  res.status(204).end();
};

export const previewInvitation = async (req: Request, res: Response) => {
  const { token } = invitationTokenSchema.parse(req.body);
  res.status(200).json({ success: true, data: await invitationService.previewInvitation(token) });
};

export const acceptInvitation = async (req: AuthenticatedRequest, res: Response) => {
  const { token } = invitationTokenSchema.parse(req.body);
  res.status(200).json({ success: true, data: await invitationService.acceptInvitation(req.auth!.userId, token) });
};
