-- CreateEnum
CREATE TYPE "CrmStaffRole" AS ENUM ('SALES_MANAGER', 'TELECALLER', 'VIEWER');

-- CreateEnum
CREATE TYPE "CrmTemperature" AS ENUM ('UNSCORED', 'COLD', 'WARM', 'HOT', 'SUPER_HOT');

-- CreateEnum
CREATE TYPE "CrmLeadStatus" AS ENUM ('NEW', 'CONTACTED', 'INTERESTED', 'FOLLOW_UP', 'PAYMENT_PENDING', 'CONVERTED', 'LOST', 'DO_NOT_CONTACT');

-- CreateEnum
CREATE TYPE "CrmLeadSource" AS ENUM ('REGISTRATION', 'HISTORICAL_SYNC', 'IMPORT', 'MANUAL');

-- CreateEnum
CREATE TYPE "CrmEventStatus" AS ENUM ('PENDING', 'PROCESSED', 'SKIPPED', 'FAILED');

-- CreateEnum
CREATE TYPE "CrmFollowUpKind" AS ENUM ('FIRST_CONTACT', 'FOLLOW_UP', 'CALLBACK');

-- CreateEnum
CREATE TYPE "CrmFollowUpStatus" AS ENUM ('OPEN', 'DONE', 'CANCELLED');

