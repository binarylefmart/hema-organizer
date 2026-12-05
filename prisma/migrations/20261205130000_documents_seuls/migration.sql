-- Documents déposés sans message : un porteur caché, jamais montré parmi les messages.
ALTER TABLE "MessageBureau" ADD COLUMN "documentsSeuls" BOOLEAN NOT NULL DEFAULT false;
