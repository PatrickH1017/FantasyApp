-- Tighten nameKey to letters+digits only (matches toNameKey() in src/lib/validation.ts) so
-- "Fantasy Mike", "FantasyMike" and "fantasy_mike" are one name. Same backfill/de-dupe
-- shape as 20260911204000_unique_display_names.

UPDATE "User" SET "nameKey" = lower(regexp_replace("displayName", '[^A-Za-z0-9]', '', 'g'));

WITH ranked AS (
  SELECT id, "nameKey",
         row_number() OVER (PARTITION BY "nameKey" ORDER BY "createdAt", id) AS rn
  FROM "User"
)
UPDATE "User" u
SET "nameKey"     = r."nameKey" || r.rn,
    "displayName" = u."displayName" || r.rn
FROM ranked r
WHERE u.id = r.id AND r.rn > 1;
