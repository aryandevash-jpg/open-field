// Local S3 for photo uploads (development only).
//
//   npm run minio
//
// Starts MinIO on S3_ENDPOINT (default :9000) with the AWS_ACCESS_KEY_ID /
// AWS_SECRET_ACCESS_KEY from .env as its root credentials, stores data in
// backend/.minio-data, and creates S3_BUCKET if it is missing. MinIO allows
// browser CORS from any origin by default, so direct uploads work as is.
// Needs the minio binary (brew install minio).

import "dotenv/config";
import { spawn } from "node:child_process";
import { CreateBucketCommand, HeadBucketCommand, S3Client } from "@aws-sdk/client-s3";

const endpoint = process.env.S3_ENDPOINT ?? "http://localhost:9000";
const bucket = process.env.S3_BUCKET;
const user = process.env.AWS_ACCESS_KEY_ID;
const password = process.env.AWS_SECRET_ACCESS_KEY;
if (!bucket || !user || !password) throw new Error("Set S3_BUCKET, AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY in .env");

const port = new URL(endpoint).port || "9000";
const server = spawn("minio", ["server", ".minio-data", "--address", `:${port}`, "--console-address", ":9001", "--quiet"], {
  env: { ...process.env, MINIO_ROOT_USER: user, MINIO_ROOT_PASSWORD: password },
  stdio: "inherit",
});
server.on("exit", (code) => process.exit(code ?? 0));
process.on("SIGINT", () => server.kill("SIGINT"));
process.on("SIGTERM", () => server.kill("SIGTERM"));

const s3 = new S3Client({ region: process.env.S3_REGION ?? "us-east-1", endpoint, forcePathStyle: true });
for (let attempt = 0; attempt < 30; attempt++) {
  try {
    await s3.send(new HeadBucketCommand({ Bucket: bucket }));
    console.log(`MinIO ready at ${endpoint}, bucket "${bucket}" exists (console: http://localhost:9001)`);
    break;
  } catch (error) {
    const status = (error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
    if (status === 404) {
      await s3.send(new CreateBucketCommand({ Bucket: bucket }));
      console.log(`MinIO ready at ${endpoint}, created bucket "${bucket}" (console: http://localhost:9001)`);
      break;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
}
