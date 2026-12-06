import type { Response } from "express";
import type { AuthenticatedRequest } from "../../middleware/auth.js";
import {
  addMemberSchema,
  addTeamMemberSchema,
  categoryCapabilityParamsSchema,
  createOrganizationSchema,
  createServiceAreaSchema,
  createTeamSchema,
  organizationParamsSchema,
  serviceAreaParamsSchema,
  memberParamsSchema,
  teamMemberParamsSchema,
  teamParamsSchema,
  updateMemberSchema,
  updateOrganizationSchema,
  updateTeamSchema,
} from "./organization.schema.js";
import * as organizationService from "./organization.service.js";
import { listOrganizationAssignments } from "../assignments/assignment.service.js";

// Validation (ZodError) and service errors propagate to the central error
// handler in src/middleware/error-handler.ts.

export const createOrganization = async (req: AuthenticatedRequest, res: Response) => {
  const data = createOrganizationSchema.parse(req.body);
  const organization = await organizationService.createOrganization(req.auth!.userId, data);
  res.status(201).json({ success: true, data: organization });
};

export const addMember = async (req: AuthenticatedRequest, res: Response) => {
  const { organizationId } = organizationParamsSchema.parse(req.params);
  const data = addMemberSchema.parse(req.body);
  await organizationService.requireOrganizationManager(req.auth!.userId, organizationId);
  const membership = await organizationService.addMember(organizationId, data);
  res.status(201).json({ success: true, data: membership });
};

export const createTeam = async (req: AuthenticatedRequest, res: Response) => {
  const { organizationId } = organizationParamsSchema.parse(req.params);
  const { name } = createTeamSchema.parse(req.body);
  await organizationService.requireOrganizationManager(req.auth!.userId, organizationId);
  const team = await organizationService.createTeam(organizationId, req.auth!.userId, name);
  res.status(201).json({ success: true, data: team });
};

export const addTeamMember = async (req: AuthenticatedRequest, res: Response) => {
  const { organizationId, teamId } = teamParamsSchema.parse(req.params);
  const data = addTeamMemberSchema.parse(req.body);
  await organizationService.requireOrganizationManager(req.auth!.userId, organizationId);
  const teamMembership = await organizationService.addTeamMember(organizationId, teamId, data);
  res.status(201).json({ success: true, data: teamMembership });
};

export const updateOrganization = async (req: AuthenticatedRequest, res: Response) => {
  const { organizationId } = organizationParamsSchema.parse(req.params);
  const data = updateOrganizationSchema.parse(req.body);
  await organizationService.requireOrganizationManager(req.auth!.userId, organizationId);
  res.status(200).json({ success: true, data: await organizationService.updateOrganization(organizationId, data) });
};

const setActive = (isActive: boolean) => async (req: AuthenticatedRequest, res: Response) => {
  const { organizationId } = organizationParamsSchema.parse(req.params);
  const membership = await organizationService.requireOrganizationMember(req.auth!.userId, organizationId);
  if (membership.role !== "OWNER") throw new Error("FORBIDDEN");
  res.status(200).json({ success: true, data: await organizationService.setOrganizationActive(organizationId, isActive) });
};
export const deactivateOrganization = setActive(false);
export const reactivateOrganization = setActive(true);

export const updateMember = async (req: AuthenticatedRequest, res: Response) => {
  const { organizationId, userId } = memberParamsSchema.parse(req.params);
  const { role } = updateMemberSchema.parse(req.body);
  const membership = await organizationService.changeMemberRole(req.auth!.userId, organizationId, userId, role);
  res.status(200).json({ success: true, data: membership });
};

export const removeMember = async (req: AuthenticatedRequest, res: Response) => {
  const { organizationId, userId } = memberParamsSchema.parse(req.params);
  await organizationService.removeMember(req.auth!.userId, organizationId, userId);
  res.status(204).send();
};

export const updateTeam = async (req: AuthenticatedRequest, res: Response) => {
  const { organizationId, teamId } = teamParamsSchema.parse(req.params);
  const data = updateTeamSchema.parse(req.body);
  await organizationService.requireOrganizationManager(req.auth!.userId, organizationId);
  res.status(200).json({ success: true, data: await organizationService.updateTeam(organizationId, teamId, data) });
};

