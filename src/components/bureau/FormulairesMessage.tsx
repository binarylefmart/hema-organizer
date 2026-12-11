"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { ajouterReunionAuMessage, marquerMessageLu, modifierMessageBureau, repondreMessageBureau } from "@/actions/bureau";
import { CATEGORIES_MESSAGE, LIBELLES_CATEGORIE, REPONSE_BUREAU_MAX, type CategorieMessage } from "@/lib/bureau-documents";
import { MESSAGE_BUREAU_CORPS_MAX, MESSAGE_BUREAU_TITRE_MAX } from "@/lib/constants";
import { Champ } from "@/components/ui/Champ";
import { ChampListe } from "@/components/ui/ChampListe";
import { FormulaireAction } from "@/components/ui/FormulaireAction";
import { ZoneTexte } from "@/components/ui/ZoneTexte";
import { ChampsReunion, type LieuChoix } from "./EtapeReunion";

/**
 * Corriger un message publié (titre, texte, catégorie), sur sa page en mode modification : aucune
 * notification ne repart, et l'on reste en modification pour faire le reste.
 */
export function ModifierMessage({ id, titre, corps, categorie, apres }: { id: string; titre: string; corps: string; categorie: CategorieMessage; apres?: ReactNode }) {
  return (
    <FormulaireAction action={modifierMessageBureau} bouton="Enregistrer la modification" apres={apres}>
      <input type="hidden" name="messageId" value={id} />
      <Champ label="Titre" name="titre" id={`titre-${id}`} defaultValue={titre} maxLength={MESSAGE_BUREAU_TITRE_MAX} />
      <ZoneTexte label="Message" name="corps" id={`corps-${id}`} defaultValue={corps} maxLength={MESSAGE_BUREAU_CORPS_MAX} rows={8} />
      <ChampListe
        label="Catégorie"
        name="categorie"
        id={`categorie-${id}`}
        valeur={categorie}
        entrees={CATEGORIES_MESSAGE.map((c) => ({ valeur: c, libelle: LIBELLES_CATEGORIE[c] }))}
      />
      <p className="text-sm text-texte-secondaire">Les destinataires verront « modifié le… ». Aucune notification ne repart.</p>
    </FormulaireAction>
  );
}

/** Répondre à un message dont l'auteur a ouvert les réponses. */
export function RepondreMessage({ id }: { id: string }) {
  return (
    <FormulaireAction action={repondreMessageBureau} bouton="Répondre" variante="secondaire">
      <input type="hidden" name="messageId" value={id} />
      <ZoneTexte
        label="Ta réponse"
        name="texte"
        id={`reponse-${id}`}
        maxLength={REPONSE_BUREAU_MAX}
        rows={3}
        aide="Visible du bureau et des destinataires du message."
      />
    </FormulaireAction>
  );
}

/** Ouvrir la page d'un message le marque lu — par un appel (POST) après l'affichage, jamais au rendu. */
export function MarquerLu({ id, nonLu }: { id: string; nonLu: boolean }) {
  const fait = useRef(false);
  useEffect(() => {
    if (!nonLu || fait.current) return;
    fait.current = true;
    void marquerMessageLu(id).catch(() => {});
  }, [id, nonLu]);
  return null;
}

/**
 * **Ajouter une réunion à un message publié**, sur sa page en mode modification : les mêmes réglages
 * que l'étape « La réunion » de « Écrire ». Les convoqués sont les destinataires du message.
 */
export function AjouterReunion({ id, nombre, lieux }: { id: string; nombre: number; lieux: readonly LieuChoix[] }) {
  return (
    <FormulaireAction
      action={ajouterReunionAuMessage}
      bouton="Créer la réunion"
      confirmation={`Créer la réunion pour les ${nombre} destinataire${nombre > 1 ? "s" : ""} du message ? Aucune notification ne part.`}
    >
      <input type="hidden" name="messageId" value={id} />
      <p className="text-texte-secondaire">
        Convoqués : les <strong className="text-texte">{nombre}</strong> destinataire{nombre > 1 ? "s" : ""} du message. Aucune notification ne part : le message publié fait foi.
      </p>
      <ChampsReunion lieux={lieux} initial={null} prefixeId={`reunion-${id}`} />
    </FormulaireAction>
  );
}
