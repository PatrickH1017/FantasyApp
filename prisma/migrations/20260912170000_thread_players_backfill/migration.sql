-- Posts created by the previous build (which knew nothing about ThreadPlayer) between the
-- thread_players migration and this deploy have a playerId but no tag row. Give them one.
-- Idempotent, so it's harmless anywhere the earlier backfill already ran.
INSERT INTO "ThreadPlayer" ("threadId", "playerId", "order")
SELECT "id", "playerId", 0 FROM "Thread" WHERE "playerId" IS NOT NULL
ON CONFLICT DO NOTHING;
