import { Router } from "express";
import { requireAuth } from "../../middleware/auth.js";
import {
  approveParticipation,
  cancelEvent,
  completeEvent,
  createEvent,
  getEvent,
  getEventReports,
  listEvents,
  listMyParticipations,
  listParticipations,
  publishEvent,
  rejectParticipation,
  removeParticipant,
  requestParticipation,
  updateEvent,
  withdrawParticipation,
} from "./event.controller.js";

const router = Router();

router.get("/", requireAuth, listEvents);
router.post("/", requireAuth, createEvent);
router.get("/:eventId", requireAuth, getEvent);
router.patch("/:eventId", requireAuth, updateEvent);
router.post("/:eventId/publish", requireAuth, publishEvent);
router.post("/:eventId/complete", requireAuth, completeEvent);
router.post("/:eventId/cancel", requireAuth, cancelEvent);

router.post("/:eventId/participation-requests", requireAuth, requestParticipation);
router.get("/:eventId/participations", requireAuth, listParticipations);
router.get("/:eventId/my-participations", requireAuth, listMyParticipations);
router.post("/:eventId/participations/:organizationId/approve", requireAuth, approveParticipation);
router.post("/:eventId/participations/:organizationId/reject", requireAuth, rejectParticipation);
router.post("/:eventId/participations/:organizationId/remove", requireAuth, removeParticipant);
router.post("/:eventId/participations/:organizationId/withdraw", requireAuth, withdrawParticipation);

router.get("/:eventId/reports", requireAuth, getEventReports);

export default router;
