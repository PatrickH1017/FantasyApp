-- AlterEnum
ALTER TYPE "SeasonStatus" ADD VALUE 'BRACKET';

-- AlterTable
ALTER TABLE "Season" ADD COLUMN     "bracketRound" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "bracketRoundClosesAt" TIMESTAMP(3),
ADD COLUMN     "bracketRoundDays" INTEGER NOT NULL DEFAULT 4,
ADD COLUMN     "bracketSize" INTEGER;

-- CreateTable
CREATE TABLE "BracketMatch" (
    "id" TEXT NOT NULL,
    "seasonYear" INTEGER NOT NULL,
    "round" INTEGER NOT NULL,
    "slot" INTEGER NOT NULL,
    "homePlayerId" TEXT,
    "homeSeed" INTEGER,
    "awayPlayerId" TEXT,
    "awaySeed" INTEGER,
    "winnerPlayerId" TEXT,
    "decidedAt" TIMESTAMP(3),

    CONSTRAINT "BracketMatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BracketVote" (
    "matchId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "playerId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BracketVote_pkey" PRIMARY KEY ("matchId","userId")
);

-- CreateIndex
CREATE UNIQUE INDEX "BracketMatch_seasonYear_round_slot_key" ON "BracketMatch"("seasonYear", "round", "slot");

-- CreateIndex
CREATE INDEX "BracketVote_matchId_playerId_idx" ON "BracketVote"("matchId", "playerId");

-- AddForeignKey
ALTER TABLE "BracketMatch" ADD CONSTRAINT "BracketMatch_seasonYear_fkey" FOREIGN KEY ("seasonYear") REFERENCES "Season"("year") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BracketMatch" ADD CONSTRAINT "BracketMatch_homePlayerId_fkey" FOREIGN KEY ("homePlayerId") REFERENCES "Player"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BracketMatch" ADD CONSTRAINT "BracketMatch_awayPlayerId_fkey" FOREIGN KEY ("awayPlayerId") REFERENCES "Player"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BracketMatch" ADD CONSTRAINT "BracketMatch_winnerPlayerId_fkey" FOREIGN KEY ("winnerPlayerId") REFERENCES "Player"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BracketVote" ADD CONSTRAINT "BracketVote_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "BracketMatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BracketVote" ADD CONSTRAINT "BracketVote_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

