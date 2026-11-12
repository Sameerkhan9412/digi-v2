-- CreateEnum
CREATE TYPE "MatchChannel" AS ENUM ('INSTANT', 'DIGEST');

-- CreateTable
CREATE TABLE "CompanyDailyStat" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "productViews" INTEGER NOT NULL DEFAULT 0,
    "profileViews" INTEGER NOT NULL DEFAULT 0,
    "contactReveals" INTEGER NOT NULL DEFAULT 0,
    "enquiries" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CompanyDailyStat_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductDailyStat" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "views" INTEGER NOT NULL DEFAULT 0,
    "enquiries" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProductDailyStat_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LeadMatch" (
    "id" TEXT NOT NULL,
    "requirementId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "rank" INTEGER NOT NULL,
    "cityMatch" BOOLEAN NOT NULL DEFAULT false,
    "channel" "MatchChannel" NOT NULL,
    "notifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LeadMatch_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CompanyDailyStat_day_idx" ON "CompanyDailyStat"("day");

-- CreateIndex
CREATE UNIQUE INDEX "CompanyDailyStat_companyId_day_key" ON "CompanyDailyStat"("companyId", "day");

-- CreateIndex
CREATE INDEX "ProductDailyStat_companyId_day_idx" ON "ProductDailyStat"("companyId", "day");

-- CreateIndex
CREATE UNIQUE INDEX "ProductDailyStat_productId_day_key" ON "ProductDailyStat"("productId", "day");

-- CreateIndex
CREATE INDEX "LeadMatch_companyId_channel_notifiedAt_idx" ON "LeadMatch"("companyId", "channel", "notifiedAt");

-- CreateIndex
CREATE INDEX "LeadMatch_companyId_createdAt_idx" ON "LeadMatch"("companyId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "LeadMatch_requirementId_companyId_key" ON "LeadMatch"("requirementId", "companyId");

-- AddForeignKey
ALTER TABLE "CompanyDailyStat" ADD CONSTRAINT "CompanyDailyStat_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductDailyStat" ADD CONSTRAINT "ProductDailyStat_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductDailyStat" ADD CONSTRAINT "ProductDailyStat_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeadMatch" ADD CONSTRAINT "LeadMatch_requirementId_fkey" FOREIGN KEY ("requirementId") REFERENCES "Requirement"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeadMatch" ADD CONSTRAINT "LeadMatch_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Counters never go negative (ADR-0016).
ALTER TABLE "CompanyDailyStat" ADD CONSTRAINT "CompanyDailyStat_nonnegative"
  CHECK ("productViews" >= 0 AND "profileViews" >= 0 AND "contactReveals" >= 0 AND "enquiries" >= 0);
ALTER TABLE "ProductDailyStat" ADD CONSTRAINT "ProductDailyStat_nonnegative"
  CHECK ("views" >= 0 AND "enquiries" >= 0);
