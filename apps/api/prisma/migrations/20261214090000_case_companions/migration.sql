-- CreateTable
CREATE TABLE "CaseCompanion" (
    "id" TEXT NOT NULL,
    "caseId" TEXT NOT NULL,
    "userId" TEXT,
    "name" TEXT NOT NULL,
    "relation" TEXT NOT NULL,
    "tokenHash" TEXT,
    "tokenExpiresAt" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'invited',
    "canSeeCosts" BOOLEAN NOT NULL DEFAULT false,
    "canSeeDocuments" BOOLEAN NOT NULL DEFAULT false,
    "invitedById" TEXT NOT NULL,
    "acceptedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CaseCompanion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CompanionTask" (
    "id" TEXT NOT NULL,
    "companionId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'todo',
    "dueDate" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CompanionTask_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CaseCompanion_tokenHash_key" ON "CaseCompanion"("tokenHash");

-- CreateIndex
CREATE INDEX "CaseCompanion_caseId_idx" ON "CaseCompanion"("caseId");

-- CreateIndex
CREATE INDEX "CaseCompanion_userId_idx" ON "CaseCompanion"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "CompanionTask_companionId_type_key" ON "CompanionTask"("companionId", "type");

-- AddForeignKey
ALTER TABLE "CaseCompanion" ADD CONSTRAINT "CaseCompanion_caseId_fkey" FOREIGN KEY ("caseId") REFERENCES "MedicalTourismCase"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompanionTask" ADD CONSTRAINT "CompanionTask_companionId_fkey" FOREIGN KEY ("companionId") REFERENCES "CaseCompanion"("id") ON DELETE CASCADE ON UPDATE CASCADE;
