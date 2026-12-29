import { randomUUID } from "node:crypto";
import { GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { env } from "../config/env.js";

// Photo storage in a private S3-compatible bucket (AWS S3, Cloudflare R2, MinIO).
// The browser uploads directly with a short-lived signed PUT URL, then sends
// the object key with the report; reads go through short-lived signed GET URLs.
// Credentials come from the standard AWS variables (AWS_ACCESS_KEY_ID,
// AWS_SECRET_ACCESS_KEY) or the default AWS credential chain.

export const ALLOWED_IMAGE_TYPES = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" } as const;
export type ImageType = keyof typeof ALLOWED_IMAGE_TYPES;
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const UPLOAD_URL_TTL_SECONDS = 5 * 60;
const READ_URL_TTL_SECONDS = 15 * 60;

let client: S3Client | undefined;
const s3 = () => {
  if (!env.S3.bucket) throw new Error("STORAGE_NOT_CONFIGURED");
  client ??= new S3Client({ region: env.S3.region, endpoint: env.S3.endpoint, forcePathStyle: env.S3.forcePathStyle });
  return { client, bucket: env.S3.bucket };
};

// Keys are namespaced by uploader so a user can only attach their own uploads.
// Guests share `uploads/guest/` and can never reference a user's namespace.
export const GUEST_UPLOAD_OWNER = "guest";
export const uploadKeyPrefix = (ownerId: string) => `uploads/${ownerId}/`;
export const isOwnUploadKey = (ownerId: string, key: string) =>
  ownerId === GUEST_UPLOAD_OWNER
    ? /^uploads\/guest\/[0-9a-f-]{36}\.(jpg|png|webp)$/.test(key)
    : key.startsWith(uploadKeyPrefix(ownerId)) && /^uploads\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|png|webp)$/.test(key);

export const createUploadUrl = async (ownerId: string, contentType: ImageType) => {
  const { client, bucket } = s3();
  const key = `${uploadKeyPrefix(ownerId)}${randomUUID()}.${ALLOWED_IMAGE_TYPES[contentType]}`;
  // Content-Type is signed, so the PUT must send exactly the declared type.
  const uploadUrl = await getSignedUrl(client, new PutObjectCommand({ Bucket: bucket, Key: key, ContentType: contentType }), {
    expiresIn: UPLOAD_URL_TTL_SECONDS,
    signableHeaders: new Set(["content-type"]),
  });
  return { key, uploadUrl, contentType, expiresInSeconds: UPLOAD_URL_TTL_SECONDS, maxBytes: MAX_UPLOAD_BYTES };
};

export const createGuestUploadUrl = (contentType: ImageType) => createUploadUrl(GUEST_UPLOAD_OWNER, contentType);

// A signed PUT cannot cap the size, so the size and type are checked here,
// before the key is attached to a report.
export const assertUploadedImage = async (ownerId: string, key: string) => {
  if (!isOwnUploadKey(ownerId, key)) throw new Error("UPLOAD_INVALID");
  const { client, bucket } = s3();
  const head = await client.send(new HeadObjectCommand({ Bucket: bucket, Key: key })).catch(() => undefined);
  if (!head) throw new Error("UPLOAD_INVALID");
  if ((head.ContentLength ?? 0) > MAX_UPLOAD_BYTES) throw new Error("UPLOAD_TOO_LARGE");
  if (!head.ContentType || !(head.ContentType in ALLOWED_IMAGE_TYPES)) throw new Error("UPLOAD_INVALID");
  return head.ContentType;
};

export const signedReadUrl = async (key: string) => {
  const { client, bucket } = s3();
  return getSignedUrl(client, new GetObjectCommand({ Bucket: bucket, Key: key }), { expiresIn: READ_URL_TTL_SECONDS });
};
