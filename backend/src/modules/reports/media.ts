import type { ReportMedia } from "../../generated/prisma/client.js";
import { prisma } from "../../lib/prisma.js";
import { assertUploadedImage, signedReadUrl } from "../../lib/storage.js";
import type { MediaInput } from "./report.schema.js";

// Turns request media (external URLs or uploaded object keys) into rows for
// ReportMedia. Runs before the transaction: it calls S3.
export const resolveMedia = async (userId: string, media: MediaInput[]) => {
  const keys = media.flatMap((item) => ("key" in item ? [item.key] : []));
  if (new Set(keys).size !== keys.length) throw new Error("UPLOAD_ALREADY_USED");
  if (keys.length > 0 && (await prisma.reportMedia.count({ where: { storageKey: { in: keys } } })) > 0) {
    throw new Error("UPLOAD_ALREADY_USED");
  }
  return Promise.all(
    media.map(async (item) =>
      "key" in item
        ? { storageKey: item.key, contentType: await assertUploadedImage(userId, item.key) }
        : { url: item.url, contentType: item.contentType }
    )
  );
};

// Uploaded objects are private; readers get a short-lived signed URL.
export const presentMedia = (media: ReportMedia[]) =>
  Promise.all(
    media.map(async ({ storageKey, ...rest }) => ({
      ...rest,
      url: storageKey ? await signedReadUrl(storageKey) : rest.url,
      uploaded: storageKey !== null,
    }))
  );
