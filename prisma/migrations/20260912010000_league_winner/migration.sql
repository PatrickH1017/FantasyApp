-- CreateEnum
CREATE TYPE "SeasonStatus" AS ENUM ('PREDICTIONS', 'LOCKED', 'COMPLETE');

-- AlterTable
ALTER TABLE "Player" ADD COLUMN     "leagueWinnerEligible" BOOLEAN,
ADD COLUMN     "preseasonRank" INTEGER;

-- CreateTable
CREATE TABLE "Season" (
    "year" INTEGER NOT NULL,
    "status" "SeasonStatus" NOT NULL DEFAULT 'PREDICTIONS',
    "predictionsCloseAt" TIMESTAMP(3) NOT NULL,
    "minRank" INTEGER NOT NULL DEFAULT 60,
    "winnerPlayerId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Season_pkey" PRIMARY KEY ("year")
);

-- CreateTable
CREATE TABLE "LeagueWinnerPick" (
    "seasonYear" INTEGER NOT NULL,
    "userId" TEXT NOT NULL,
    "playerId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LeagueWinnerPick_pkey" PRIMARY KEY ("seasonYear","userId")
);

-- CreateTable
CREATE TABLE "UserBadge" (
    "userId" TEXT NOT NULL,
    "badge" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "awardedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserBadge_pkey" PRIMARY KEY ("userId","badge")
);

-- CreateIndex
CREATE INDEX "LeagueWinnerPick_seasonYear_playerId_idx" ON "LeagueWinnerPick"("seasonYear", "playerId");

-- AddForeignKey
ALTER TABLE "Season" ADD CONSTRAINT "Season_winnerPlayerId_fkey" FOREIGN KEY ("winnerPlayerId") REFERENCES "Player"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeagueWinnerPick" ADD CONSTRAINT "LeagueWinnerPick_seasonYear_fkey" FOREIGN KEY ("seasonYear") REFERENCES "Season"("year") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeagueWinnerPick" ADD CONSTRAINT "LeagueWinnerPick_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeagueWinnerPick" ADD CONSTRAINT "LeagueWinnerPick_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserBadge" ADD CONSTRAINT "UserBadge_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
