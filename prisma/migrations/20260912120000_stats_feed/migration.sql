-- AlterTable
ALTER TABLE "Player" ADD COLUMN     "sportsDataId" INTEGER;

-- AlterTable
ALTER TABLE "PlayerWeekStat" ADD COLUMN     "source" TEXT;

-- CreateIndex
CREATE INDEX "Player_sportsDataId_idx" ON "Player"("sportsDataId");

