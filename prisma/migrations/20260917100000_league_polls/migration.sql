-- CreateTable
CREATE TABLE "LeaguePoll" (
    "id" TEXT NOT NULL,
    "leagueId" TEXT NOT NULL,
    "question" TEXT NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closedAt" TIMESTAMP(3),

    CONSTRAINT "LeaguePoll_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LeaguePollOption" (
    "id" TEXT NOT NULL,
    "pollId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "order" INTEGER NOT NULL,

    CONSTRAINT "LeaguePollOption_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LeaguePollVote" (
    "pollId" TEXT NOT NULL,
    "optionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LeaguePollVote_pkey" PRIMARY KEY ("pollId","userId")
);

-- CreateIndex
CREATE INDEX "LeaguePoll_leagueId_createdAt_idx" ON "LeaguePoll"("leagueId", "createdAt");

-- CreateIndex
CREATE INDEX "LeaguePollOption_pollId_order_idx" ON "LeaguePollOption"("pollId", "order");

-- CreateIndex
CREATE INDEX "LeaguePollVote_optionId_idx" ON "LeaguePollVote"("optionId");

-- AddForeignKey
ALTER TABLE "LeaguePoll" ADD CONSTRAINT "LeaguePoll_leagueId_fkey" FOREIGN KEY ("leagueId") REFERENCES "FantasyLeague"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeaguePoll" ADD CONSTRAINT "LeaguePoll_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeaguePollOption" ADD CONSTRAINT "LeaguePollOption_pollId_fkey" FOREIGN KEY ("pollId") REFERENCES "LeaguePoll"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeaguePollVote" ADD CONSTRAINT "LeaguePollVote_pollId_fkey" FOREIGN KEY ("pollId") REFERENCES "LeaguePoll"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeaguePollVote" ADD CONSTRAINT "LeaguePollVote_optionId_fkey" FOREIGN KEY ("optionId") REFERENCES "LeaguePollOption"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeaguePollVote" ADD CONSTRAINT "LeaguePollVote_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
