-- CreateEnum
CREATE TYPE "FantasySeasonStatus" AS ENUM ('SETUP', 'DRAFTING', 'IN_SEASON', 'PLAYOFFS', 'COMPLETE');

-- CreateEnum
CREATE TYPE "FantasyDraftType" AS ENUM ('SNAKE', 'AUCTION');

-- CreateEnum
CREATE TYPE "FantasyDraftStatus" AS ENUM ('SCHEDULED', 'IN_PROGRESS', 'COMPLETE');

-- CreateEnum
CREATE TYPE "FantasyAcquisition" AS ENUM ('DRAFT', 'WAIVER', 'TRADE', 'FREE_AGENT');

-- CreateTable
CREATE TABLE "FantasyLeague" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "commissionerId" TEXT NOT NULL,
    "inviteCode" TEXT NOT NULL,
    "qbSlots" INTEGER NOT NULL DEFAULT 1,
    "rbSlots" INTEGER NOT NULL DEFAULT 2,
    "wrSlots" INTEGER NOT NULL DEFAULT 2,
    "teSlots" INTEGER NOT NULL DEFAULT 1,
    "flexSlots" INTEGER NOT NULL DEFAULT 1,
    "benchSlots" INTEGER NOT NULL DEFAULT 6,
    "irSlots" INTEGER NOT NULL DEFAULT 1,
    "regularSeasonWeeks" INTEGER NOT NULL DEFAULT 14,
    "playoffTeams" INTEGER NOT NULL DEFAULT 6,
    "playoffWeeks" INTEGER NOT NULL DEFAULT 3,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FantasyLeague_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FantasyScoringRule" (
    "leagueId" TEXT NOT NULL,
    "statKey" TEXT NOT NULL,
    "points" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "FantasyScoringRule_pkey" PRIMARY KEY ("leagueId","statKey")
);

