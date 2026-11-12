-- CreateEnum
CREATE TYPE "MessageKind" AS ENUM ('TEXT', 'QUOTATION', 'SYSTEM');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "LeadSource" ADD VALUE 'BUY_LEAD';
ALTER TYPE "LeadSource" ADD VALUE 'CONTACT_REVEAL';

-- DropIndex
DROP INDEX "LeadUnlock_companyId_idx";

-- AlterTable
ALTER TABLE "Enquiry" ADD COLUMN     "requirementId" TEXT;

-- AlterTable
ALTER TABLE "Message" ADD COLUMN     "kind" "MessageKind" NOT NULL DEFAULT 'TEXT',
ADD COLUMN     "quotationId" TEXT;

-- CreateIndex
CREATE INDEX "Enquiry_requirementId_idx" ON "Enquiry"("requirementId");

-- CreateIndex
CREATE INDEX "Enquiry_email_idx" ON "Enquiry"("email");

-- CreateIndex
CREATE INDEX "Message_enquiryId_readAt_idx" ON "Message"("enquiryId", "readAt");

-- CreateIndex
CREATE INDEX "Requirement_contactEmail_idx" ON "Requirement"("contactEmail");

-- CreateIndex
CREATE INDEX "LeadUnlock_companyId_createdAt_idx" ON "LeadUnlock"("companyId", "createdAt");

-- AddForeignKey
ALTER TABLE "Enquiry" ADD CONSTRAINT "Enquiry_requirementId_fkey" FOREIGN KEY ("requirementId") REFERENCES "Requirement"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "Quotation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

