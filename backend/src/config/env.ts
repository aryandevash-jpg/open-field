import "dotenv/config";

const list = (value: string | undefined, fallback: string[]) =>
  value ? value.split(",").map((item) => item.trim()).filter(Boolean) : fallback;

export const env = {
  PORT: process.env.PORT || 5050,
  DATABASE_URL: process.env.DATABASE_URL!,
  JWT_SECRET: process.env.JWT_SECRET!,
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || "7d",
  // Browser origins allowed to open a realtime socket (the web app).
  CORS_ORIGINS: list(process.env.CORS_ORIGINS, ["http://localhost:3000"]),
  // Optional: without it realtime works within a single backend process.
  REDIS_URL: process.env.REDIS_URL,
  // The web app's address, used in links sent by email.
  APP_URL: (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, ""),
  // Optional: with RESEND_API_KEY mail goes through Resend (REST API);
  // else with SMTP_URL through SMTP; else printed to the server console (dev).
  RESEND_API_KEY: process.env.RESEND_API_KEY,
  SMTP_URL: process.env.SMTP_URL,
  MAIL_FROM: process.env.MAIL_FROM || "OpenField <no-reply@openfield.local>",
  // Optional: without S3_BUCKET photo uploads are disabled (URL media still works).
  S3: {
    bucket: process.env.S3_BUCKET,
    region: process.env.S3_REGION || "us-east-1",
    endpoint: process.env.S3_ENDPOINT, // MinIO / R2 / other S3-compatible
    forcePathStyle: process.env.S3_FORCE_PATH_STYLE === "true",
  },
};

if (!env.JWT_SECRET || !env.DATABASE_URL) {
  throw new Error("Missing required environment variables");
}
