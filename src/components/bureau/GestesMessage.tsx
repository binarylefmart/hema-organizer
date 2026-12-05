"use client";

import { archiverDocumentBureau, confirmerLectureBureau, supprimerReponseBureau } from "@/actions/bureau";
import { BoutonAction } from "@/components/ui/BoutonAction";
import { Icone } from "@/components/ui/Icone";

/** « J'ai lu » : la confirmation demandée par l'auteur. */
export function BoutonJaiLu({ id }: { id: string }) {
  return (
    <BoutonAction action={() => confirmerLectureBureau(id)} enCours="Un instant…">
      <Icone nom="check" taille={20} />
      J&apos;ai lu
    </BoutonAction>
  );
}

/** Effacer une réponse (la sienne, ou toutes pour le groupe Bureau). */
export function BoutonEffacerReponse({ id }: { id: string }) {
  return (
    <BoutonAction variante="danger" taille="petite" action={() => supprimerReponseBureau(id)} confirmation="Effacer cette réponse ?" enCours="Effacement…">
      <Icone nom="alerte" taille={16} />
      Effacer
    </BoutonAction>
  );
}

/** Archiver un document à la main (ou le remettre en cours) — groupe Bureau, onglet Documents. */
export function BoutonArchiverDocument({ id, archiver }: { id: string; archiver: boolean }) {
  return (
    <BoutonAction variante="secondaire" taille="petite" action={() => archiverDocumentBureau(id, archiver)} enCours="Un instant…">
      <Icone nom={archiver ? "calendrier" : "horloge"} taille={16} />
      {archiver ? "Archiver" : "Remettre en cours"}
    </BoutonAction>
  );
}
