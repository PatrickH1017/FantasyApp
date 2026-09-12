-- CreateEnum
CREATE TYPE "ModTicketStatus" AS ENUM ('OPEN', 'RESOLVED');

-- CreateTable
CREATE TABLE "ModTicket" (
    "id" TEXT NOT NULL,
    "authorId" TEXT,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "status" "ModTicketStatus" NOT NULL DEFAULT 'OPEN',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ModTicket_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ModTicketComment" (
    "id" TEXT NOT NULL,
    "ticketId" TEXT NOT NULL,
    "authorId" TEXT,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ModTicketComment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ModTicket_status_updatedAt_idx" ON "ModTicket"("status", "updatedAt");

-- CreateIndex
CREATE INDEX "ModTicketComment_ticketId_createdAt_idx" ON "ModTicketComment"("ticketId", "createdAt");

-- AddForeignKey
ALTER TABLE "ModTicket" ADD CONSTRAINT "ModTicket_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ModTicketComment" ADD CONSTRAINT "ModTicketComment_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "ModTicket"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ModTicketComment" ADD CONSTRAINT "ModTicketComment_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

