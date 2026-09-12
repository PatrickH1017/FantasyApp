-- AlterTable
ALTER TABLE "Season" ADD COLUMN     "bracketMaxSize" INTEGER NOT NULL DEFAULT 8,
ADD COLUMN     "bracketStartsAt" TIMESTAMP(3),
ALTER COLUMN "bracketRoundDays" SET DEFAULT 7;

