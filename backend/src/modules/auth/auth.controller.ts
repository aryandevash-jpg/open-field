import type { Request, Response } from "express";
import type { AuthenticatedRequest } from "../../middleware/auth.js";
import { clearSession, currentFamilyId, endSession, listSessions, refreshSession, revokeFamily, signAccessToken, startSession } from "../../lib/session.js";
import {
  changeEmailSchema,
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  sessionParamsSchema,
  tokenSchema,
  updateProfileSchema,
} from "./auth.schema.js";
import { loginUser, registerUser } from "./auth.service.js";
import * as account from "./account.service.js";
import { env } from "../../config/env.js";

// Validation (ZodError) and service errors propagate to the central error
// handler in src/middleware/error-handler.ts.

export const register = async (req: Request, res: Response) => {
  const data = registerSchema.parse(req.body);
  const user = await registerUser(data);
  await account.sendVerificationEmail(user.id);
  res.status(201).json({ success: true, message: "User registered successfully", data: user });
};

export const login = async (req: Request, res: Response) => {
  const { email, password } = loginSchema.parse(req.body);
  const result = await loginUser(email, password);
  // The web app uses the cookies; `token` stays in the body for API clients.
  await startSession(req, res, result.user.id);
  res.status(200).json({ success: true, message: "Login successful", data: result });
};

export const refresh = async (req: Request, res: Response) => {
  await refreshSession(req, res);
  res.status(204).send();
};

export const logout = async (req: Request, res: Response) => {
  await endSession(req, res);
  res.status(204).send();
};

// The signed-in user's profile; the web app uses isPlatformAdmin to show the
// review queue and emailVerifiedAt to prompt for verification.
export const me = async (req: AuthenticatedRequest, res: Response) => {
  res.status(200).json({ success: true, data: await account.getMe(req.auth!.userId) });
};

export const updateProfile = async (req: AuthenticatedRequest, res: Response) => {
  const data = updateProfileSchema.parse(req.body);
  res.status(200).json({ success: true, data: await account.updateProfile(req.auth!.userId, data) });
};

// Signs out every other device and returns fresh credentials for this one:
// new cookies for the web app and a new bearer token for API clients.
export const changePassword = async (req: AuthenticatedRequest, res: Response) => {
  const data = changePasswordSchema.parse(req.body);
  const userId = req.auth!.userId;
  const tokenVersion = await account.changePassword(userId, data);
  await startSession(req, res, userId);
  res.status(200).json({ success: true, data: { token: signAccessToken(userId, tokenVersion, env.JWT_EXPIRES_IN as `${number}d`) } });
};

export const changeEmail = async (req: AuthenticatedRequest, res: Response) => {
  const data = changeEmailSchema.parse(req.body);
  await account.requestEmailChange(req.auth!.userId, data);
  res.status(202).json({ success: true, message: "Check the new address for a confirmation link" });
};

export const resendVerification = async (req: AuthenticatedRequest, res: Response) => {
  await account.sendVerificationEmail(req.auth!.userId);
  res.status(202).json({ success: true, message: "Verification email sent" });
};

export const verifyEmail = async (req: Request, res: Response) => {
  const { token } = tokenSchema.parse(req.body);
  res.status(200).json({ success: true, data: await account.confirmEmail(token) });
};

export const forgotPassword = async (req: Request, res: Response) => {
  const { email } = forgotPasswordSchema.parse(req.body);
  await account.requestPasswordReset(email);
  res.status(202).json({ success: true, message: "If that address has an account, a reset link is on its way" });
};

export const resetPassword = async (req: Request, res: Response) => {
  const data = resetPasswordSchema.parse(req.body);
  await account.resetPassword(data);
  clearSession(res);
  res.status(204).send();
};

export const sessions = async (req: AuthenticatedRequest, res: Response) => {
  const current = await currentFamilyId(req);
  const list = await listSessions(req.auth!.userId);
  res.status(200).json({ success: true, data: list.map((session) => ({ ...session, current: session.id === current })) });
};

// The device keeps working until its access cookie expires (at most 15
// minutes); it cannot refresh. Use sign-out-everywhere to cut access at once.
export const revokeSession = async (req: AuthenticatedRequest, res: Response) => {
  const { sessionId } = sessionParamsSchema.parse(req.params);
  await revokeFamily(req.auth!.userId, sessionId);
  res.status(204).send();
};

export const signOutEverywhere = async (req: AuthenticatedRequest, res: Response) => {
  await account.signOutEverywhere(req.auth!.userId);
  clearSession(res);
  res.status(204).send();
};
