import { Router } from "express";
import { requireAuth } from "../../middleware/auth.js";
import {
  changeEmail,
  changePassword,
  forgotPassword,
  login,
  logout,
  me,
  refresh,
  register,
  resendVerification,
  resetPassword,
  revokeSession,
  sessions,
  signOutEverywhere,
  updateProfile,
  verifyEmail,
} from "./auth.controller.js";

const router = Router();

router.post("/register", register);
router.post("/login", login);
// Cookie sessions: rotate the refresh cookie / sign out (revokes the family).
router.post("/refresh", refresh);
router.post("/logout", logout);

// Email links (no sign-in needed: the token proves it).
router.post("/verify-email", verifyEmail);
router.post("/forgot-password", forgotPassword);
router.post("/reset-password", resetPassword);

// The signed-in user's account.
router.get("/me", requireAuth, me);
router.patch("/me", requireAuth, updateProfile);
router.post("/me/password", requireAuth, changePassword);
router.post("/me/email", requireAuth, changeEmail);
router.post("/me/verification-email", requireAuth, resendVerification);
router.get("/sessions", requireAuth, sessions);
router.delete("/sessions/:sessionId", requireAuth, revokeSession);
router.post("/sessions/revoke-all", requireAuth, signOutEverywhere);

export default router;
