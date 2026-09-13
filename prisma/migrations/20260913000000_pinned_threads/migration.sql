-- AlterTable
ALTER TABLE "Thread" ADD COLUMN     "pinnedAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "Thread_authorId_pinnedAt_idx" ON "Thread"("authorId", "pinnedAt");

