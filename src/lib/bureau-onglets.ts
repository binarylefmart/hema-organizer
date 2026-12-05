/**
 * **Les onglets de la page Bureau** — module pur. Le groupe Bureau a un onglet par outil ; les autres
 * (membres, instructeurs, administrateurs) n'ont que ce qui se lit. L'onglet voyage dans l'adresse
 * (`?vue=`), comme les vues du tableau de bord : le retour du navigateur y ramène, un lien se partage.
 */

/**
 * « Écrire » porte le formulaire et les **brouillons** (qu'on choisit pour les recharger dans le
 * formulaire) ; « Programmés » détaille chaque envoi programmé.
 */
export const ONGLETS_BUREAU = ["messages", "ecrire", "programmes", "archives", "documents"] as const;
export type OngletBureau = (typeof ONGLETS_BUREAU)[number];

const RESERVES_AU_BUREAU: readonly OngletBureau[] = ["ecrire", "programmes"];

export const LIBELLES_ONGLET: Record<OngletBureau, string> = {
  messages: "Messages",
  ecrire: "Écrire",
  programmes: "Programmés",
  archives: "Archivés",
  documents: "Documents",
};

/** Les onglets qu'une personne voit, dans l'ordre. */
export function ongletsPour(equipe: boolean): OngletBureau[] {
  return ONGLETS_BUREAU.filter((o) => equipe || !RESERVES_AU_BUREAU.includes(o));
}

/** L'onglet demandé, s'il existe et s'il est permis ; sinon « Messages ». */
export function lireOnglet(vue: string | undefined, equipe: boolean): OngletBureau {
  // L'ancienne adresse des brouillons mène désormais à « Écrire », qui les porte.
  // Les anciennes adresses mènent aux onglets qui ont pris leur place.
  const voulu = vue === "brouillons" ? "ecrire" : vue === "anciens" ? "archives" : vue;
  return ongletsPour(equipe).find((o) => o === voulu) ?? "messages";
}

/** L'adresse d'un onglet (« Messages » est l'adresse nue). */
export function lienOnglet(onglet: OngletBureau): string {
  return onglet === "messages" ? "/bureau" : `/bureau?vue=${onglet}`;
}
