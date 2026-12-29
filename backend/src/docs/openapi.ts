import { z } from "zod";
import { errorResponses } from "../middleware/error-handler.js";
import { completeAssignmentSchema, claimSchema, opportunitiesQuerySchema, transferSchema } from "../modules/assignments/assignment.schema.js";
import {
  changeEmailSchema,
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  tokenSchema,
  updateProfileSchema,
} from "../modules/auth/auth.schema.js";
import {
  createCategorySchema,
  listCategoriesSchema,
  setCategoryStatusSchema,
  updateCategorySchema,
} from "../modules/category/category.schema.js";
import {
  inviteSchema as inviteOrganizationSchema,
  listSchema as listCollaborationsSchema,
  nominateSchema as nominateTeamSchema,
} from "../modules/collaborations/collaboration.controller.js";
import { createEventSchema, listEventsSchema, participationRequestSchema, updateEventSchema } from "../modules/events/event.schema.js";
import { feedQuerySchema } from "../modules/feed/feed.routes.js";
import { createInvitationSchema, invitationTokenSchema } from "../modules/invitations/invitation.schema.js";
import { listSchema as listNotificationsSchema } from "../modules/notifications/notification.controller.js";
import {
  addMemberSchema,
  addTeamMemberSchema,
  createOrganizationSchema,
  createServiceAreaSchema,
  createTeamSchema,
  updateMemberSchema,
  updateOrganizationSchema,
  updateTeamSchema,
} from "../modules/organizations/organization.schema.js";
import {
  commentSchema,
  confirmGuestReportSchema,
  correctReportSchema,
  createGuestReportSchema,
  createReportSchema,
  editReportSchema,
  listReportsSchema,
  markDuplicateSchema,
  nearbyReportsSchema,
  optionalReasonSchema,
  requiredReasonSchema,
} from "../modules/reports/report.schema.js";
import { createUploadSchema } from "../modules/uploads/upload.routes.js";

// OpenAPI 3.1 document for the API, served by Swagger UI at /api/docs.
//
// Request bodies and query parameters are generated from the same zod
// schemas the controllers validate with, and the error-code table from the
// error handler, so they cannot drift from the code. tests/unit/openapi.test.ts
// fails when a route is added without an entry here (or an entry has no route),
// or when an entry's access level does not match the route's middleware.
//
// Responses are described in words: every success is `{ success: true, data }`
// (or an empty 204), every failure `{ success: false, code, message }`.

export type Access = "public" | "user" | "admin";
type Method = "get" | "post" | "put" | "patch" | "delete";
type Schema = z.ZodType;

export type Operation = {
  method: Method;
  path: string; // Express style, e.g. /api/v1/reports/:reportId
  tag: string;
  summary: string;
  description?: string;
  access: Access;
  body?: Schema;
  query?: Schema;
  status?: 200 | 201 | 202 | 204;
  returns?: string;
};

const R = "/api/v1";

