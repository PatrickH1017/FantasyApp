-- CreateTable
CREATE TABLE "StaffPin" (
    "threadId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "playerId" TEXT,
    "teamId" TEXT,
    "pinnedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StaffPin_pkey" PRIMARY KEY ("threadId","key")
);

-- CreateIndex
CREATE INDEX "StaffPin_key_createdAt_idx" ON "StaffPin"("key", "createdAt");

-- AddForeignKey
ALTER TABLE "StaffPin" ADD CONSTRAINT "StaffPin_threadId_fkey" FOREIGN KEY ("threadId") REFERENCES "Thread"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffPin" ADD CONSTRAINT "StaffPin_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffPin" ADD CONSTRAINT "StaffPin_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffPin" ADD CONSTRAINT "StaffPin_pinnedById_fkey" FOREIGN KEY ("pinnedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
