-- CreateEnum
CREATE TYPE "OpportunityStatus" AS ENUM ('OPEN', 'VIEWED', 'DECLINED');

-- AlterTable
ALTER TABLE "ReportOpportunity" ADD COLUMN "status" "OpportunityStatus" NOT NULL DEFAULT 'OPEN';
