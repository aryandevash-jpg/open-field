import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import { prisma } from "../lib/prisma.js";
import { ACCESS_COOKIE, CSRF_HEADER, readCookie } from "../lib/session.js";

export interface AuthenticatedRequest extends Request {
  auth?: { userId: string };
}

// Verifies the token and that it was issued at the user's current
// tokenVersion (one primary-key lookup), so a password change or "sign out
// everywhere" invalidates every older token, bearer tokens included.
export const userIdFromAccessToken = async (token: string) => {
  try {
    const payload = jwt.verify(token, env.JWT_SECRET);
    if (typeof payload !== "object" || typeof payload.userId !== "string") return undefined;
    const user = await prisma.user.findUnique({ where: { id: payload.userId }, select: { tokenVersion: true } });
    const version = typeof payload.tv === "number" ? payload.tv : 0;
    return user && user.tokenVersion === version ? payload.userId : undefined;
  } catch {
    return undefined;
  }
};

export const requireAuth = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
) => {
  // Bearer header (API clients) or the httpOnly session cookie (web app).
  const header = req.header("authorization");
  const bearer = header?.startsWith("Bearer ") ? header.slice(7) : undefined;
  const cookie = bearer ? undefined : readCookie(req.headers.cookie, ACCESS_COOKIE);
  const token = bearer ?? cookie;

  if (!token) {
    return res.status(401).json({ success: false, code: "UNAUTHENTICATED", message: "Authentication required" });
  }
  // Cookies are sent automatically, so cookie-authenticated writes must also
  // carry a header that only our own pages set (see lib/session.ts).
  if (cookie && !["GET", "HEAD", "OPTIONS"].includes(req.method) && req.header(CSRF_HEADER) !== "1") {
    return res.status(403).json({ success: false, code: "CSRF_HEADER_MISSING", message: "Missing CSRF header" });
  }

  const userId = await userIdFromAccessToken(token);
  if (!userId) {
    return res.status(401).json({ success: false, code: "UNAUTHENTICATED", message: "Invalid or expired access token" });
  }
  req.auth = { userId };
  next();
};

// Use after requireAuth. Re-reads the flag on every request so revoking admin
// rights takes effect immediately, not when the token expires.
export const requirePlatformAdmin = async (
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction,
) => {
  const user = await prisma.user.findUnique({
    where: { id: req.auth!.userId },
    select: { isPlatformAdmin: true },
  });
  if (!user?.isPlatformAdmin) throw new Error("FORBIDDEN");
  next();
};
