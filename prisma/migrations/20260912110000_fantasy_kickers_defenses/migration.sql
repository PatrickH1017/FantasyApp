-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "FantasyLineupSlot" ADD VALUE 'K';
ALTER TYPE "FantasyLineupSlot" ADD VALUE 'DEF';

-- AlterTable
ALTER TABLE "FantasyLeague" ADD COLUMN     "defSlots" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "kSlots" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "PlayerWeekStat" ADD COLUMN     "blockedKicks" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "defInterceptions" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "defTds" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "fgMadeLong" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "fgMadeMid" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "fgMadeShort" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "fgMissed" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "fumbleRecoveries" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "pointsAllowed" INTEGER,
ADD COLUMN     "sacks" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "safeties" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "xpMade" INTEGER NOT NULL DEFAULT 0;


-- Leagues created before kickers and defenses existed get the standard K / D-ST scoring
-- (the same rows every preset now includes), so their new roster slots actually score.
INSERT INTO "FantasyScoringRule" ("leagueId", "statKey", "points")
SELECT l."id", r."key", r."points"
FROM "FantasyLeague" l
CROSS JOIN (
  VALUES
    ('fgMadeShort', 3), ('fgMadeMid', 4), ('fgMadeLong', 5), ('fgMissed', -1), ('xpMade', 1),
    ('sack', 1), ('defInterception', 2), ('fumbleRecovery', 2), ('defTd', 6), ('safety', 2), ('blockedKick', 2),
    ('pointsAllowed0', 10), ('pointsAllowed1to6', 7), ('pointsAllowed7to13', 4), ('pointsAllowed14to20', 1),
    ('pointsAllowed21to27', 0), ('pointsAllowed28to34', -1), ('pointsAllowed35plus', -4)
) AS r("key", "points")
WHERE NOT EXISTS (
  SELECT 1 FROM "FantasyScoringRule" s WHERE s."leagueId" = l."id" AND s."statKey" = r."key"
);
