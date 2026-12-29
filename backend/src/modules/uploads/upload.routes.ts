import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { ALLOWED_IMAGE_TYPES, createGuestUploadUrl, createUploadUrl, type ImageType } from "../../lib/storage.js";
import { requireAuth, type AuthenticatedRequest } from "../../middleware/auth.js";

export const createUploadSchema = z.object({
  contentType: z.enum(Object.keys(ALLOWED_IMAGE_TYPES) as [ImageType, ...ImageType[]]),
});

const router = Router();

// Step 1 of a photo upload: get a signed URL, PUT the file to it, then send
// the returned key in a report's or completion's `media`.
router.post("/", requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const { contentType } = createUploadSchema.parse(req.body);
  res.status(201).json({ success: true, data: await createUploadUrl(req.auth!.userId, contentType) });
});

// Guest photo upload URL: scoped to uploads/guest/ so guests cannot touch
// signed-in users' uploaded objects.
router.post("/guest", async (req: Request, res: Response) => {
  const { contentType } = createUploadSchema.parse(req.body);
  res.status(201).json({ success: true, data: await createGuestUploadUrl(contentType) });
});

export default router;
