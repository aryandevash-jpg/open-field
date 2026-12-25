-- Per-field diff for EDITED report history rows.
-- Nullable: every other action keeps null.

ALTER TABLE "ReportHistory" ADD COLUMN "details" jsonb;
