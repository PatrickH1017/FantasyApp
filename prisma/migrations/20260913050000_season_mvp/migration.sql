-- AlterTable
ALTER TABLE "FantasyTeamSeason" ADD COLUMN     "mvpPlayerId" TEXT;

-- AddForeignKey
ALTER TABLE "FantasyTeamSeason" ADD CONSTRAINT "FantasyTeamSeason_mvpPlayerId_fkey" FOREIGN KEY ("mvpPlayerId") REFERENCES "Player"("id") ON DELETE SET NULL ON UPDATE CASCADE;

