-- Archivage choisi à la main, pour un message ou pour un document seul (dissociation).
ALTER TABLE "DocumentBureau" ADD COLUMN "archiveLe" DATETIME;
ALTER TABLE "DocumentBureau" ADD COLUMN "archiveManuel" BOOLEAN;
ALTER TABLE "MessageBureau" ADD COLUMN "archiveManuel" BOOLEAN;
ALTER TABLE "MessageBureau" ADD COLUMN "archiveManuelLe" DATETIME;
