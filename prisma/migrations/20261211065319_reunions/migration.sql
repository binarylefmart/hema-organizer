-- CreateTable
CREATE TABLE "Reunion" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "titre" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "date" TEXT NOT NULL,
    "heureDebut" TEXT NOT NULL,
    "heureFin" TEXT NOT NULL,
    "lieu" TEXT NOT NULL,
    "adresse" TEXT NOT NULL DEFAULT '',
    "cible" TEXT NOT NULL DEFAULT 'TOUS',
    "canaux" TEXT NOT NULL DEFAULT '',
    "procurationsPermises" BOOLEAN NOT NULL DEFAULT false,
    "procurationsMax" INTEGER NOT NULL DEFAULT 2,
    "placerDansProgramme" BOOLEAN NOT NULL DEFAULT false,
    "sessionId" TEXT,
    "bloc" INTEGER,
    "annulee" BOOLEAN NOT NULL DEFAULT false,
    "motifAnnulation" TEXT,
    "messageId" TEXT,
    "creeParId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Reunion_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "MessageBureau" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Reunion_creeParId_fkey" FOREIGN KEY ("creeParId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Reunion_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "Session" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ReunionConvoque" (
    "reunionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,

    PRIMARY KEY ("reunionId", "userId"),
    CONSTRAINT "ReunionConvoque_reunionId_fkey" FOREIGN KEY ("reunionId") REFERENCES "Reunion" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ReunionConvoque_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ReunionReponse" (
    "reunionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "statut" TEXT NOT NULL,
    "mandataireId" TEXT,
    "updatedAt" DATETIME NOT NULL,

    PRIMARY KEY ("reunionId", "userId"),
    CONSTRAINT "ReunionReponse_reunionId_fkey" FOREIGN KEY ("reunionId") REFERENCES "Reunion" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ReunionReponse_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ReunionReponse_mandataireId_fkey" FOREIGN KEY ("mandataireId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_MessageBureau" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "auteurId" TEXT,
    "titre" TEXT NOT NULL,
    "corps" TEXT NOT NULL DEFAULT '',
    "cible" TEXT NOT NULL DEFAULT 'TOUS',
    "cibleParam" TEXT NOT NULL DEFAULT '',
    "statut" TEXT NOT NULL DEFAULT 'PUBLIE',
    "publieLe" DATETIME,
    "programmeLe" DATETIME,
    "canaux" TEXT NOT NULL DEFAULT '',
    "categorie" TEXT NOT NULL DEFAULT 'GENERAL',
    "epingle" BOOLEAN NOT NULL DEFAULT false,
    "reponsesOuvertes" BOOLEAN NOT NULL DEFAULT false,
    "accuseDemande" BOOLEAN NOT NULL DEFAULT false,
    "modifieLe" DATETIME,
    "archiveManuel" BOOLEAN,
    "archiveManuelLe" DATETIME,
    "periodId" TEXT,
    "documentsSeuls" BOOLEAN NOT NULL DEFAULT false,
    "reunionBrouillon" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MessageBureau_auteurId_fkey" FOREIGN KEY ("auteurId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "MessageBureau_periodId_fkey" FOREIGN KEY ("periodId") REFERENCES "Period" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_MessageBureau" ("accuseDemande", "archiveManuel", "archiveManuelLe", "auteurId", "canaux", "categorie", "cible", "cibleParam", "corps", "createdAt", "documentsSeuls", "epingle", "id", "modifieLe", "periodId", "programmeLe", "publieLe", "reponsesOuvertes", "statut", "titre") SELECT "accuseDemande", "archiveManuel", "archiveManuelLe", "auteurId", "canaux", "categorie", "cible", "cibleParam", "corps", "createdAt", "documentsSeuls", "epingle", "id", "modifieLe", "periodId", "programmeLe", "publieLe", "reponsesOuvertes", "statut", "titre" FROM "MessageBureau";
DROP TABLE "MessageBureau";
ALTER TABLE "new_MessageBureau" RENAME TO "MessageBureau";
CREATE INDEX "MessageBureau_createdAt_idx" ON "MessageBureau"("createdAt");
CREATE INDEX "MessageBureau_statut_programmeLe_idx" ON "MessageBureau"("statut", "programmeLe");
CREATE INDEX "MessageBureau_periodId_idx" ON "MessageBureau"("periodId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE UNIQUE INDEX "Reunion_messageId_key" ON "Reunion"("messageId");

-- CreateIndex
CREATE INDEX "Reunion_date_idx" ON "Reunion"("date");

-- CreateIndex
CREATE INDEX "Reunion_sessionId_idx" ON "Reunion"("sessionId");

-- CreateIndex
CREATE INDEX "ReunionConvoque_userId_idx" ON "ReunionConvoque"("userId");

-- CreateIndex
CREATE INDEX "ReunionReponse_mandataireId_idx" ON "ReunionReponse"("mandataireId");
