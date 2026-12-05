-- Les annonces d'événement ouvertes par chacun (point « non lu » du volet, bulle de l'icône).
-- CreateTable
CREATE TABLE "EvenementLu" (
    "userId" TEXT NOT NULL,
    "evenementId" TEXT NOT NULL,
    "luLe" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY ("userId", "evenementId"),
    CONSTRAINT "EvenementLu_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "EvenementLu_evenementId_fkey" FOREIGN KEY ("evenementId") REFERENCES "Evenement" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "EvenementLu_evenementId_idx" ON "EvenementLu"("evenementId");