export const removeTeamMember = async (req: AuthenticatedRequest, res: Response) => {
  const { organizationId, teamId, membershipId } = teamMemberParamsSchema.parse(req.params);
  await organizationService.requireOrganizationManager(req.auth!.userId, organizationId);
  await organizationService.removeTeamMember(organizationId, teamId, membershipId);
  res.status(204).send();
};

export const listCategoryCapabilities = async (req: AuthenticatedRequest, res: Response) => {
  const { organizationId } = organizationParamsSchema.parse(req.params);
  await organizationService.requireOrganizationMember(req.auth!.userId, organizationId);
  const capabilities = await organizationService.listCategoryCapabilities(organizationId);
  res.status(200).json({ success: true, data: capabilities });
};

export const addCategoryCapability = async (req: AuthenticatedRequest, res: Response) => {
  const { organizationId, categoryId } = categoryCapabilityParamsSchema.parse(req.params);
  await organizationService.requireOrganizationManager(req.auth!.userId, organizationId);
  const capability = await organizationService.addCategoryCapability(organizationId, categoryId);
  res.status(200).json({ success: true, data: capability });
};

export const removeCategoryCapability = async (req: AuthenticatedRequest, res: Response) => {
  const { organizationId, categoryId } = categoryCapabilityParamsSchema.parse(req.params);
  await organizationService.requireOrganizationManager(req.auth!.userId, organizationId);
  await organizationService.removeCategoryCapability(organizationId, categoryId);
  res.status(204).send();
};

export const listServiceAreas = async (req: AuthenticatedRequest, res: Response) => {
  const { organizationId } = organizationParamsSchema.parse(req.params);
  await organizationService.requireOrganizationMember(req.auth!.userId, organizationId);
  const areas = await organizationService.listServiceAreas(organizationId);
  res.status(200).json({ success: true, data: areas });
};

export const createServiceArea = async (req: AuthenticatedRequest, res: Response) => {
  const { organizationId } = organizationParamsSchema.parse(req.params);
  const data = createServiceAreaSchema.parse(req.body);
  await organizationService.requireOrganizationManager(req.auth!.userId, organizationId);
  const area = await organizationService.createServiceArea(organizationId, data);
  res.status(201).json({ success: true, data: area });
};

export const removeServiceArea = async (req: AuthenticatedRequest, res: Response) => {
  const { organizationId, areaId } = serviceAreaParamsSchema.parse(req.params);
  await organizationService.requireOrganizationManager(req.auth!.userId, organizationId);
  await organizationService.removeServiceArea(organizationId, areaId);
  res.status(204).send();
};

export const listMyOrganizations = async (req: AuthenticatedRequest, res: Response) => {
  res.status(200).json({ success: true, data: await organizationService.listMyOrganizations(req.auth!.userId) });
};

export const getOrganization = async (req: AuthenticatedRequest, res: Response) => {
  const { organizationId } = organizationParamsSchema.parse(req.params);
  const membership = await organizationService.requireOrganizationMember(req.auth!.userId, organizationId);
  const organization = await organizationService.getOrganizationDetail(organizationId);
  res.status(200).json({ success: true, data: { ...organization, myRole: membership.role, myMembershipId: membership.id } });
};

export const listAssignments = async (req: AuthenticatedRequest, res: Response) => {
  const { organizationId } = organizationParamsSchema.parse(req.params);
  await organizationService.requireOrganizationMember(req.auth!.userId, organizationId);
  res.status(200).json({ success: true, data: await listOrganizationAssignments(organizationId) });
};

export const listOtherOrganizations = async (req: AuthenticatedRequest, res: Response) => {
  const { organizationId } = organizationParamsSchema.parse(req.params);
  await organizationService.requireOrganizationMember(req.auth!.userId, organizationId);
  res.status(200).json({ success: true, data: await organizationService.listOtherOrganizations(organizationId) });
};
