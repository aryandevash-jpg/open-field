import { createHash, randomBytes } from "node:crypto";
import { MembershipStatus, type OrganizationRole } from "../../generated/prisma/client.js";
import { env } from "../../config/env.js";
import { sendMail } from "../../lib/mailer.js";
import { prisma } from "../../lib/prisma.js";
import { transaction } from "../../lib/realtime.js";
import { MANAGER_ROLES, notify, organizationUserIds } from "../notifications/notification.service.js";

// Email invitations to an organization. They work for people without an
// account yet: the link opens the web app, which asks them to sign up or log
// in with the invited address and then accept.
//
// - Only the SHA-256 hash of the link token is stored (like account tokens).
// - One open invitation per organization and email: inviting again revokes
//   the previous link and sends a new one.
// - Accepting needs a signed-in user whose email matches the invitation, so a
//   forwarded link is useless to anyone else. Following the link also proves
//   the user controls that address, so it is marked verified.

const INVITATION_DAYS = 7;
const hash = (token: string) => createHash("sha256").update(token).digest("hex");
const open = () => ({ acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } });
const PUBLIC_FIELDS = { id: true, email: true, role: true, expiresAt: true, createdAt: true, invitedBy: { select: { id: true, name: true } } } as const;

export const createInvitation = async (
  organizationId: string,
  inviterUserId: string,
  data: { email: string; role: Exclude<OrganizationRole, "OWNER"> }
) => {
  const existing = await prisma.organizationMembership.findFirst({
    where: { organizationId, status: MembershipStatus.ACTIVE, user: { email: { equals: data.email, mode: "insensitive" } } },
    select: { id: true },
  });
  if (existing) throw new Error("MEMBER_ALREADY_EXISTS");

  const token = randomBytes(32).toString("base64url");
  const [organization, inviter] = await Promise.all([
    prisma.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { name: true } }),
    prisma.user.findUniqueOrThrow({ where: { id: inviterUserId }, select: { name: true } }),
  ]);
  const invitation = await prisma.$transaction(async (tx) => {
    await tx.organizationInvitation.updateMany({
      where: { organizationId, email: data.email, ...open() },
      data: { revokedAt: new Date() },
    });
    return tx.organizationInvitation.create({
      data: {
        organizationId,
        email: data.email,
        role: data.role,
        invitedByUserId: inviterUserId,
        tokenHash: hash(token),
        expiresAt: new Date(Date.now() + INVITATION_DAYS * 86_400_000),
      },
      select: PUBLIC_FIELDS,
    });
  });

  await sendMail({
    to: data.email,
    subject: `${inviter.name} invited you to ${organization.name} on OpenField`,
    text: [
      `${inviter.name} invited you to join ${organization.name} on OpenField as ${data.role.toLowerCase()}.`,
      "",
      `Accept the invitation: ${env.APP_URL}/invitations/accept?token=${token}`,
      "",
      `The link works for ${INVITATION_DAYS} days. If you don't have an account yet, you can create one with this email address.`,
    ].join("\n"),
  });
  return invitation;
};

export const listInvitations = (organizationId: string) =>
  prisma.organizationInvitation.findMany({ where: { organizationId, ...open() }, select: PUBLIC_FIELDS, orderBy: { createdAt: "desc" } });

// Idempotent: revoking an unknown, used or other organization's invitation
// changes nothing.
export const revokeInvitation = (organizationId: string, invitationId: string) =>
  prisma.organizationInvitation.updateMany({ where: { id: invitationId, organizationId, ...open() }, data: { revokedAt: new Date() } });

const findOpen = async (token: string) => {
  const invitation = await prisma.organizationInvitation.findFirst({
    where: { tokenHash: hash(token), ...open() },
    include: { organization: { select: { id: true, name: true, isActive: true } }, invitedBy: { select: { name: true } } },
  });
  if (!invitation || !invitation.organization.isActive) throw new Error("TOKEN_INVALID");
  return invitation;
};

// What the accept page shows before the user decides. Only someone holding
// the link (the invitee) can call this, so `accountExists` reveals nothing new.
export const previewInvitation = async (token: string) => {
  const invitation = await findOpen(token);
  const account = await prisma.user.findFirst({ where: { email: { equals: invitation.email, mode: "insensitive" } }, select: { id: true } });
  return {
    organization: { id: invitation.organization.id, name: invitation.organization.name },
    role: invitation.role,
    email: invitation.email,
    invitedBy: invitation.invitedBy.name,
    expiresAt: invitation.expiresAt,
    accountExists: account !== null,
  };
};

export const acceptInvitation = async (userId: string, token: string) => {
  const invitation = await findOpen(token);
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { name: true, email: true, emailVerifiedAt: true } });
  if (user.email.toLowerCase() !== invitation.email) throw new Error("INVITATION_EMAIL_MISMATCH");

  return transaction(async (tx) => {
    // Status guard: two clicks on the same link cannot both accept it.
    const { count } = await tx.organizationInvitation.updateMany({
      where: { id: invitation.id, ...open() },
      data: { acceptedAt: new Date(), acceptedByUserId: userId },
    });
    if (count === 0) throw new Error("TOKEN_INVALID");

    // Already a member: keep the current role. Removed earlier: come back
    // with the invited role. Otherwise a new membership.
    const current = await tx.organizationMembership.findUnique({
      where: { userId_organizationId: { userId, organizationId: invitation.organizationId } },
    });
    const membership =
      current?.status === MembershipStatus.ACTIVE
        ? current
        : current
          ? await tx.organizationMembership.update({ where: { id: current.id }, data: { status: MembershipStatus.ACTIVE, role: invitation.role } })
          : await tx.organizationMembership.create({ data: { organizationId: invitation.organizationId, userId, role: invitation.role } });

    if (!user.emailVerifiedAt) await tx.user.update({ where: { id: userId }, data: { emailVerifiedAt: new Date() } });
    if (current?.status !== MembershipStatus.ACTIVE) {
      await notify(
        tx,
        await organizationUserIds(tx, [invitation.organizationId], MANAGER_ROLES),
        { type: "ORGANIZATION_MEMBER_JOINED", title: `${user.name} joined ${invitation.organization.name}` },
        { exceptUserId: userId }
      );
    }
    return { ...membership, organization: { id: invitation.organization.id, name: invitation.organization.name } };
  });
};
