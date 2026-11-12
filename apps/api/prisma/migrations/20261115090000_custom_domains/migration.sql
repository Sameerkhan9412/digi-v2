-- AlterTable
ALTER TABLE "Company" ADD COLUMN     "domainToken" TEXT,
ADD COLUMN     "domainRequestedAt" TIMESTAMP(3),
ADD COLUMN     "domainCheckedAt" TIMESTAMP(3),
ADD COLUMN     "domainError" TEXT;