// prettier-ignore
export const operations: Operation[] = [
  // Auth
  { method: "post", path: `${R}/auth/register`, tag: "Auth", summary: "Create an account", description: "Sends a verification email.", access: "public", body: registerSchema, status: 201, returns: "The new user (no password hash)." },
  { method: "post", path: `${R}/auth/login`, tag: "Auth", summary: "Sign in", description: "Sets the httpOnly session cookies `of_at` (15 min) and `of_rt` (30 days, path /api/v1/auth). Also returns a bearer `token` for API clients.", access: "public", body: loginSchema, returns: "`{ user, token }`." },
  { method: "get", path: `${R}/auth/me`, tag: "Account", summary: "The signed-in user", access: "user", returns: "`{ id, name, email, isPlatformAdmin, emailVerifiedAt, emailNotifications, createdAt }`." },
  { method: "patch", path: `${R}/auth/me`, tag: "Account", summary: "Edit your profile", description: "Name and/or `emailNotifications` (email copies of report updates).", access: "user", body: updateProfileSchema },
  { method: "post", path: `${R}/auth/me/password`, tag: "Account", summary: "Change your password", description: "Needs the current password. Every other device is signed out and all older tokens stop working; this device gets fresh cookies and a new bearer `token`.", access: "user", body: changePasswordSchema, returns: "`{ token }`." },
  { method: "post", path: `${R}/auth/me/email`, tag: "Account", summary: "Change your email", description: "Needs the current password. A confirmation link goes to the new address; the change happens when it is opened.", access: "user", body: changeEmailSchema, status: 202 },
  { method: "post", path: `${R}/auth/me/verification-email`, tag: "Account", summary: "Resend the verification email", access: "user", status: 202 },
  { method: "post", path: `${R}/auth/verify-email`, tag: "Account", summary: "Confirm an email link", description: "Verifies the current address, or switches to a new one, depending on the link.", access: "public", body: tokenSchema, returns: "`{ email, changed }`." },
  { method: "post", path: `${R}/auth/forgot-password`, tag: "Account", summary: "Ask for a password reset link", description: "Always 202, whether or not the address has an account.", access: "public", body: forgotPasswordSchema, status: 202 },
  { method: "post", path: `${R}/auth/reset-password`, tag: "Account", summary: "Set a new password from a reset link", description: "Signs out every device and marks the email verified.", access: "public", body: resetPasswordSchema, status: 204 },
  { method: "get", path: `${R}/auth/sessions`, tag: "Account", summary: "Signed-in devices", description: "One entry per device; `current` marks this one (cookie sessions).", access: "user" },
  { method: "delete", path: `${R}/auth/sessions/:sessionId`, tag: "Account", summary: "Sign out a device", description: "It can no longer refresh; its current access cookie lasts at most 15 minutes.", access: "user", status: 204 },
  { method: "post", path: `${R}/auth/sessions/revoke-all`, tag: "Account", summary: "Sign out everywhere", description: "Every token of yours stops working at once, including this device's.", access: "user", status: 204 },
  { method: "post", path: `${R}/auth/refresh`, tag: "Auth", summary: "Rotate the session cookies", description: "Exchanges the `of_rt` cookie for new cookies. Reusing an already-rotated refresh token revokes the whole session (`SESSION_REVOKED`).", access: "public", status: 204 },
  { method: "post", path: `${R}/auth/logout`, tag: "Auth", summary: "Sign out", description: "Revokes the refresh token family and clears the cookies.", access: "public", status: 204 },

  // Organizations
  { method: "get", path: `${R}/organizations`, tag: "Organizations", summary: "My organizations", access: "user", returns: "Active memberships with the organization and my role." },
  { method: "post", path: `${R}/organizations`, tag: "Organizations", summary: "Create an organization", description: "The creator becomes its owner.", access: "user", body: createOrganizationSchema, status: 201 },
  { method: "get", path: `${R}/organizations/:organizationId`, tag: "Organizations", summary: "Organization detail", description: "Members only. Includes active members, active teams with their members, `myRole` and `myMembershipId`.", access: "user" },
  { method: "patch", path: `${R}/organizations/:organizationId`, tag: "Organizations", summary: "Edit name or description", access: "user", description: "Owners and admins.", body: updateOrganizationSchema },
  { method: "post", path: `${R}/organizations/:organizationId/deactivate`, tag: "Organizations", summary: "Deactivate the organization", description: "Owners only. Hidden from listings and matching; data is kept.", access: "user" },
  { method: "post", path: `${R}/organizations/:organizationId/reactivate`, tag: "Organizations", summary: "Reactivate the organization", description: "Owners only.", access: "user" },
  { method: "get", path: `${R}/organizations/:organizationId/assignments`, tag: "Organizations", summary: "The organization's assignments", description: "Members only. Newest first, with report and team.", access: "user" },
  { method: "get", path: `${R}/organizations/:organizationId/other-organizations`, tag: "Organizations", summary: "Other active organizations", description: "For collaboration invite pickers.", access: "user" },
  { method: "post", path: `${R}/organizations/:organizationId/members`, tag: "Members & teams", summary: "Add a member", description: "Owners and admins. Identify the person by `userId` or `email`. Re-adding a removed member reactivates them.", access: "user", body: addMemberSchema, status: 201 },
  { method: "patch", path: `${R}/organizations/:organizationId/members/:userId`, tag: "Members & teams", summary: "Change a member's role", description: "Owners and admins; only owners grant or remove OWNER. The last owner cannot be demoted (`LAST_OWNER`).", access: "user", body: updateMemberSchema },
  { method: "delete", path: `${R}/organizations/:organizationId/members/:userId`, tag: "Members & teams", summary: "Remove a member, or leave", description: "Managers remove others; anyone may remove themselves. Their team memberships are removed too. The last owner cannot leave.", access: "user", status: 204 },
  { method: "get", path: `${R}/organizations/:organizationId/invitations`, tag: "Members & teams", summary: "Open email invitations", description: "Owners and admins. Not yet accepted, revoked or expired.", access: "user" },
  { method: "post", path: `${R}/organizations/:organizationId/invitations`, tag: "Members & teams", summary: "Invite by email", description: "Owners and admins. Works for people without an account. Emails a link valid for 7 days; inviting the same address again replaces the previous link.", access: "user", body: createInvitationSchema, status: 201 },
  { method: "delete", path: `${R}/organizations/:organizationId/invitations/:invitationId`, tag: "Members & teams", summary: "Revoke an invitation", description: "Owners and admins. Idempotent.", access: "user", status: 204 },
  { method: "post", path: `${R}/invitations/preview`, tag: "Members & teams", summary: "Look at an invitation", description: "For the link holder: organization, role, invited email, inviter and whether that email already has an account.", access: "public", body: invitationTokenSchema },
  { method: "post", path: `${R}/invitations/accept`, tag: "Members & teams", summary: "Accept an invitation", description: "The signed-in user's email must match the invitation (`INVITATION_EMAIL_MISMATCH`). Adds or reactivates the membership and marks the email verified.", access: "user", body: invitationTokenSchema },
  { method: "post", path: `${R}/organizations/:organizationId/teams`, tag: "Members & teams", summary: "Create a team", description: "Owners and admins.", access: "user", body: createTeamSchema, status: 201 },
  { method: "patch", path: `${R}/organizations/:organizationId/teams/:teamId`, tag: "Members & teams", summary: "Rename or (de)activate a team", description: "Owners and admins. A team with active assignments cannot be deactivated.", access: "user", body: updateTeamSchema },
  { method: "post", path: `${R}/organizations/:organizationId/teams/:teamId/members`, tag: "Members & teams", summary: "Add a member to a team", description: "Owners and admins. `membershipId` is the organization membership id.", access: "user", body: addTeamMemberSchema, status: 201 },
  { method: "delete", path: `${R}/organizations/:organizationId/teams/:teamId/members/:membershipId`, tag: "Members & teams", summary: "Remove a member from a team", description: "Owners and admins. Idempotent.", access: "user", status: 204 },
  { method: "get", path: `${R}/organizations/:organizationId/categories`, tag: "Capabilities & areas", summary: "Categories the organization handles", access: "user" },
  { method: "put", path: `${R}/organizations/:organizationId/categories/:categoryId`, tag: "Capabilities & areas", summary: "Add a category capability", description: "Owners and admins. Idempotent; the category must be active.", access: "user" },
  { method: "delete", path: `${R}/organizations/:organizationId/categories/:categoryId`, tag: "Capabilities & areas", summary: "Remove a category capability", description: "Owners and admins. Idempotent.", access: "user", status: 204 },
  { method: "get", path: `${R}/organizations/:organizationId/service-areas`, tag: "Capabilities & areas", summary: "Service areas", description: "Members only. Areas as GeoJSON MultiPolygons.", access: "user" },
  { method: "post", path: `${R}/organizations/:organizationId/service-areas`, tag: "Capabilities & areas", summary: "Add a service area", description: "Owners and admins. GeoJSON Polygon or MultiPolygon, [lng, lat] positions, closed rings.", access: "user", body: createServiceAreaSchema, status: 201 },
  { method: "delete", path: `${R}/organizations/:organizationId/service-areas/:areaId`, tag: "Capabilities & areas", summary: "Remove a service area", description: "Owners and admins. Soft and idempotent.", access: "user", status: 204 },

  // Categories
  { method: "get", path: `${R}/categories/public`, tag: "Categories", summary: "List active categories (public)", description: "Used by the guest reporting form.", access: "public", query: listCategoriesSchema },
  { method: "get", path: `${R}/categories`, tag: "Categories", summary: "List categories", access: "user", query: listCategoriesSchema },
  { method: "get", path: `${R}/categories/:id`, tag: "Categories", summary: "Get a category", access: "user" },
  { method: "post", path: `${R}/categories`, tag: "Categories", summary: "Create a category", access: "admin", body: createCategorySchema, status: 201 },
  { method: "patch", path: `${R}/categories/:id`, tag: "Categories", summary: "Edit or move a category", access: "admin", body: updateCategorySchema },
  { method: "patch", path: `${R}/categories/:id/status`, tag: "Categories", summary: "Activate or deactivate a category", description: "A parent cannot be deactivated while it has active children, and a child cannot be active under an inactive parent.", access: "admin", body: setCategoryStatusSchema },

  // Events
  { method: "get", path: `${R}/events`, tag: "Events", summary: "List events", description: "Without a filter: active events. With `organizationId`: all of that organization's events, drafts included (members only).", access: "user", query: listEventsSchema },
  { method: "post", path: `${R}/events`, tag: "Events", summary: "Create an event", description: "Owners and admins of the host organization. `draft: true` keeps it private until published. Optional meeting point: `location` and `locationName`.", access: "user", body: createEventSchema, status: 201 },
  { method: "get", path: `${R}/events/:eventId`, tag: "Events", summary: "Get an event", description: "Drafts are visible only to host members.", access: "user" },
  { method: "patch", path: `${R}/events/:eventId`, tag: "Events", summary: "Edit event details", description: "Host owners and admins, while DRAFT or ACTIVE. `location: null` removes the meeting point and its name.", access: "user", body: updateEventSchema },
  { method: "post", path: `${R}/events/:eventId/publish`, tag: "Events", summary: "Publish a draft", description: "DRAFT → ACTIVE.", access: "user" },
  { method: "post", path: `${R}/events/:eventId/complete`, tag: "Events", summary: "Complete an event", description: "ACTIVE → COMPLETED.", access: "user" },
  { method: "post", path: `${R}/events/:eventId/cancel`, tag: "Events", summary: "Cancel an event", description: "DRAFT or ACTIVE → CANCELLED. Participants are notified.", access: "user" },
  { method: "post", path: `${R}/events/:eventId/participation-requests`, tag: "Events", summary: "Ask to participate", description: "Owners and admins of the requesting organization; the event must be ACTIVE. Idempotent.", access: "user", body: participationRequestSchema },
  { method: "get", path: `${R}/events/:eventId/participations`, tag: "Events", summary: "Participation requests", description: "Host members only.", access: "user" },
  { method: "post", path: `${R}/events/:eventId/participations/:organizationId/approve`, tag: "Events", summary: "Approve a participation request", access: "user" },
  { method: "post", path: `${R}/events/:eventId/participations/:organizationId/reject`, tag: "Events", summary: "Reject a participation request", access: "user" },
  { method: "post", path: `${R}/events/:eventId/participations/:organizationId/remove`, tag: "Events", summary: "Remove a participant", description: "PENDING or APPROVED → REMOVED; access to the event's reports stops at once.", access: "user" },
  { method: "post", path: `${R}/events/:eventId/participations/:organizationId/withdraw`, tag: "Events", summary: "Leave an event", description: "Owners and admins of the participating organization. PENDING or APPROVED → WITHDRAWN; access to the event's reports stops at once. Asking again reopens it as PENDING.", access: "user" },
  { method: "get", path: `${R}/events/:eventId/my-participations`, tag: "Events", summary: "Your organizations' participation", description: "Participation rows of organizations the user belongs to, any status.", access: "user" },
  { method: "get", path: `${R}/events/:eventId/reports`, tag: "Events", summary: "The event's reports", description: "Host members and approved participants.", access: "user" },

  // Reports
  { method: "post", path: `${R}/reports`, tag: "Reports", summary: "Submit a report", description: "Requires a verified email (`EMAIL_NOT_VERIFIED`). `media` items are `{ url }` (external link) or `{ key }` (from POST /uploads).", access: "user", body: createReportSchema, status: 201 },
  { method: "post", path: `${R}/reports/guest`, tag: "Reports", summary: "Submit a guest report (pending email verification)", description: "Independent reports only (no `eventId`). `media` items are `{ url }` or `{ key }` from `POST /uploads/guest`. Stages the report and emails a confirmation link; nothing enters the queue until confirmed.", access: "public", body: createGuestReportSchema, status: 202, returns: "`{ message, expiresAt }`." },
  { method: "post", path: `${R}/reports/guest/confirm`, tag: "Reports", summary: "Confirm a guest report email link", description: "Publishes the staged guest report as `SUBMITTED`.", access: "public", body: confirmGuestReportSchema, status: 201, returns: "`{ id, title, status, createdAt }`." },
  { method: "get", path: `${R}/reports`, tag: "Reports", summary: "List reports", description: "Your own reports; platform admins see all. Newest first, cursor-paginated.", access: "user", query: listReportsSchema, returns: "`{ items, nextCursor }`." },
  { method: "get", path: `${R}/reports/nearby`, tag: "Reports", summary: "Nearby open reports (duplicate suggestions)", description: "Same category, within 150 m, last 30 days. Summaries only.", access: "user", query: nearbyReportsSchema },
  { method: "get", path: `${R}/reports/opportunities`, tag: "Assignments", summary: "Reports an organization can claim", description: "Coordinators of the organization. Fetching the list marks the open ones VIEWED; only still-OPEN ones are returned.", access: "user", query: opportunitiesQuerySchema },
  { method: "post", path: `${R}/reports/opportunities/:reportId/:organizationId/decline`, tag: "Assignments", summary: "Decline an opportunity", description: "A member of the organization. The row is kept but drops out of the open list.", access: "user" },
  { method: "get", path: `${R}/reports/:reportId`, tag: "Reports", summary: "Get a report", description: "Visible to the submitter, involved organizations, event viewers and admins; otherwise `REPORT_NOT_FOUND`. Uploaded photos come back as short-lived signed URLs.", access: "user", returns: "The report with `media` and `isSubscribed`." },
  { method: "patch", path: `${R}/reports/:reportId`, tag: "Reports", summary: "Edit your report", description: "Submitter only, while SUBMITTED. Send the `version` you loaded as `expectedVersion`; a stale one gives `REPORT_VERSION_CONFLICT`.", access: "user", body: editReportSchema },
  { method: "get", path: `${R}/reports/:reportId/history`, tag: "Reports", summary: "Report history", access: "user" },
  { method: "put", path: `${R}/reports/:reportId/subscription`, tag: "Reports", summary: "Follow a report", description: "Anyone who can view it. Idempotent.", access: "user", status: 204 },
  { method: "delete", path: `${R}/reports/:reportId/subscription`, tag: "Reports", summary: "Unfollow a report", access: "user", status: 204 },
  { method: "get", path: `${R}/reports/:reportId/comments`, tag: "Reports", summary: "Comments", access: "user" },
  { method: "post", path: `${R}/reports/:reportId/comments`, tag: "Reports", summary: "Add a comment", access: "user", body: commentSchema, status: 201 },
  { method: "post", path: `${R}/reports/:reportId/start-review`, tag: "Verification", summary: "Start review", description: "SUBMITTED or REOPENED → UNDER_REVIEW.", access: "admin", body: optionalReasonSchema },
  { method: "post", path: `${R}/reports/:reportId/verify`, tag: "Verification", summary: "Verify", description: "UNDER_REVIEW or REOPENED → VERIFIED. Independent reports are offered to matching organizations.", access: "admin", body: optionalReasonSchema },
  { method: "post", path: `${R}/reports/:reportId/reject`, tag: "Verification", summary: "Reject", access: "admin", body: requiredReasonSchema },
  { method: "post", path: `${R}/reports/:reportId/request-information`, tag: "Verification", summary: "Ask the reporter for more information", description: "UNDER_REVIEW → SUBMITTED.", access: "admin", body: requiredReasonSchema },
  { method: "post", path: `${R}/reports/:reportId/mark-duplicate`, tag: "Verification", summary: "Mark as a duplicate", access: "admin", body: markDuplicateSchema },
  { method: "post", path: `${R}/reports/:reportId/resolve`, tag: "Verification", summary: "Approve the resolution", description: "RESOLUTION_PENDING → RESOLVED.", access: "admin", body: optionalReasonSchema },
  { method: "post", path: `${R}/reports/:reportId/return-to-verified`, tag: "Verification", summary: "Send back for more work", description: "RESOLUTION_PENDING → VERIFIED.", access: "admin", body: requiredReasonSchema },
  { method: "post", path: `${R}/reports/:reportId/reopen`, tag: "Verification", summary: "Reopen", description: "RESOLVED → REOPENED.", access: "admin", body: requiredReasonSchema },
  { method: "post", path: `${R}/reports/:reportId/correct`, tag: "Verification", summary: "Correct category or location", description: "Before verification only; the reason is recorded and the reporter notified.", access: "admin", body: correctReportSchema },

  // Assignments
  { method: "post", path: `${R}/reports/:reportId/assignments/claim`, tag: "Assignments", summary: "Claim a verified report for a team", description: "Coordinators. One active assignment per report (`REPORT_ALREADY_CLAIMED`). Work must start within 24 h.", access: "user", body: claimSchema, status: 201 },
  { method: "get", path: `${R}/reports/:reportId/assignments`, tag: "Assignments", summary: "A report's assignments", description: "With collaborations.", access: "user" },
  { method: "post", path: `${R}/assignments/:assignmentId/start`, tag: "Assignments", summary: "Start work", description: "Team members or coordinators. CLAIMED → IN_PROGRESS.", access: "user" },
  { method: "post", path: `${R}/assignments/:assignmentId/complete`, tag: "Assignments", summary: "Complete work", description: "IN_PROGRESS → COMPLETED; the report goes to RESOLUTION_PENDING.", access: "user", body: completeAssignmentSchema },
  { method: "post", path: `${R}/assignments/:assignmentId/cancel`, tag: "Assignments", summary: "Cancel an assignment", description: "Coordinators. The report can be claimed again.", access: "user" },
  { method: "post", path: `${R}/assignments/:assignmentId/transfer`, tag: "Assignments", summary: "Transfer to another team", description: "Coordinators. Ends this assignment as TRANSFERRED and creates a new CLAIMED one.", access: "user", body: transferSchema, status: 201 },
  { method: "post", path: `${R}/assignments/:assignmentId/collaborations`, tag: "Collaboration", summary: "Invite an organization to collaborate", description: "Coordinators of the lead organization. Idempotent.", access: "user", body: inviteOrganizationSchema },

  // Collaboration
  { method: "get", path: `${R}/collaborations`, tag: "Collaboration", summary: "An organization's collaborations", access: "user", query: listCollaborationsSchema },
  { method: "post", path: `${R}/collaborations/:collaborationId/accept`, tag: "Collaboration", summary: "Accept an invitation", access: "user" },
  { method: "post", path: `${R}/collaborations/:collaborationId/decline`, tag: "Collaboration", summary: "Decline an invitation", access: "user" },
  { method: "post", path: `${R}/collaborations/:collaborationId/teams`, tag: "Collaboration", summary: "Nominate a team", description: "After accepting.", access: "user", body: nominateTeamSchema },

  // Notifications, uploads, feed
  { method: "get", path: `${R}/notifications`, tag: "Notifications", summary: "My notifications", description: "Newest first, cursor-paginated. Also pushed live over Socket.IO (`notification` event).", access: "user", query: listNotificationsSchema, returns: "`{ items, unread, nextCursor }`." },
  { method: "post", path: `${R}/notifications/read-all`, tag: "Notifications", summary: "Mark all as read", access: "user", status: 204 },
  { method: "post", path: `${R}/notifications/:notificationId/read`, tag: "Notifications", summary: "Mark one as read", access: "user", status: 204 },
  { method: "post", path: `${R}/uploads`, tag: "Uploads", summary: "Get a signed photo upload URL", description: "PUT the file to `uploadUrl` with the same Content-Type within 5 minutes, then send `{ key }` in a report's or completion's `media`. 503 `STORAGE_NOT_CONFIGURED` when no bucket is set up.", access: "user", body: createUploadSchema, status: 201, returns: "`{ key, uploadUrl, contentType, expiresInSeconds, maxBytes }`." },
  { method: "post", path: `${R}/uploads/guest`, tag: "Uploads", summary: "Get a signed photo upload URL for a guest report", description: "Public upload scoped to `uploads/guest/`. PUT the file to `uploadUrl` with the same Content-Type within 5 minutes, then send `{ key }` in `POST /reports/guest`.", access: "public", body: createUploadSchema, status: 201, returns: "`{ key, uploadUrl, contentType, expiresInSeconds, maxBytes }`." },
  { method: "get", path: `${R}/feed`, tag: "Feed", summary: "What is happening near a point", description: "Reports updated in the last 30 days within the radius (summaries), area stats, organizations covering the point and active events.", access: "user", query: feedQuerySchema },
  { method: "get", path: `${R}/feed/public`, tag: "Feed", summary: "Nearby activity without logging in", description: "The feed for visitors: same shape, locations rounded to ~100 m, distances to 50 m, nothing openable (canView false).", access: "public", query: feedQuerySchema },
];

