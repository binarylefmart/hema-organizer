"use client";

import { useState } from "react";
import { deposerDocumentsBureau } from "@/actions/bureau";
import { ChampListe } from "@/components/ui/ChampListe";
import { FormulaireAction } from "@/components/ui/FormulaireAction";
import { Icone } from "@/components/ui/Icone";
import { CATEGORIES_MESSAGE, LIBELLES_CATEGORIE, LIBELLES_CIBLE } from "@/lib/bureau-documents";
import { DOCUMENTS_BUREAU_ACCEPT, DOCUMENTS_BUREAU_FORMATS_LIBELLE, DOCUMENTS_BUREAU_MAX, DOCUMENTS_BUREAU_TAILLE_MAX_LIBELLE } from "@/lib/constants";

const CIBLES = ["TOUS", "INSTRUCTEURS", "BUREAU"] as const;
const SEUL = "";

/**
 * **Déposer des documents** dans l'onglet Documents (groupe Bureau) — **sans message** par défaut : on
 * choisit à qui ils vont et leur catégorie. On peut aussi les joindre à un message publié (ses
 * destinataires les lisent). Aucune notification ne part. Replié : la liste reste ce qu'on vient lire.
 */
export function DeposerDocuments({ messages }: { messages: readonly { id: string; titre: string }[] }) {
  const [joindre, setJoindre] = useState(SEUL);
  const seul = joindre === SEUL;
  return (
    <details className="group rounded-2xl border border-bordure bg-surface shadow-carte">
      <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 py-3 font-semibold [&::-webkit-details-marker]:hidden">
        <Icone nom="telecharger" taille={22} className="shrink-0 rotate-180 text-primaire" />
        <span className="flex-1">Déposer des documents</span>
        <Icone nom="chevronBas" taille={22} className="shrink-0 transition-transform group-open:rotate-180" />
      </summary>
      <div className="border-t border-bordure/60 p-4">
        <FormulaireAction action={deposerDocumentsBureau} bouton="Déposer">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="depot-documents" className="font-semibold">
              Documents
            </label>
            <input
              id="depot-documents"
              name="documents"
              type="file"
              multiple
              required
              accept={DOCUMENTS_BUREAU_ACCEPT}
              className="rounded-xl border-2 border-dashed border-bordure bg-surface px-4 py-3 text-base file:mr-3 file:min-h-11 file:rounded-lg file:border-0 file:bg-primaire file:px-4 file:font-semibold file:text-primaire-texte"
            />
            <p className="text-sm text-texte-secondaire">
              {DOCUMENTS_BUREAU_FORMATS_LIBELLE} — {DOCUMENTS_BUREAU_MAX} documents et {DOCUMENTS_BUREAU_TAILLE_MAX_LIBELLE} au plus par dépôt.
            </p>
          </div>
          {seul && (
            <>
              <ChampListe
                label="Pour qui ?"
                name="cible"
                id="depot-cible"
                valeur="TOUS"
                entrees={CIBLES.map((c) => ({ valeur: c, libelle: LIBELLES_CIBLE[c] }))}
              />
              <ChampListe
                label="Catégorie"
                name="categorie"
                id="depot-categorie"
                valeur="GENERAL"
                entrees={CATEGORIES_MESSAGE.map((c) => ({ valeur: c, libelle: LIBELLES_CATEGORIE[c] }))}
              />
            </>
          )}
          <ChampListe
            label="Joindre à un message"
            name="messageId"
            id="depot-message"
            valeur={joindre}
            onChange={setJoindre}
            entrees={[{ valeur: SEUL, libelle: "Non, documents seuls" }, ...messages.map((m) => ({ valeur: m.id, libelle: m.titre }))]}
            aide={seul ? "Aucune notification ne part : les documents attendent dans l'onglet Documents." : "Les destinataires de ce message pourront les lire. Aucune notification ne part."}
          />
        </FormulaireAction>
      </div>
    </details>
  );
}
