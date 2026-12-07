-- A mapping can cover only part of a season's episodes (split cours).
ALTER TABLE "TitleMapping" ADD COLUMN "episodeStart" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "TitleMapping" ADD COLUMN "episodeEnd" INTEGER;

DROP INDEX "TitleMapping_userId_plexTitle_plexSeason_key";
CREATE UNIQUE INDEX "TitleMapping_userId_plexTitle_plexSeason_episodeStart_key" ON "TitleMapping"("userId", "plexTitle", "plexSeason", "episodeStart");
