-- CreateEnum
CREATE TYPE "FantasyTradeStatus" AS ENUM ('PENDING', 'ACCEPTED', 'REJECTED', 'WITHDRAWN', 'VOID');

-- CreateTable
CREATE TABLE "FantasyTradeOffer" (
    "id" TEXT NOT NULL,
    "leagueSeasonId" TEXT NOT NULL,
    "fromTeamSeasonId" TEXT NOT NULL,
    "toTeamSeasonId" TEXT NOT NULL,
    "proposedById" TEXT,
    "status" "FantasyTradeStatus" NOT NULL DEFAULT 'PENDING',
    "message" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FantasyTradeOffer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FantasyTradeOfferPlayer" (
    "offerId" TEXT NOT NULL,
    "playerId" TEXT NOT NULL,
    "fromTeamSeasonId" TEXT NOT NULL,

    CONSTRAINT "FantasyTradeOfferPlayer_pkey" PRIMARY KEY ("offerId","playerId")
);

-- CreateIndex
CREATE INDEX "FantasyTradeOffer_toTeamSeasonId_status_idx" ON "FantasyTradeOffer"("toTeamSeasonId", "status");

-- CreateIndex
CREATE INDEX "FantasyTradeOffer_fromTeamSeasonId_status_idx" ON "FantasyTradeOffer"("fromTeamSeasonId", "status");

-- CreateIndex
CREATE INDEX "FantasyTradeOffer_leagueSeasonId_status_createdAt_idx" ON "FantasyTradeOffer"("leagueSeasonId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "FantasyTradeOfferPlayer_playerId_idx" ON "FantasyTradeOfferPlayer"("playerId");

-- AddForeignKey
ALTER TABLE "FantasyTradeOffer" ADD CONSTRAINT "FantasyTradeOffer_leagueSeasonId_fkey" FOREIGN KEY ("leagueSeasonId") REFERENCES "FantasyLeagueSeason"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FantasyTradeOffer" ADD CONSTRAINT "FantasyTradeOffer_fromTeamSeasonId_fkey" FOREIGN KEY ("fromTeamSeasonId") REFERENCES "FantasyTeamSeason"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FantasyTradeOffer" ADD CONSTRAINT "FantasyTradeOffer_toTeamSeasonId_fkey" FOREIGN KEY ("toTeamSeasonId") REFERENCES "FantasyTeamSeason"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FantasyTradeOffer" ADD CONSTRAINT "FantasyTradeOffer_proposedById_fkey" FOREIGN KEY ("proposedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FantasyTradeOfferPlayer" ADD CONSTRAINT "FantasyTradeOfferPlayer_offerId_fkey" FOREIGN KEY ("offerId") REFERENCES "FantasyTradeOffer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FantasyTradeOfferPlayer" ADD CONSTRAINT "FantasyTradeOfferPlayer_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE CASCADE ON UPDATE CASCADE;

