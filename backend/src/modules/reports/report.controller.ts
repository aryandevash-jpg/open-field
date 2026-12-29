import type { Request, Response } from "express";
import type { AuthenticatedRequest } from "../../middleware/auth.js";
import {
  commentSchema,
  confirmGuestReportSchema,
  correctReportSchema,
  createGuestReportSchema,
  editReportSchema,
  createReportSchema,
  listReportsSchema,
  markDuplicateSchema,
  nearbyReportsSchema,
  opportunityParamsSchema,
  optionalReasonSchema,
  reportParamsSchema,
  requiredReasonSchema,
} from "./report.schema.js";
import { requireOrganizationMember } from "../organizations/organization.service.js";
import * as reportService from "./report.service.js";

// Errors propagate to the central error handler.

export const createReport = async (req: AuthenticatedRequest, res: Response) => {
  const data = createReportSchema.parse(req.body);
  res.status(201).json({ success: true, data: await reportService.createReport(req.auth!.userId, data) });
};

export const createGuestReport = async (req: Request, res: Response) => {
  const data = createGuestReportSchema.parse(req.body);
  res.status(202).json({ success: true, data: await reportService.createGuestReport(data) });
};

export const confirmGuestReport = async (req: Request, res: Response) => {
  const { token } = confirmGuestReportSchema.parse(req.body);
  res.status(201).json({ success: true, data: await reportService.confirmGuestReport(token) });
};

export const listReports = async (req: AuthenticatedRequest, res: Response) => {
  const filter = listReportsSchema.parse(req.query);
  res.status(200).json({ success: true, data: await reportService.listReports(req.auth!.userId, filter) });
};

export const declineOpportunity = async (req: AuthenticatedRequest, res: Response) => {
  const { reportId, organizationId } = opportunityParamsSchema.parse(req.params);
  await requireOrganizationMember(req.auth!.userId, organizationId);
  const opportunity = await reportService.declineOpportunity(reportId, organizationId);
  res.status(200).json({ success: true, data: opportunity });
};

export const getNearbyReports = async (req: AuthenticatedRequest, res: Response) => {
  const query = nearbyReportsSchema.parse(req.query);
  res.status(200).json({ success: true, data: await reportService.findNearbyReports(query) });
};

export const editReport = async (req: AuthenticatedRequest, res: Response) => {
  const { reportId } = reportParamsSchema.parse(req.params);
  const data = editReportSchema.parse(req.body);
  res.status(200).json({ success: true, data: await reportService.editReport(req.auth!.userId, reportId, data) });
};

export const correctReport = async (req: AuthenticatedRequest, res: Response) => {
  const { reportId } = reportParamsSchema.parse(req.params);
  const data = correctReportSchema.parse(req.body);
  res.status(200).json({ success: true, data: await reportService.correctReport(req.auth!.userId, reportId, data) });
};

export const subscribe = async (req: AuthenticatedRequest, res: Response) => {
  const { reportId } = reportParamsSchema.parse(req.params);
  await reportService.subscribe(req.auth!.userId, reportId);
  res.status(204).send();
};

export const unsubscribe = async (req: AuthenticatedRequest, res: Response) => {
  const { reportId } = reportParamsSchema.parse(req.params);
  await reportService.unsubscribe(req.auth!.userId, reportId);
  res.status(204).send();
};

export const getReport = async (req: AuthenticatedRequest, res: Response) => {
  const { reportId } = reportParamsSchema.parse(req.params);
  res.status(200).json({ success: true, data: await reportService.getReportForUser(req.auth!.userId, reportId) });
};

export const getReportHistory = async (req: AuthenticatedRequest, res: Response) => {
  const { reportId } = reportParamsSchema.parse(req.params);
  res.status(200).json({ success: true, data: await reportService.getReportHistory(req.auth!.userId, reportId) });
};

// Verification commands (platform admins only; enforced in the routes).

const command =
  (name: reportService.ReportCommand, bodySchema: typeof optionalReasonSchema | typeof requiredReasonSchema) =>
  async (req: AuthenticatedRequest, res: Response) => {
    const { reportId } = reportParamsSchema.parse(req.params);
    const { reason } = bodySchema.parse(req.body ?? {});
    const report = await reportService.transitionReport(reportId, req.auth!.userId, name, { reason });
    res.status(200).json({ success: true, data: report });
  };

export const startReview = command("START_REVIEW", optionalReasonSchema);
export const verifyReport = command("VERIFY", optionalReasonSchema);
export const rejectReport = command("REJECT", requiredReasonSchema);
export const requestInformation = command("REQUEST_INFORMATION", requiredReasonSchema);
export const resolveReport = command("RESOLVE", optionalReasonSchema);
export const returnToVerified = command("RETURN_TO_VERIFIED", requiredReasonSchema);
export const reopenReport = command("REOPEN", requiredReasonSchema);

export const markDuplicate = async (req: AuthenticatedRequest, res: Response) => {
  const { reportId } = reportParamsSchema.parse(req.params);
  const { duplicateOfReportId, reason } = markDuplicateSchema.parse(req.body);
  const report = await reportService.transitionReport(reportId, req.auth!.userId, "MARK_DUPLICATE", {
    reason,
    duplicateOfReportId,
  });
  res.status(200).json({ success: true, data: report });
};

export const listComments = async (req: AuthenticatedRequest, res: Response) => {
  const { reportId } = reportParamsSchema.parse(req.params);
  res.status(200).json({ success: true, data: await reportService.listComments(req.auth!.userId, reportId) });
};

export const addComment = async (req: AuthenticatedRequest, res: Response) => {
  const { reportId } = reportParamsSchema.parse(req.params);
  const { body } = commentSchema.parse(req.body);
  res.status(201).json({ success: true, data: await reportService.addComment(req.auth!.userId, reportId, body) });
};
