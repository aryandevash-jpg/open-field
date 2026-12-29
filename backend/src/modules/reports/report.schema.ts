import { z } from "zod";
import { ReportStatus } from "../../generated/prisma/client.js";

export const MAX_MEDIA_PER_REPORT = 10;

// A photo is either an external URL or the key of a file uploaded through
// POST /api/v1/uploads.
export const mediaInputSchema = z.union([
  z.object({ key: z.string().max(200) }),
  z.object({
    url: z.url({ protocol: /^https?$/ }).max(2_048),
    contentType: z.string().trim().max(100).optional(),
  }),
]);
export type MediaInput = z.infer<typeof mediaInputSchema>;

export const createReportSchema = z.object({
  title: z.string().trim().min(3).max(160),
  description: z.string().trim().min(1).max(5_000),
  categoryId: z.uuid(),
  location: z.object({
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
  }),
  eventId: z.uuid().optional(),
  media: z.array(mediaInputSchema).max(MAX_MEDIA_PER_REPORT).default([]),
});

// Guest reports are always independent (no eventId) and require an email that
// must be verified via a one-time Resend link before the report is published.
export const createGuestReportSchema = z.object({
  title: z.string().trim().min(3).max(160),
  description: z.string().trim().min(1).max(5_000),
  categoryId: z.uuid(),
  location: z.object({
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
  }),
  email: z.email().trim().toLowerCase().max(254),
  name: z.string().trim().min(1).max(100).optional(),
  media: z.array(mediaInputSchema).max(MAX_MEDIA_PER_REPORT).default([]),
});

export const confirmGuestReportSchema = z.object({
  token: z.string().trim().min(10).max(200),
});

// Duplicate suggestions: open reports of the same category near a point.
export const nearbyReportsSchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  categoryId: z.uuid(),
  excludeReportId: z.uuid().optional(),
});

const locationSchema = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) });

// Submitter edit: send the `version` you loaded; at least one change.
export const editReportSchema = z
  .object({
    expectedVersion: z.number().int().min(1),
    title: z.string().trim().min(3).max(160).optional(),
    description: z.string().trim().min(1).max(5_000).optional(),
    categoryId: z.uuid().optional(),
    location: locationSchema.optional(),
    addMedia: z.array(mediaInputSchema).max(MAX_MEDIA_PER_REPORT).default([]),
  })
  .refine(
    (data) => data.title !== undefined || data.description !== undefined || data.categoryId !== undefined || data.location !== undefined || data.addMedia.length > 0,
    { message: "Nothing to change" }
  );

// Verifier correction: category and/or location, always with a reason.
export const correctReportSchema = z
  .object({
    categoryId: z.uuid().optional(),
    location: locationSchema.optional(),
    reason: z.string().trim().min(3).max(1_000),
  })
  .refine((data) => data.categoryId !== undefined || data.location !== undefined, { message: "Provide categoryId and/or location" });

export const reportParamsSchema = z.object({ reportId: z.uuid() });

// Decline an opportunity: /opportunities/:reportId/:organizationId/decline
export const opportunityParamsSchema = z.object({ reportId: z.uuid(), organizationId: z.uuid() });

export const listReportsSchema = z.object({
  status: z.enum(ReportStatus).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: z.string().max(200).optional(),
});

export const optionalReasonSchema = z.object({ reason: z.string().trim().min(3).max(1_000).optional() });

// Rejecting or sending a report back to the reporter must say why.
export const requiredReasonSchema = z.object({ reason: z.string().trim().min(3).max(1_000) });

export const markDuplicateSchema = z.object({
  duplicateOfReportId: z.uuid(),
  reason: z.string().trim().min(3).max(1_000).optional(),
});

export const commentSchema = z.object({ body: z.string().trim().min(1).max(2_000) });
