-- CreateEnum
CREATE TYPE "PostKind" AS ENUM ('THREAD', 'MOMENT');

-- AlterTable
ALTER TABLE "Thread" ADD COLUMN     "isHighlight" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "kind" "PostKind" NOT NULL DEFAULT 'THREAD',
ADD COLUMN     "mediaUrl" TEXT;

-- CreateIndex
CREATE INDEX "Thread_kind_createdAt_idx" ON "Thread"("kind", "createdAt");

-- CreateIndex
CREATE INDEX "Thread_kind_score_idx" ON "Thread"("kind", "score");