// ------------------------------------
// Building the document
// ------------------------------------

const jsonSchema = (schema: Schema) =>
  z.toJSONSchema(schema, {
    io: "input",
    unrepresentable: "any",
    target: "draft-2020-12",
    override: ({ zodSchema, jsonSchema: out }) => {
      // z.coerce.date() accepts ISO strings over JSON.
      if (zodSchema._zod.def.type === "date") Object.assign(out, { type: "string", format: "date-time" });
      // `format: uuid` says it all; zod's long regex is noise in the UI.
      if (out.format === "uuid") delete out.pattern;
    },
  }) as Record<string, unknown>;

// `/reports/:reportId` -> `/reports/{reportId}` and its path parameters.
const toOpenApiPath = (path: string) => path.replace(/:([A-Za-z]+)/g, "{$1}");
const pathParams = (path: string) =>
  [...path.matchAll(/:([A-Za-z]+)/g)].map(([, name]) => ({
    name,
    in: "path",
    required: true,
    schema: { type: "string", format: "uuid" },
  }));

const queryParams = (schema: Schema) => {
  if (!(schema instanceof z.ZodObject)) return [];
  return Object.entries(schema.shape as Record<string, Schema>).map(([name, field]) => {
    const { $schema: _ignored, ...fieldSchema } = jsonSchema(field);
    return { name, in: "query", required: !field.safeParse(undefined).success, schema: fieldSchema };
  });
};

