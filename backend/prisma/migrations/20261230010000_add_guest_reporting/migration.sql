-- Guest reporting with email verification before publishing.
-- Additive except making Report.submittedByUserId and ReportHistory.actorUserId nullable.
--
-- Rollback (only safe while no guest reports exist):
--   DROP TABLE "GuestReportSubmission";
--   ALTER TABLE "Report" DROP CONSTRAINT "Report_reporter_check",
--     DROP CONSTRAINT "Report_guest_independent_check",
--     DROP CONSTRAINT "Report_guest_email_lowercase_check",
--     DROP COLUMN "guestEmail",
--     DROP COLUMN "guestName",
--     ALTER COLUMN "submittedByUserId" SET NOT NULL;
--   ALTER TABLE "ReportHistory" ALTER COLUMN "actorUserId" SET NOT NULL;

-- AlterTable
ALTER TABLE "Report"
  ALTER COLUMN "submittedByUserId" DROP NOT NULL,
  ADD COLUMN "guestEmail" TEXT,
  ADD COLUMN "guestName" TEXT;

-- AlterTable
ALTER TABLE "ReportHistory"
  ALTER COLUMN "actorUserId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "GuestReportSubmission" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "location" geography(Point, 4326) NOT NULL,
    "media" JSONB NOT NULL DEFAULT '[]',
    "guestEmail" TEXT NOT NULL,
    "guestName" TEXT,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "confirmedAt" TIMESTAMPTZ(3),
    "reportId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GuestReportSubmission_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "GuestReportSubmission_tokenHash_key" ON "GuestReportSubmission"("tokenHash");

-- CreateIndex
CREATE UNIQUE INDEX "GuestReportSubmission_reportId_key" ON "GuestReportSubmission"("reportId");

-- CreateIndex
CREATE INDEX "GuestReportSubmission_guestEmail_idx" ON "GuestReportSubmission"("guestEmail");

-- CreateIndex
CREATE INDEX "GuestReportSubmission_expiresAt_idx" ON "GuestReportSubmission"("expiresAt");

-- AddForeignKey
ALTER TABLE "GuestReportSubmission" ADD CONSTRAINT "GuestReportSubmission_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GuestReportSubmission" ADD CONSTRAINT "GuestReportSubmission_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "Report"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Hand-written integrity constraints
ALTER TABLE "Report"
  ADD CONSTRAINT "Report_reporter_check"
    CHECK (("submittedByUserId" IS NOT NULL) <> ("guestEmail" IS NOT NULL)),
  ADD CONSTRAINT "Report_guest_independent_check"
    CHECK ("submittedByUserId" IS NOT NULL OR "eventId" IS NULL),
  ADD CONSTRAINT "Report_guest_email_lowercase_check"
    CHECK ("guestEmail" IS NULL OR "guestEmail" = lower("guestEmail"));

ALTER TABLE "GuestReportSubmission"
  ADD CONSTRAINT "GuestReportSubmission_email_lowercase_check"
    CHECK ("guestEmail" = lower("guestEmail")),
  ADD CONSTRAINT "GuestReportSubmission_confirmed_report_check"
    CHECK (("confirmedAt" IS NULL) = ("reportId" IS NULL));