-- CreateTable
CREATE TABLE "FantasyLeagueSeason" (
    "id" TEXT NOT NULL,
    "leagueId" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "status" "FantasySeasonStatus" NOT NULL DEFAULT 'SETUP',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FantasyLeagueSeason_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FantasyTeam" (
    "id" TEXT NOT NULL,
    "leagueId" TEXT NOT NULL,
    "ownerId" TEXT,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FantasyTeam_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FantasyTeamSeason" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "leagueSeasonId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "wins" INTEGER NOT NULL DEFAULT 0,
    "losses" INTEGER NOT NULL DEFAULT 0,
    "ties" INTEGER NOT NULL DEFAULT 0,
    "pointsFor" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "pointsAgainst" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "draftPosition" INTEGER,
    "finalRank" INTEGER,
    "madePlayoffs" BOOLEAN NOT NULL DEFAULT false,
    "isChampion" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "FantasyTeamSeason_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FantasyDraft" (
    "id" TEXT NOT NULL,
    "leagueSeasonId" TEXT NOT NULL,
    "type" "FantasyDraftType" NOT NULL DEFAULT 'SNAKE',
    "status" "FantasyDraftStatus" NOT NULL DEFAULT 'SCHEDULED',
    "scheduledAt" TIMESTAMP(3),
    "pickClockSeconds" INTEGER NOT NULL DEFAULT 90,

    CONSTRAINT "FantasyDraft_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FantasyDraftPick" (
    "id" TEXT NOT NULL,
    "draftId" TEXT NOT NULL,
    "round" INTEGER NOT NULL,
    "pickNumber" INTEGER NOT NULL,
    "teamSeasonId" TEXT NOT NULL,
    "playerId" TEXT NOT NULL,
    "pickedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FantasyDraftPick_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FantasyRosterEntry" (
    "teamSeasonId" TEXT NOT NULL,
    "playerId" TEXT NOT NULL,
    "acquiredVia" "FantasyAcquisition" NOT NULL DEFAULT 'DRAFT',
    "acquiredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FantasyRosterEntry_pkey" PRIMARY KEY ("teamSeasonId","playerId")
);

-- CreateTable
CREATE TABLE "FantasyMatchup" (
    "id" TEXT NOT NULL,
    "leagueSeasonId" TEXT NOT NULL,
    "week" INTEGER NOT NULL,
    "homeTeamSeasonId" TEXT NOT NULL,
    "awayTeamSeasonId" TEXT NOT NULL,
    "homeScore" DOUBLE PRECISION,
    "awayScore" DOUBLE PRECISION,
    "isPlayoff" BOOLEAN NOT NULL DEFAULT false,
    "playoffRound" INTEGER,

    CONSTRAINT "FantasyMatchup_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlayerSeasonStat" (
    "playerId" TEXT NOT NULL,
    "season" INTEGER NOT NULL,
    "gamesPlayed" INTEGER NOT NULL DEFAULT 0,
    "fantasyPointsStd" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "fantasyPointsPpr" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "passingYards" INTEGER NOT NULL DEFAULT 0,
    "passingTds" INTEGER NOT NULL DEFAULT 0,
    "interceptions" INTEGER NOT NULL DEFAULT 0,
    "rushingYards" INTEGER NOT NULL DEFAULT 0,
    "rushingTds" INTEGER NOT NULL DEFAULT 0,
    "receptions" INTEGER NOT NULL DEFAULT 0,
    "receivingYards" INTEGER NOT NULL DEFAULT 0,
    "receivingTds" INTEGER NOT NULL DEFAULT 0,
    "fumblesLost" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlayerSeasonStat_pkey" PRIMARY KEY ("playerId","season")
);

-- CreateIndex
CREATE UNIQUE INDEX "FantasyLeague_inviteCode_key" ON "FantasyLeague"("inviteCode");

-- CreateIndex
CREATE UNIQUE INDEX "FantasyLeagueSeason_leagueId_year_key" ON "FantasyLeagueSeason"("leagueId", "year");

-- CreateIndex
CREATE UNIQUE INDEX "FantasyTeam_leagueId_ownerId_key" ON "FantasyTeam"("leagueId", "ownerId");

-- CreateIndex
CREATE UNIQUE INDEX "FantasyTeamSeason_teamId_leagueSeasonId_key" ON "FantasyTeamSeason"("teamId", "leagueSeasonId");

-- CreateIndex
CREATE UNIQUE INDEX "FantasyDraft_leagueSeasonId_key" ON "FantasyDraft"("leagueSeasonId");

-- CreateIndex
CREATE UNIQUE INDEX "FantasyDraftPick_draftId_pickNumber_key" ON "FantasyDraftPick"("draftId", "pickNumber");

-- CreateIndex
CREATE UNIQUE INDEX "FantasyDraftPick_draftId_playerId_key" ON "FantasyDraftPick"("draftId", "playerId");

-- CreateIndex
CREATE INDEX "FantasyMatchup_leagueSeasonId_week_idx" ON "FantasyMatchup"("leagueSeasonId", "week");

-- CreateIndex
CREATE UNIQUE INDEX "FantasyMatchup_leagueSeasonId_week_homeTeamSeasonId_key" ON "FantasyMatchup"("leagueSeasonId", "week", "homeTeamSeasonId");

-- AddForeignKey
ALTER TABLE "FantasyLeague" ADD CONSTRAINT "FantasyLeague_commissionerId_fkey" FOREIGN KEY ("commissionerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FantasyScoringRule" ADD CONSTRAINT "FantasyScoringRule_leagueId_fkey" FOREIGN KEY ("leagueId") REFERENCES "FantasyLeague"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FantasyLeagueSeason" ADD CONSTRAINT "FantasyLeagueSeason_leagueId_fkey" FOREIGN KEY ("leagueId") REFERENCES "FantasyLeague"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FantasyTeam" ADD CONSTRAINT "FantasyTeam_leagueId_fkey" FOREIGN KEY ("leagueId") REFERENCES "FantasyLeague"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FantasyTeam" ADD CONSTRAINT "FantasyTeam_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FantasyTeamSeason" ADD CONSTRAINT "FantasyTeamSeason_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "FantasyTeam"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FantasyTeamSeason" ADD CONSTRAINT "FantasyTeamSeason_leagueSeasonId_fkey" FOREIGN KEY ("leagueSeasonId") REFERENCES "FantasyLeagueSeason"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FantasyDraft" ADD CONSTRAINT "FantasyDraft_leagueSeasonId_fkey" FOREIGN KEY ("leagueSeasonId") REFERENCES "FantasyLeagueSeason"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FantasyDraftPick" ADD CONSTRAINT "FantasyDraftPick_draftId_fkey" FOREIGN KEY ("draftId") REFERENCES "FantasyDraft"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FantasyDraftPick" ADD CONSTRAINT "FantasyDraftPick_teamSeasonId_fkey" FOREIGN KEY ("teamSeasonId") REFERENCES "FantasyTeamSeason"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FantasyDraftPick" ADD CONSTRAINT "FantasyDraftPick_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FantasyRosterEntry" ADD CONSTRAINT "FantasyRosterEntry_teamSeasonId_fkey" FOREIGN KEY ("teamSeasonId") REFERENCES "FantasyTeamSeason"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FantasyRosterEntry" ADD CONSTRAINT "FantasyRosterEntry_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FantasyMatchup" ADD CONSTRAINT "FantasyMatchup_leagueSeasonId_fkey" FOREIGN KEY ("leagueSeasonId") REFERENCES "FantasyLeagueSeason"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FantasyMatchup" ADD CONSTRAINT "FantasyMatchup_homeTeamSeasonId_fkey" FOREIGN KEY ("homeTeamSeasonId") REFERENCES "FantasyTeamSeason"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FantasyMatchup" ADD CONSTRAINT "FantasyMatchup_awayTeamSeasonId_fkey" FOREIGN KEY ("awayTeamSeasonId") REFERENCES "FantasyTeamSeason"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlayerSeasonStat" ADD CONSTRAINT "PlayerSeasonStat_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE CASCADE ON UPDATE CASCADE;

