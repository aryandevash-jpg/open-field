import { createHash, randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { AccountTokenPurpose, Prisma } from "../../generated/prisma/client.js";
import { env } from "../../config/env.js";
import { sendMail } from "../../lib/mailer.js";
import { prisma } from "../../lib/prisma.js";
import { revokeAllSessions } from "../../lib/session.js";

// Account self-service: profile, email verification and change, password
// change and reset. One-time links are random tokens stored as SHA-256
// hashes in AccountToken, single use, and a new request for the same purpose
// replaces any unused one. Emails are sent after the database change commits.

const TTL_HOURS: Record<AccountTokenPurpose, number> = {
  EMAIL_VERIFY: 48,
  EMAIL_CHANGE: 24,
  PASSWORD_RESET: 1,
};

const hash = (token: string) => createHash("sha256").update(token).digest("hex");
const BCRYPT_ROUNDS = 12;

const issueToken = async (userId: string, purpose: AccountTokenPurpose, newEmail?: string) => {
  const token = randomBytes(32).toString("base64url");
  await prisma.$transaction([
    prisma.accountToken.deleteMany({ where: { userId, purpose, usedAt: null } }),
    prisma.accountToken.create({
      data: {
        userId,
        purpose,
        newEmail,
        tokenHash: hash(token),
        expiresAt: new Date(Date.now() + TTL_HOURS[purpose] * 3_600_000),
      },
    }),
  ]);
  return token;
};

// Marks the token used. The guarded update means a link works exactly once,
// even when clicked twice at the same moment.
const consumeToken = async (tx: Prisma.TransactionClient, token: string, purposes: AccountTokenPurpose[]) => {
  const row = await tx.accountToken.findUnique({ where: { tokenHash: hash(token) } });
  if (!row || !purposes.includes(row.purpose) || row.usedAt || row.expiresAt < new Date()) throw new Error("TOKEN_INVALID");
  const { count } = await tx.accountToken.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: new Date() } });
  if (count === 0) throw new Error("TOKEN_INVALID");
  return row;
};

const link = (path: string, token: string) => `${env.APP_URL}${path}?token=${encodeURIComponent(token)}`;

const assertPassword = async (userId: string, password: string) => {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { passwordHash: true } });
  if (!(await bcrypt.compare(password, user.passwordHash))) throw new Error("INVALID_PASSWORD");
};

const rethrowEmailTaken = (error: unknown): never => {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
    throw new Error("EMAIL_ALREADY_REGISTERED", { cause: error });
  }
  throw error;
};

// ------------------------------------
// Profile
// ------------------------------------

export const getMe = (userId: string) =>
  prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { id: true, name: true, email: true, isPlatformAdmin: true, emailVerifiedAt: true, emailNotifications: true, createdAt: true },
  });

export const updateProfile = async (userId: string, data: { name?: string; emailNotifications?: boolean }) => {
  await prisma.user.update({ where: { id: userId }, data });
  return getMe(userId);
};

// ------------------------------------
// Email verification and change
// ------------------------------------

export const sendVerificationEmail = async (userId: string) => {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { name: true, email: true, emailVerifiedAt: true } });
  if (user.emailVerifiedAt) throw new Error("EMAIL_ALREADY_VERIFIED");
  const token = await issueToken(userId, AccountTokenPurpose.EMAIL_VERIFY);
  await sendMail({
    to: user.email,
    subject: "Confirm your OpenField email",
    text: `Hi ${user.name},\n\nConfirm your email address by opening this link (valid for ${TTL_HOURS.EMAIL_VERIFY} hours):\n${link("/verify-email", token)}\n\nIf you did not create an OpenField account, ignore this email.`,
  });
};

// The new address only replaces the old one once its owner opens the link.
export const requestEmailChange = async (userId: string, data: { newEmail: string; currentPassword: string }) => {
  await assertPassword(userId, data.currentPassword);
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { name: true, email: true } });
  if (data.newEmail === user.email) throw new Error("EMAIL_UNCHANGED");
  if (await prisma.user.findUnique({ where: { email: data.newEmail }, select: { id: true } })) throw new Error("EMAIL_ALREADY_REGISTERED");

  const token = await issueToken(userId, AccountTokenPurpose.EMAIL_CHANGE, data.newEmail);
  await sendMail({
    to: data.newEmail,
    subject: "Confirm your new OpenField email",
    text: `Hi ${user.name},\n\nOpen this link to use this address for your OpenField account (valid for ${TTL_HOURS.EMAIL_CHANGE} hours):\n${link("/verify-email", token)}\n\nIf you did not ask for this, ignore this email.`,
  });
};

