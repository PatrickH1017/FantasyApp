-- Splitting one field into two: the old `displayName` was always the unique handle, so it
-- becomes `username`, and a genuinely new, non-unique `displayName` is added for the
-- friendly name people can share.
--
-- Written by hand rather than generated: `prisma migrate diff` cannot see a rename, so it
-- would have dropped `displayName` and added `username` — which would erase every account's
-- name. RENAME keeps the data in place.
ALTER TABLE "User" RENAME COLUMN "displayName" TO "username";
ALTER TABLE "User" RENAME COLUMN "nameKey" TO "usernameKey";
ALTER INDEX "User_nameKey_key" RENAME TO "User_usernameKey_key";

-- New, nullable, no unique index on purpose: two people may share a display name.
ALTER TABLE "User" ADD COLUMN "displayName" TEXT;
