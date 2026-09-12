-- AlterTable
ALTER TABLE "Thread" ALTER COLUMN "playerId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "ThreadPlayer" (
    "threadId" TEXT NOT NULL,
    "playerId" TEXT NOT NULL,
    "order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ThreadPlayer_pkey" PRIMARY KEY ("threadId","playerId")
);

-- CreateIndex
CREATE INDEX "ThreadPlayer_playerId_idx" ON "ThreadPlayer"("playerId");

-- AddForeignKey
ALTER TABLE "ThreadPlayer" ADD CONSTRAINT "ThreadPlayer_threadId_fkey" FOREIGN KEY ("threadId") REFERENCES "Thread"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ThreadPlayer" ADD CONSTRAINT "ThreadPlayer_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Every existing thread is about exactly one player: carry that over as its first tag.
INSERT INTO "ThreadPlayer" ("threadId", "playerId", "order")
SELECT "id", "playerId", 0 FROM "Thread" WHERE "playerId" IS NOT NULL
ON CONFLICT DO NOTHING;
