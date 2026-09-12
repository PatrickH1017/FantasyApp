-- AlterTable
ALTER TABLE "FantasyLeagueSeason" ADD COLUMN     "imported" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "importedFrom" TEXT;

-- AlterTable
ALTER TABLE "FantasyTeamSeason" ALTER COLUMN "wins" DROP NOT NULL,
ALTER COLUMN "losses" DROP NOT NULL,
ALTER COLUMN "ties" DROP NOT NULL,
ALTER COLUMN "pointsFor" DROP NOT NULL,
ALTER COLUMN "pointsAgainst" DROP NOT NULL,
ALTER COLUMN "madePlayoffs" DROP NOT NULL;

