-- CreateTable
CREATE TABLE "ChangelogVote" (
    "userId" TEXT NOT NULL,
    "changeKey" TEXT NOT NULL,
    "value" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ChangelogVote_pkey" PRIMARY KEY ("userId","changeKey")
);

-- CreateIndex
CREATE INDEX "ChangelogVote_changeKey_idx" ON "ChangelogVote"("changeKey");

-- AddForeignKey
ALTER TABLE "ChangelogVote" ADD CONSTRAINT "ChangelogVote_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
