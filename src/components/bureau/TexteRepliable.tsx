"use client";

import { useState } from "react";

/** Au-delà de ces seuils, le texte s'affiche replié sur quatre lignes, avec « Lire la suite ». */
const SEUIL_SIGNES = 260;
const SEUIL_LIGNES = 4;

/**
 * Le texte d'un message, **replié s'il est long** : sur téléphone, une carte de compte rendu
 * dépliée d'office repoussait tous les autres messages de plusieurs écrans. Texte brut, retours à la
 * ligne gardés.
 */
export function TexteRepliable({ texte }: { texte: string }) {
  const long = texte.length > SEUIL_SIGNES || texte.split("\n").length > SEUIL_LIGNES;
  const [ouvert, setOuvert] = useState(false);
  return (
    <div className="flex flex-col items-start gap-1">
      <p className={`whitespace-pre-line break-words ${long && !ouvert ? "line-clamp-4" : ""}`}>{texte}</p>
      {long && (
        <button type="button" onClick={() => setOuvert((o) => !o)} className="min-h-11 font-semibold text-primaire" aria-expanded={ouvert}>
          {ouvert ? "Réduire" : "Lire la suite"}
        </button>
      )}
    </div>
  );
}
