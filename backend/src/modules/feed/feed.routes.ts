import { Router, type Response } from "express";
import { z } from "zod";
import { requireAuth, type AuthenticatedRequest } from "../../middleware/auth.js";
import { getFeed } from "./feed.service.js";

export const feedQuerySchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  radiusMeters: z.coerce.number().int().min(500).max(25_000).default(5_000),
});

const router = Router();

// No login: what the landing page shows. Same query, anonymised items.
router.get("/public", async (req, res: Response) => {
  const query = feedQuerySchema.parse(req.query);
  res.status(200).json({ success: true, data: await getFeed(null, query) });
});

router.get("/", requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const query = feedQuerySchema.parse(req.query);
  res.status(200).json({ success: true, data: await getFeed(req.auth!.userId, query) });
});

export default router;
