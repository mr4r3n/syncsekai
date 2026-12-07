-- AlterTable
ALTER TABLE "User" ADD COLUMN     "statsCardId" TEXT,
ADD COLUMN     "statsCardBackground" TEXT NOT NULL DEFAULT 'anime',
ADD COLUMN     "statsCardImage" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "User_statsCardId_key" ON "User"("statsCardId");
