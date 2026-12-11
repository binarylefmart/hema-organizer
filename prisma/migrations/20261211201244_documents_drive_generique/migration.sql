-- Colonnes du kDrive rendues génériques (kDrive, Google Drive, OneDrive) : les valeurs sont reprises.
-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_DocumentBureau" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "messageId" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "taille" INTEGER NOT NULL,
    "fichier" TEXT NOT NULL,
    "archiveManuel" BOOLEAN,
    "archiveLe" DATETIME,
    "distantId" TEXT,
    "distantFournisseur" TEXT,
    "distantChemin" TEXT,
    "distantEssaiLe" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DocumentBureau_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "MessageBureau" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
-- Les documents déjà rangés sur le kDrive gardent leur place : l'identifiant, le service, le chemin.
INSERT INTO "new_DocumentBureau" ("archiveLe", "archiveManuel", "createdAt", "fichier", "id", "messageId", "nom", "taille", "type", "distantId", "distantFournisseur", "distantChemin", "distantEssaiLe")
SELECT "archiveLe", "archiveManuel", "createdAt", "fichier", "id", "messageId", "nom", "taille", "type",
       CASE WHEN "kdriveId" IS NULL THEN NULL ELSE CAST("kdriveId" AS TEXT) END,
       CASE WHEN "kdriveId" IS NULL THEN NULL ELSE 'kdrive' END,
       "kdriveChemin", "kdriveEssaiLe"
FROM "DocumentBureau";
DROP TABLE "DocumentBureau";
ALTER TABLE "new_DocumentBureau" RENAME TO "DocumentBureau";
CREATE INDEX "DocumentBureau_messageId_idx" ON "DocumentBureau"("messageId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
