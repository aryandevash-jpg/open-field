import { Router } from "express";
import { requireAuth } from "../../middleware/auth.js";
import { acceptInvitation, previewInvitation } from "./invitation.controller.js";

// The invitee's side. The organization's side (create, list, revoke) lives
// under /organizations/:organizationId/invitations.
const router = Router();

// Public: the link holder sees who invited them before signing up or in.
router.post("/preview", previewInvitation);
router.post("/accept", requireAuth, acceptInvitation);

export default router;
