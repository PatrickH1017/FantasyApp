-- CreateEnum
CREATE TYPE "ContentFlagKind" AS ENUM ('THREAD', 'COMMENT', 'PROFILE', 'FANTASY');

-- CreateEnum
CREATE TYPE "ContentFlagAction" AS ENUM ('FLAGGED', 'BLOCKED');

-- CreateTable
CREATE TABLE "ContentFlag" (
    "id" TEXT NOT NULL,
    "kind" "ContentFlagKind" NOT NULL,
    "action" "ContentFlagAction" NOT NULL,
    "targetId" TEXT,
    "path" TEXT,
    "authorId" TEXT,
    "terms" TEXT[],
    "excerpt" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ContentFlag_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ContentFlag_action_createdAt_idx" ON "ContentFlag"("action", "createdAt");

-- CreateIndex
CREATE INDEX "ContentFlag_authorId_idx" ON "ContentFlag"("authorId");

-- AddForeignKey
ALTER TABLE "ContentFlag" ADD CONSTRAINT "ContentFlag_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

