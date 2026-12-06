import { Router } from "express";
import { requireAuth } from "../../middleware/auth.js";
import { login, logout, me, refresh, register } from "./auth.controller.js";

const router = Router();

router.post("/register", register);
router.post("/login", login);
router.get("/me", requireAuth, me);
// Cookie sessions: rotate the refresh cookie / sign out (revokes the family).
router.post("/refresh", refresh);
router.post("/logout", logout);

export default router;