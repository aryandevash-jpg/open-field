import { z } from "zod";

// Owners are never invited: an owner promotes an existing member instead.
export const createInvitationSchema = z.object({
  email: z.email().trim().toLowerCase(),
  role: z.enum(["ADMIN", "COORDINATOR", "MEMBER"]).default("MEMBER"),
});

export const invitationOrganizationParamsSchema = z.object({ organizationId: z.uuid() });
export const invitationParamsSchema = z.object({ organizationId: z.uuid(), invitationId: z.uuid() });

export const invitationTokenSchema = z.object({ token: z.string().min(20).max(200) });
