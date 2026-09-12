-- CreateEnum
CREATE TYPE "FantasyLineupSlot" AS ENUM ('QB', 'RB', 'WR', 'TE', 'FLEX', 'BN', 'IR');

-- AlterEnum
ALTER TYPE "FantasyDraftStatus" ADD VALUE 'PAUSED';

-- AlterTable
ALTER TABLE "FantasyDraft" ADD COLUMN     "clockEndsAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "FantasyTeamSeason" ADD COLUMN     "autoPilot" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "FantasyLineupEntry" (
    "teamSeasonId" TEXT NOT NULL,
    "week" INTEGER NOT NULL,
    "playerId" TEXT NOT NULL,
    "slot" "FantasyLineupSlot" NOT NULL,
    "points" DOUBLE PRECISION,

    CONSTRAINT "FantasyLineupEntry_pkey" PRIMARY KEY ("teamSeasonId","week","playerId")
);

-- CreateTable
CREATE TABLE "PlayerWeekStat" (
    "playerId" TEXT NOT NULL,
    "season" INTEGER NOT NULL,
    "week" INTEGER NOT NULL,
    "passingYards" INTEGER NOT NULL DEFAULT 0,
    "passingTds" INTEGER NOT NULL DEFAULT 0,
    "interceptions" INTEGER NOT NULL DEFAULT 0,
    "rushingYards" INTEGER NOT NULL DEFAULT 0,
    "rushingTds" INTEGER NOT NULL DEFAULT 0,
    "receptions" INTEGER NOT NULL DEFAULT 0,
    "receivingYards" INTEGER NOT NULL DEFAULT 0,
    "receivingTds" INTEGER NOT NULL DEFAULT 0,
    "fumblesLost" INTEGER NOT NULL DEFAULT 0,
    "twoPointConversions" INTEGER NOT NULL DEFAULT 0,
    "simulated" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlayerWeekStat_pkey" PRIMARY KEY ("playerId","season","week")
);

-- CreateIndex
CREATE INDEX "FantasyLineupEntry_teamSeasonId_week_idx" ON "FantasyLineupEntry"("teamSeasonId", "week");

-- AddForeignKey
ALTER TABLE "FantasyLineupEntry" ADD CONSTRAINT "FantasyLineupEntry_teamSeasonId_fkey" FOREIGN KEY ("teamSeasonId") REFERENCES "FantasyTeamSeason"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FantasyLineupEntry" ADD CONSTRAINT "FantasyLineupEntry_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlayerWeekStat" ADD CONSTRAINT "PlayerWeekStat_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE CASCADE ON UPDATE CASCADE;

