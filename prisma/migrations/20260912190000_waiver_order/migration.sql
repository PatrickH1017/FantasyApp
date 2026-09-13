-- AlterTable
ALTER TABLE "FantasyTeamSeason" ADD COLUMN     "waiverPriority" INTEGER;


-- Seasons that already drafted get the standard opening order: reverse of the draft, so
-- whoever picked last is first in line.
UPDATE "FantasyTeamSeason" ts
SET "waiverPriority" = ranked.rank
FROM (
  SELECT "id", row_number() OVER (PARTITION BY "leagueSeasonId" ORDER BY "draftPosition" DESC) AS rank
  FROM "FantasyTeamSeason"
  WHERE "draftPosition" IS NOT NULL
) ranked
WHERE ts."id" = ranked."id" AND ts."waiverPriority" IS NULL;
