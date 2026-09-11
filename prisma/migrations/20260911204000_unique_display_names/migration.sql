-- Display names become unique (case-insensitive) so a name can carry a reputation.
-- Written by hand around the generated diff so it also works on a database that already
-- has users: add the column nullable, backfill, de-duplicate, then lock it down.

-- AlterTable
ALTER TABLE "User" ADD COLUMN "nameKey" TEXT;

-- Backfill: lower-case, trimmed, internal whitespace collapsed (same as toNameKey()).
UPDATE "User" SET "nameKey" = lower(regexp_replace(btrim("displayName"), '\s+', ' ', 'g'));

-- Any existing collisions keep the oldest account's name; later ones get a numeric suffix.
WITH ranked AS (
  SELECT id, "nameKey",
         row_number() OVER (PARTITION BY "nameKey" ORDER BY "createdAt", id) AS rn
  FROM "User"
)
UPDATE "User" u
SET "nameKey"     = r."nameKey" || ' ' || r.rn,
    "displayName" = u."displayName" || ' ' || r.rn
FROM ranked r
WHERE u.id = r.id AND r.rn > 1;

ALTER TABLE "User" ALTER COLUMN "nameKey" SET NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "User_nameKey_key" ON "User"("nameKey");