const security: Record<Access, Record<string, string[]>[]> = {
  public: [],
  user: [{ bearerAuth: [] }, { cookieAuth: [] }],
  admin: [{ bearerAuth: [] }, { cookieAuth: [] }],
};

const operationId = (op: Operation) =>
  `${op.method}${op.path
    .replace(R, "")
    .split("/")
    .filter(Boolean)
    .map((part) => (part.startsWith(":") ? `By${part[1]!.toUpperCase()}${part.slice(2)}` : part.replace(/-(.)/g, (_m, c: string) => c.toUpperCase())))
    .map((part) => part[0]!.toUpperCase() + part.slice(1))
    .join("")}`;

const buildOperation = (op: Operation) => {
  const status = op.status ?? 200;
  const accessNote = op.access === "admin" ? "**Platform admins (verifiers) only.**" : op.access === "public" ? "No sign-in needed." : "";
  return {
    tags: [op.tag],
    summary: op.summary,
    operationId: operationId(op),
    description: [op.description, accessNote].filter(Boolean).join("\n\n") || undefined,
    security: security[op.access],
    parameters: [...pathParams(op.path), ...(op.query ? queryParams(op.query) : [])],
    ...(op.body
      ? { requestBody: { required: true, content: { "application/json": { schema: (({ $schema: _s, ...rest }) => rest)(jsonSchema(op.body)) } } } }
      : {}),
    responses: {
      [status]:
        status === 204
          ? { description: "Done (no body)." }
          : {
              description: op.returns ?? "Success.",
              content: { "application/json": { schema: { $ref: "#/components/schemas/Success" } } },
            },
      default: {
        description: "An error. `code` is one of the codes in the table at the top of this page.",
        content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } },
      },
    },
  };
};

