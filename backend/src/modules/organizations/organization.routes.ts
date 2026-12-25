import { Router } from "express";
import { requireAuth } from "../../middleware/auth.js";
import {
  addCategoryCapability,
  addMember,
  addTeamMember,
  createOrganization,
  createServiceArea,
  createTeam,
  deactivateOrganization,
  getOrganization,
  listAssignments,
  listCategoryCapabilities,
  listMyOrganizations,
  listOtherOrganizations,
  listServiceAreas,
  reactivateOrganization,
  removeCategoryCapability,
  removeMember,
  removeServiceArea,
  removeTeamMember,
  updateMember,
  updateOrganization,
  updateTeam,
} from "./organization.controller.js";
import { createInvitation, listInvitations, revokeInvitation } from "../invitations/invitation.controller.js";

const router = Router();

router.get("/", requireAuth, listMyOrganizations);
router.post("/", requireAuth, createOrganization);
router.get("/:organizationId", requireAuth, getOrganization);
router.get("/:organizationId/assignments", requireAuth, listAssignments);
router.get("/:organizationId/other-organizations", requireAuth, listOtherOrganizations);
router.patch("/:organizationId", requireAuth, updateOrganization);
router.post("/:organizationId/deactivate", requireAuth, deactivateOrganization);
router.post("/:organizationId/reactivate", requireAuth, reactivateOrganization);
router.post("/:organizationId/members", requireAuth, addMember);
router.patch("/:organizationId/members/:userId", requireAuth, updateMember);
// Managers remove others; anyone may remove themselves (leave).
router.delete("/:organizationId/members/:userId", requireAuth, removeMember);
// Email invitations (works for people without an account yet).
router.get("/:organizationId/invitations", requireAuth, listInvitations);
router.post("/:organizationId/invitations", requireAuth, createInvitation);
router.delete("/:organizationId/invitations/:invitationId", requireAuth, revokeInvitation);
router.post("/:organizationId/teams", requireAuth, createTeam);
router.patch("/:organizationId/teams/:teamId", requireAuth, updateTeam);
router.post("/:organizationId/teams/:teamId/members", requireAuth, addTeamMember);
router.delete("/:organizationId/teams/:teamId/members/:membershipId", requireAuth, removeTeamMember);

// Category capabilities (PUT/DELETE are idempotent)
router.get("/:organizationId/categories", requireAuth, listCategoryCapabilities);
router.put("/:organizationId/categories/:categoryId", requireAuth, addCategoryCapability);
router.delete("/:organizationId/categories/:categoryId", requireAuth, removeCategoryCapability);

// Service areas (DELETE is soft and idempotent)
router.get("/:organizationId/service-areas", requireAuth, listServiceAreas);
router.post("/:organizationId/service-areas", requireAuth, createServiceArea);
router.delete("/:organizationId/service-areas/:areaId", requireAuth, removeServiceArea);

export default router;
