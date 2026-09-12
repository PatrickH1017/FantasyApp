-- Split "public" into who can see the league (isPublic) and who can join it (openJoin).
-- Until now one flag did both, so leagues that were public stay joinable.
ALTER TABLE "FantasyLeague" ADD COLUMN "openJoin" BOOLEAN NOT NULL DEFAULT false;
UPDATE "FantasyLeague" SET "openJoin" = "isPublic";
