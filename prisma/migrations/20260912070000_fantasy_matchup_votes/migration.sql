-- CreateTable
CREATE TABLE "FantasyMatchupVote" (
    "matchupId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FantasyMatchupVote_pkey" PRIMARY KEY ("matchupId","userId")
);

-- AddForeignKey
ALTER TABLE "FantasyMatchupVote" ADD CONSTRAINT "FantasyMatchupVote_matchupId_fkey" FOREIGN KEY ("matchupId") REFERENCES "FantasyMatchup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FantasyMatchupVote" ADD CONSTRAINT "FantasyMatchupVote_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