// Handles both kinds of email link: confirming the current address, or
// switching to a new one (which also counts as verified).
export const confirmEmail = async (token: string) => {
  const result = await prisma
    .$transaction(async (tx) => {
      const row = await consumeToken(tx, token, [AccountTokenPurpose.EMAIL_VERIFY, AccountTokenPurpose.EMAIL_CHANGE]);
      const before = await tx.user.findUniqueOrThrow({ where: { id: row.userId }, select: { email: true, name: true } });
      const user = await tx.user.update({
        where: { id: row.userId },
        data: { emailVerifiedAt: new Date(), ...(row.purpose === AccountTokenPurpose.EMAIL_CHANGE ? { email: row.newEmail! } : {}) },
        select: { email: true },
      });
      return { changed: row.purpose === AccountTokenPurpose.EMAIL_CHANGE, before, email: user.email };
    })
    .catch(rethrowEmailTaken);

  if (result.changed) {
    await sendMail({
      to: result.before.email,
      subject: "Your OpenField email was changed",
      text: `Hi ${result.before.name},\n\nYour OpenField account now uses ${result.email}. If you did not do this, reset your password straight away.`,
    });
  }
  return { email: result.email, changed: result.changed };
};

// ------------------------------------
// Passwords
// ------------------------------------

// Bumping tokenVersion invalidates every access and bearer token issued
// before, and all refresh tokens are revoked: every other device is signed
// out. The controller starts a fresh session for the device that asked.
const setPassword = (tx: Prisma.TransactionClient, userId: string, passwordHash: string) =>
  tx.user.update({ where: { id: userId }, data: { passwordHash, tokenVersion: { increment: 1 } }, select: { email: true, name: true, tokenVersion: true } });

export const changePassword = async (userId: string, data: { currentPassword: string; newPassword: string }) => {
  await assertPassword(userId, data.currentPassword);
  const passwordHash = await bcrypt.hash(data.newPassword, BCRYPT_ROUNDS);
  const user = await prisma.$transaction((tx) => setPassword(tx, userId, passwordHash));
  await revokeAllSessions(userId);
  await sendMail({
    to: user.email,
    subject: "Your OpenField password was changed",
    text: `Hi ${user.name},\n\nYour password was just changed and your other devices were signed out. If this was not you, reset your password: ${env.APP_URL}/forgot-password`,
  });
  return user.tokenVersion;
};

// Always succeeds, whether or not the address has an account, so the
// endpoint cannot be used to find out who is registered.
export const requestPasswordReset = async (email: string) => {
  const user = await prisma.user.findUnique({ where: { email }, select: { id: true, name: true } });
  if (!user) return;
  const token = await issueToken(user.id, AccountTokenPurpose.PASSWORD_RESET);
  await sendMail({
    to: email,
    subject: "Reset your OpenField password",
    text: `Hi ${user.name},\n\nOpen this link to choose a new password (valid for ${TTL_HOURS.PASSWORD_RESET} hour):\n${link("/reset-password", token)}\n\nIf you did not ask for this, ignore this email; your password stays the same.`,
  });
};

// Opening the emailed link also proves the address, so it is marked verified.
export const resetPassword = async (data: { token: string; newPassword: string }) => {
  const passwordHash = await bcrypt.hash(data.newPassword, BCRYPT_ROUNDS);
  const user = await prisma.$transaction(async (tx) => {
    const row = await consumeToken(tx, data.token, [AccountTokenPurpose.PASSWORD_RESET]);
    await tx.user.update({ where: { id: row.userId }, data: { emailVerifiedAt: new Date() } });
    const updated = await setPassword(tx, row.userId, passwordHash);
    return { id: row.userId, ...updated };
  });
  await revokeAllSessions(user.id);
  await sendMail({
    to: user.email,
    subject: "Your OpenField password was reset",
    text: `Hi ${user.name},\n\nYour password was reset and every device was signed out. Sign in again with your new password.`,
  });
};

// ------------------------------------
// Sessions
// ------------------------------------

// Every token stops working: bump the version and revoke all refresh tokens.
export const signOutEverywhere = async (userId: string) => {
  await prisma.user.update({ where: { id: userId }, data: { tokenVersion: { increment: 1 } } });
  await revokeAllSessions(userId);
};
