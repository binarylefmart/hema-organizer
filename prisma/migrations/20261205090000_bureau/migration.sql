-- Bureau : messages et documents transmis par l'encadrement et le bureau au club (brouillons,
-- envois programmés, épingles, catégories, lectures, confirmations de lecture et réponses).

-- CreateTable
CREATE TABLE "MessageBureau" (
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
    "periodId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MessageBureau_auteurId_fkey" FOREIGN KEY ("auteurId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "MessageBureau_periodId_fkey" FOREIGN KEY ("periodId") REFERENCES "Period" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "MessageBureauDestinataire" (
    "messageId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "luLe" DATETIME,
    "accuseLe" DATETIME,
    "relanceLe" DATETIME,

    PRIMARY KEY ("messageId", "userId"),
    CONSTRAINT "MessageBureauDestinataire_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "MessageBureau" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "MessageBureauDestinataire_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "DocumentBureau" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "messageId" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "taille" INTEGER NOT NULL,
    "fichier" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DocumentBureau_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "MessageBureau" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ReponseBureau" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "messageId" TEXT NOT NULL,
    "auteurId" TEXT,
    "texte" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ReponseBureau_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "MessageBureau" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ReponseBureau_auteurId_fkey" FOREIGN KEY ("auteurId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "MessageBureau_createdAt_idx" ON "MessageBureau"("createdAt");

-- CreateIndex
CREATE INDEX "MessageBureau_statut_programmeLe_idx" ON "MessageBureau"("statut", "programmeLe");

-- CreateIndex
CREATE INDEX "MessageBureau_periodId_idx" ON "MessageBureau"("periodId");

-- CreateIndex
CREATE INDEX "MessageBureauDestinataire_userId_idx" ON "MessageBureauDestinataire"("userId");

-- CreateIndex
CREATE INDEX "DocumentBureau_messageId_idx" ON "DocumentBureau"("messageId");

-- CreateIndex
CREATE INDEX "ReponseBureau_messageId_createdAt_idx" ON "ReponseBureau"("messageId", "createdAt");

