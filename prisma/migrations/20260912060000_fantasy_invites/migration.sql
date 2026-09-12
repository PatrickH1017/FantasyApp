-- AlterTable
ALTER TABLE "FantasyLeague" ADD COLUMN     "isPublic" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "maxTeams" INTEGER NOT NULL DEFAULT 12;

-- CreateTable
CREATE TABLE "FantasyInvite" (
    "id" TEXT NOT NULL,
    "leagueId" TEXT NOT NULL,
    "invitedById" TEXT NOT NULL,
    "userId" TEXT,
    "email" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "acceptedAt" TIMESTAMP(3),

    CONSTRAINT "FantasyInvite_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "FantasyInvite_leagueId_userId_key" ON "FantasyInvite"("leagueId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "FantasyInvite_leagueId_email_key" ON "FantasyInvite"("leagueId", "email");

-- AddForeignKey
ALTER TABLE "FantasyInvite" ADD CONSTRAINT "FantasyInvite_leagueId_fkey" FOREIGN KEY ("leagueId") REFERENCES "FantasyLeague"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FantasyInvite" ADD CONSTRAINT "FantasyInvite_invitedById_fkey" FOREIGN KEY ("invitedById") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FantasyInvite" ADD CONSTRAINT "FantasyInvite_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

