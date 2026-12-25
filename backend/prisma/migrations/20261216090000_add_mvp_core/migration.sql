-- MVP core: event meeting points, organizations leaving an event, email
-- invitations to organizations, and an opt-out for report-update emails.
-- Additive: existing events get no location, existing users get
-- emailNotifications = true, and no participation row changes status.
--
-- Rollback: DROP TABLE "OrganizationInvitation";
-- ALTER TABLE "User" DROP COLUMN "emailNotifications";
-- ALTER TABLE "Event" DROP CONSTRAINT "Event_location_name_check",
--   DROP COLUMN "location", DROP COLUMN "locationName";
-- The enum value WITHDRAWN cannot be dropped in PostgreSQL; first move rows
-- back (UPDATE "EventParticipation" SET "status" = 'REMOVED' WHERE "status" =
-- 'WITHDRAWN'), then recreate the type without it if really needed.

-- AlterEnum
ALTER TYPE "ParticipationStatus" ADD VALUE 'WITHDRAWN';

-- AlterTable
ALTER TABLE "Event" ADD COLUMN     "location" geography(Point, 4326),
ADD COLUMN     "locationName" TEXT;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "emailNotifications" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "OrganizationInvitation" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "role" "OrganizationRole" NOT NULL DEFAULT 'MEMBER',
    "tokenHash" TEXT NOT NULL,
    "invitedByUserId" TEXT NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "acceptedAt" TIMESTAMPTZ(3),
    "acceptedByUserId" TEXT,
    "revokedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrganizationInvitation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "OrganizationInvitation_tokenHash_key" ON "OrganizationInvitation"("tokenHash");

-- CreateIndex
CREATE INDEX "OrganizationInvitation_organizationId_email_idx" ON "OrganizationInvitation"("organizationId", "email");

-- CreateIndex
CREATE INDEX "Event_location_idx" ON "Event" USING GIST ("location");

-- AddForeignKey
ALTER TABLE "OrganizationInvitation" ADD CONSTRAINT "OrganizationInvitation_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrganizationInvitation" ADD CONSTRAINT "OrganizationInvitation_invitedByUserId_fkey" FOREIGN KEY ("invitedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrganizationInvitation" ADD CONSTRAINT "OrganizationInvitation_acceptedByUserId_fkey" FOREIGN KEY ("acceptedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Hand-written checks (Prisma does not model CHECK constraints).

-- A place name only makes sense with a point on the map.
ALTER TABLE "Event" ADD CONSTRAINT "Event_location_name_check"
  CHECK ("locationName" IS NULL OR "location" IS NOT NULL);

-- Invitations are matched on lower-case email; owners are never invited (an
-- owner promotes a member instead); an invitation is accepted or revoked, not both.
ALTER TABLE "OrganizationInvitation" ADD CONSTRAINT "OrganizationInvitation_email_lower_check"
  CHECK ("email" = lower("email"));
ALTER TABLE "OrganizationInvitation" ADD CONSTRAINT "OrganizationInvitation_role_check"
  CHECK ("role" <> 'OWNER');
ALTER TABLE "OrganizationInvitation" ADD CONSTRAINT "OrganizationInvitation_outcome_check"
  CHECK (NOT ("acceptedAt" IS NOT NULL AND "revokedAt" IS NOT NULL)
         AND ("acceptedAt" IS NULL) = ("acceptedByUserId" IS NULL));
