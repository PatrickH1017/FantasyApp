-- AlterTable
ALTER TABLE "User" ADD COLUMN     "loginKeyHash" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "User_loginKeyHash_key" ON "User"("loginKeyHash");
