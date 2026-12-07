import { z } from "zod";

const email = z.string().trim().email().toLowerCase();
// bcrypt only uses the first 72 bytes.
const password = z.string().min(8).max(72);

export const registerSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email,
  password,
});

export const loginSchema = z.object({
  email,
  password: z.string().min(1),
});

export const updateProfileSchema = z.object({ name: z.string().trim().min(2).max(100) });

export const changePasswordSchema = z
  .object({ currentPassword: z.string().min(1), newPassword: password })
  .refine((data) => data.currentPassword !== data.newPassword, { message: "The new password must be different", path: ["newPassword"] });

export const changeEmailSchema = z.object({ newEmail: email, currentPassword: z.string().min(1) });

export const tokenSchema = z.object({ token: z.string().min(20).max(200) });

export const forgotPasswordSchema = z.object({ email });

export const resetPasswordSchema = z.object({ token: z.string().min(20).max(200), newPassword: password });

export const sessionParamsSchema = z.object({ sessionId: z.uuid() });
