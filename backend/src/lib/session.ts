import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { CookieOptions, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import { prisma } from "./prisma.js";

// Cookie sessions for the web app.
//
// - Access cookie `of_at`: a JWT valid ACCESS_TTL_SECONDS, httpOnly, sent on
//   every request. Never readable by page scripts.
// - Refresh cookie `of_rt`: a random token valid REFRESH_TTL_DAYS, httpOnly,
//   sent only to /api/v1/auth. Stored as a SHA-256 hash. Every refresh rotates
//   it; presenting an already-rotated token revokes its whole family (someone
//   copied it), so the next request needs a fresh sign-in.
// - CSRF: SameSite=Lax blocks cross-site POSTs carrying the cookies; on top of
//   that, cookie-authenticated writes must send the `x-openfield-csrf` header,
//   which a cross-site form cannot set (requireAuth checks it).
//
// Bearer tokens (Authorization header) keep working for API clients and tests.

export const ACCESS_COOKIE = "of_at";
export const REFRESH_COOKIE = "of_rt";
export const CSRF_HEADER = "x-openfield-csrf";
const ACCESS_TTL_SECONDS = 15 * 60;
const REFRESH_TTL_DAYS = 30;
const REFRESH_PATH = "/api/v1/auth";

const base: CookieOptions = {
  httpOnly: true,
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
};

const hash = (token: string) => createHash("sha256").update(token).digest("hex");

export const readCookie = (header: string | undefined, name: string) => {
  for (const part of header?.split(";") ?? []) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return decodeURIComponent(rest.join("="));
  }
  return undefined;
};

export const signAccessToken = (userId: string, expiresInSeconds = ACCESS_TTL_SECONDS) =>
  jwt.sign({ userId }, env.JWT_SECRET, { expiresIn: expiresInSeconds });

const setCookies = (res: Response, userId: string, refreshToken: string) => {
  res.cookie(ACCESS_COOKIE, signAccessToken(userId), { ...base, path: "/", maxAge: ACCESS_TTL_SECONDS * 1000 });
  res.cookie(REFRESH_COOKIE, refreshToken, { ...base, path: REFRESH_PATH, maxAge: REFRESH_TTL_DAYS * 86_400_000 });
};

export const clearSession = (res: Response) => {
  res.clearCookie(ACCESS_COOKIE, { ...base, path: "/" });
  res.clearCookie(REFRESH_COOKIE, { ...base, path: REFRESH_PATH });
};

const newRefreshRow = (userId: string, familyId: string) => {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + REFRESH_TTL_DAYS * 86_400_000);
  return { token, data: { userId, familyId, tokenHash: hash(token), expiresAt } };
};

// After a successful sign-in: a new token family.
export const startSession = async (res: Response, userId: string) => {
  const { token, data } = newRefreshRow(userId, randomUUID());
  await prisma.refreshToken.create({ data });
  setCookies(res, userId, token);
};

// Exchanges the refresh cookie for new cookies. Errors leave the user signed out.
export const refreshSession = async (req: Request, res: Response) => {
  const presented = readCookie(req.headers.cookie, REFRESH_COOKIE);
  const row = presented ? await prisma.refreshToken.findUnique({ where: { tokenHash: hash(presented) } }) : null;
  if (!row || row.expiresAt < new Date()) {
    clearSession(res);
    throw new Error("SESSION_EXPIRED");
  }
  if (row.revokedAt) {
    await prisma.refreshToken.updateMany({ where: { familyId: row.familyId, revokedAt: null }, data: { revokedAt: new Date() } });
    clearSession(res);
    throw new Error("SESSION_REVOKED");
  }

  const { token, data } = newRefreshRow(row.userId, row.familyId);
  await prisma.$transaction(async (tx) => {
    // Guarded update: of two concurrent refreshes with the same token, one wins.
    const next = await tx.refreshToken.create({ data });
    const { count } = await tx.refreshToken.updateMany({
      where: { id: row.id, revokedAt: null },
      data: { revokedAt: new Date(), replacedById: next.id },
    });
    if (count === 0) throw new Error("SESSION_REVOKED");
  });
  setCookies(res, row.userId, token);
  return row.userId;
};

export const endSession = async (req: Request, res: Response) => {
  const presented = readCookie(req.headers.cookie, REFRESH_COOKIE);
  if (presented) {
    const row = await prisma.refreshToken.findUnique({ where: { tokenHash: hash(presented) } });
    if (row) await prisma.refreshToken.updateMany({ where: { familyId: row.familyId, revokedAt: null }, data: { revokedAt: new Date() } });
  }
  clearSession(res);
};