const errorTable = () =>
  [
    "| Code | HTTP | Meaning |",
    "|---|---|---|",
    "| `VALIDATION_FAILED` | 422 | The body or query failed validation; `errors` lists the issues. |",
    "| `INVALID_JSON` | 400 | The body is not valid JSON. |",
    "| `UNAUTHENTICATED` | 401 | No or expired credentials. |",
    "| `CSRF_HEADER_MISSING` | 403 | A cookie-authenticated write without `x-openfield-csrf: 1`. |",
    ...Object.entries(errorResponses)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([code, { status, message }]) => `| \`${code}\` | ${status} | ${message} |`),
  ].join("\n");

const DESCRIPTION = `
OpenField connects community issue reports with the organizations that fix them.

**Authentication.** Either send \`Authorization: Bearer <token>\` (the \`token\` from POST /auth/login), or use the
httpOnly session cookies set by login (the web app). Cookie-authenticated writes must also send the header
\`x-openfield-csrf: 1\`. To try requests here, sign in with POST /auth/login and paste the returned \`token\`
into **Authorize → bearerAuth**.

**Responses.** Success: \`{ "success": true, "data": … }\` (or 204 with no body). Failure:
\`{ "success": false, "code": "…", "message": "…" }\`. Clients should branch on \`code\`.

**Pagination.** Lists that page return \`nextCursor\`; pass it back as \`?cursor=\`.

**Realtime.** Socket.IO on the same host: \`notification\` events per user, and \`report:changed\` for reports joined
with \`report:watch\`. Payloads carry ids only; refetch over REST.

### Error codes

${errorTable()}
`.trim();