-- CreateTable
CREATE TABLE "CrmStaff" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" "CrmStaffRole" NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "isAvailable" BOOLEAN NOT NULL DEFAULT true,
    "dailyCallTarget" INTEGER NOT NULL DEFAULT 40,
    "monthlySalesTarget" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CrmStaff_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmLead" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "companyId" TEXT,
    "source" "CrmLeadSource" NOT NULL DEFAULT 'REGISTRATION',
    "name" TEXT,
    "companyName" TEXT,
    "phone" TEXT,
    "email" TEXT NOT NULL,
    "businessType" TEXT,
    "city" TEXT,
    "state" TEXT,
    "customerType" TEXT NOT NULL DEFAULT 'BUYER',
    "score" INTEGER NOT NULL DEFAULT 0,
    "temperature" "CrmTemperature" NOT NULL DEFAULT 'UNSCORED',
    "status" "CrmLeadStatus" NOT NULL DEFAULT 'NEW',
    "assignedToId" TEXT,
    "assignedAt" TIMESTAMP(3),
    "registeredAt" TIMESTAMP(3) NOT NULL,
    "firstContactAt" TIMESTAMP(3),
    "firstContactDueAt" TIMESTAMP(3),
    "lastActivityAt" TIMESTAMP(3),
    "lastActivityType" TEXT,
    "lastCallAt" TIMESTAMP(3),
    "nextFollowUpAt" TIMESTAMP(3),
    "doNotContact" BOOLEAN NOT NULL DEFAULT false,
    "convertedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CrmLead_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmActivity" (
    "id" TEXT NOT NULL,
    "leadId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "entityRef" TEXT,
    "points" INTEGER NOT NULL DEFAULT 0,
    "occurredAt" TIMESTAMP(3) NOT NULL,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "eventId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CrmActivity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmScoreEntry" (
    "id" TEXT NOT NULL,
    "leadId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "points" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "occurredAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CrmScoreEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmScoringRule" (
    "id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "points" INTEGER NOT NULL,
    "windowCap" INTEGER NOT NULL DEFAULT 1,
    "isEnabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CrmScoringRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmLeadTag" (
    "id" TEXT NOT NULL,
    "leadId" TEXT NOT NULL,
    "tag" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CrmLeadTag_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmFollowUp" (
    "id" TEXT NOT NULL,
    "leadId" TEXT NOT NULL,
    "kind" "CrmFollowUpKind" NOT NULL,
    "status" "CrmFollowUpStatus" NOT NULL DEFAULT 'OPEN',
    "dueAt" TIMESTAMP(3) NOT NULL,
    "assigneeId" TEXT,
    "note" TEXT,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CrmFollowUp_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmEvent" (
    "id" TEXT NOT NULL,
    "eventKey" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "entityRef" TEXT,
    "occurredAt" TIMESTAMP(3) NOT NULL,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "historical" BOOLEAN NOT NULL DEFAULT false,
    "status" "CrmEventStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "processedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CrmEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmSetting" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CrmSetting_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE UNIQUE INDEX "CrmStaff_userId_key" ON "CrmStaff"("userId");

-- CreateIndex
CREATE INDEX "CrmStaff_role_isActive_isAvailable_idx" ON "CrmStaff"("role", "isActive", "isAvailable");

-- CreateIndex
CREATE UNIQUE INDEX "CrmLead_userId_key" ON "CrmLead"("userId");

-- CreateIndex
CREATE INDEX "CrmLead_temperature_score_idx" ON "CrmLead"("temperature", "score");

-- CreateIndex
CREATE INDEX "CrmLead_status_idx" ON "CrmLead"("status");

-- CreateIndex
CREATE INDEX "CrmLead_assignedToId_status_idx" ON "CrmLead"("assignedToId", "status");

-- CreateIndex
CREATE INDEX "CrmLead_registeredAt_idx" ON "CrmLead"("registeredAt");

-- CreateIndex
CREATE INDEX "CrmLead_lastActivityAt_idx" ON "CrmLead"("lastActivityAt");

-- CreateIndex
CREATE INDEX "CrmLead_nextFollowUpAt_idx" ON "CrmLead"("nextFollowUpAt");

-- CreateIndex
CREATE UNIQUE INDEX "CrmActivity_eventId_key" ON "CrmActivity"("eventId");

-- CreateIndex
CREATE INDEX "CrmActivity_leadId_occurredAt_idx" ON "CrmActivity"("leadId", "occurredAt");

-- CreateIndex
CREATE INDEX "CrmActivity_userId_type_occurredAt_idx" ON "CrmActivity"("userId", "type", "occurredAt");

-- CreateIndex
CREATE INDEX "CrmScoreEntry_leadId_occurredAt_idx" ON "CrmScoreEntry"("leadId", "occurredAt");

-- CreateIndex
CREATE INDEX "CrmScoreEntry_leadId_type_occurredAt_idx" ON "CrmScoreEntry"("leadId", "type", "occurredAt");

-- CreateIndex
CREATE UNIQUE INDEX "CrmScoringRule_type_key" ON "CrmScoringRule"("type");

-- CreateIndex
CREATE UNIQUE INDEX "CrmLeadTag_leadId_tag_key" ON "CrmLeadTag"("leadId", "tag");

-- CreateIndex
CREATE INDEX "CrmFollowUp_leadId_status_idx" ON "CrmFollowUp"("leadId", "status");

-- CreateIndex
CREATE INDEX "CrmFollowUp_assigneeId_status_dueAt_idx" ON "CrmFollowUp"("assigneeId", "status", "dueAt");

-- CreateIndex
CREATE INDEX "CrmFollowUp_status_dueAt_idx" ON "CrmFollowUp"("status", "dueAt");

-- CreateIndex
CREATE UNIQUE INDEX "CrmEvent_eventKey_key" ON "CrmEvent"("eventKey");

-- CreateIndex
CREATE INDEX "CrmEvent_status_occurredAt_idx" ON "CrmEvent"("status", "occurredAt");

-- CreateIndex
CREATE INDEX "CrmEvent_userId_occurredAt_idx" ON "CrmEvent"("userId", "occurredAt");

-- AddForeignKey
ALTER TABLE "CrmStaff" ADD CONSTRAINT "CrmStaff_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmLead" ADD CONSTRAINT "CrmLead_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmLead" ADD CONSTRAINT "CrmLead_assignedToId_fkey" FOREIGN KEY ("assignedToId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmActivity" ADD CONSTRAINT "CrmActivity_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "CrmLead"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmScoreEntry" ADD CONSTRAINT "CrmScoreEntry_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "CrmLead"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmLeadTag" ADD CONSTRAINT "CrmLeadTag_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "CrmLead"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmFollowUp" ADD CONSTRAINT "CrmFollowUp_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "CrmLead"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmFollowUp" ADD CONSTRAINT "CrmFollowUp_assigneeId_fkey" FOREIGN KEY ("assigneeId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

