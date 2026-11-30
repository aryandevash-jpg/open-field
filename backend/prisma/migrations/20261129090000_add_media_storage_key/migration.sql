-- Photo uploads: a media row now points either at an external URL (as before)
-- or at an object in the private S3 bucket (storageKey). Additive: existing
-- rows all have a url and stay valid.
--
-- Rollback: DROP the CHECK and the column, then SET NOT NULL on "url". That
-- last step fails while any key-only rows exist; delete or convert them first.

ALTER TABLE "ReportMedia" ALTER COLUMN "url" DROP NOT NULL;
ALTER TABLE "ReportMedia" ADD COLUMN "storageKey" TEXT;

ALTER TABLE "ReportMedia" ADD CONSTRAINT "ReportMedia_source_check"
  CHECK (("url" IS NULL) <> ("storageKey" IS NULL));

CREATE UNIQUE INDEX "ReportMedia_storageKey_key" ON "ReportMedia"("storageKey");
