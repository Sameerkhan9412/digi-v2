-- CreateEnum
CREATE TYPE "FlipbookStatus" AS ENUM ('DRAFT', 'PUBLISHED');

-- CreateTable
CREATE TABLE "Flipbook" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "status" "FlipbookStatus" NOT NULL DEFAULT 'DRAFT',
    "pages" JSONB NOT NULL,
    "config" JSONB NOT NULL,
    "publishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Flipbook_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Flipbook_companyId_key" ON "Flipbook"("companyId");

-- CreateIndex
CREATE INDEX "Flipbook_status_idx" ON "Flipbook"("status");

-- AddForeignKey
ALTER TABLE "Flipbook" ADD CONSTRAINT "Flipbook_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;