export const openApiDocument = () => {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const op of operations) {
    const key = toOpenApiPath(op.path);
    paths[key] = { ...paths[key], [op.method]: buildOperation(op) };
  }
  return {
    openapi: "3.1.0",
    info: { title: "OpenField API", version: "1.0.0", description: DESCRIPTION },
    servers: [{ url: "/", description: "This server" }],
    tags: [...new Set(operations.map((op) => op.tag))].map((name) => ({ name })),
    paths: {
      "/health": {
        get: {
          tags: ["System"],
          summary: "Health check",
          operationId: "getHealth",
          security: [],
          responses: { 200: { description: "The API is running." } },
        },
      },
      ...paths,
    },
    components: {
      securitySchemes: {
        bearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" },
        cookieAuth: { type: "apiKey", in: "cookie", name: "of_at", description: "Session cookie set by POST /auth/login (web app)." },
      },
      schemas: {
        Success: {
          type: "object",
          required: ["success"],
          properties: { success: { const: true }, data: { description: "The result; see the operation's description." } },
        },
        Error: {
          type: "object",
          required: ["success", "code", "message"],
          properties: {
            success: { const: false },
            code: { type: "string", examples: ["REPORT_NOT_FOUND"] },
            message: { type: "string" },
            errors: { type: "array", description: "Validation issues (VALIDATION_FAILED only).", items: { type: "object" } },
          },
        },
      },
    },
  };
};
