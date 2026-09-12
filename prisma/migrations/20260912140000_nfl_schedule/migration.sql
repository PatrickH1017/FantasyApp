-- CreateTable
CREATE TABLE "NflGame" (
    "id" TEXT NOT NULL,
    "season" INTEGER NOT NULL,
    "week" INTEGER NOT NULL,
    "homeTeam" TEXT NOT NULL,
    "awayTeam" TEXT NOT NULL,
    "kickoff" TIMESTAMP(3) NOT NULL,
    "isOver" BOOLEAN NOT NULL DEFAULT false,
    "homeScore" INTEGER,
    "awayScore" INTEGER,

    CONSTRAINT "NflGame_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "NflGame_season_week_idx" ON "NflGame"("season", "week");

-- CreateIndex
CREATE UNIQUE INDEX "NflGame_season_week_homeTeam_key" ON "NflGame"("season", "week", "homeTeam");

