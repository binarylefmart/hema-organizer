-- Groupe « Bureau » de l'association, en supplément du rôle de base (distinct de l'administration).
ALTER TABLE "User" ADD COLUMN "estBureau" BOOLEAN NOT NULL DEFAULT false;
