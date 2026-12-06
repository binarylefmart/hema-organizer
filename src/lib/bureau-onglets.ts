/**
 * **Les onglets de la page Bureau** — module pur. Le groupe Bureau a un onglet par outil ; les autres
 * (membres, instructeurs, administrateurs) n'ont que ce qui se lit. L'onglet voyage dans l'adresse
 * (`?vue=`), comme les vues du tableau de bord : le retour du navigateur y ramène, un lien se partage.
 */

/**
 * « Brouillons » liste les messages à reprendre (en choisir un le recharge dans le formulaire) ;
 * « Programmés » détaille chaque envoi programmé. **Écrire n'est pas un onglet** : c'est le crayon
 * flottant qui ouvre le formulaire (`?vue=ecrire`), comme ailleurs dans l'application. **Ni les
 * archives** : l'onglet Messages porte la même bascule « En cours / Archivés » que le fil (`?quand=archives`).
 */
export const ONGLETS_BUREAU = ["messages", "documents", "brouillons", "programmes"] as const;
export type OngletBureau = (typeof ONGLETS_BUREAU)[number];
/** Ce que l'adresse peut ouvrir : un onglet, ou le formulaire (groupe Bureau). */
export type VueBureau = OngletBureau | "ecrire";

const RESERVES_AU_BUREAU: readonly OngletBureau[] = ["brouillons", "programmes"];

export const LIBELLES_ONGLET: Record<OngletBureau, string> = {
  messages: "Messages",
  brouillons: "Brouillons",
  programmes: "Programmés",
  documents: "Documents",
};

/** Les onglets qu'une personne voit, dans l'ordre. */
export function ongletsPour(equipe: boolean): OngletBureau[] {
  return ONGLETS_BUREAU.filter((o) => equipe || !RESERVES_AU_BUREAU.includes(o));
}

/** La vue demandée, si elle existe et si elle est permise ; sinon « Messages ». */
export function lireOnglet(vue: string | undefined, equipe: boolean): VueBureau {
  if (vue === "ecrire") return equipe ? "ecrire" : "messages";
  // Les anciennes adresses des archives mènent aux messages (la bascule y est, `?quand=archives`).
  const voulu = vue === "anciens" || vue === "archives" ? "messages" : vue;
  return ongletsPour(equipe).find((o) => o === voulu) ?? "messages";
}

/** L'adresse d'un onglet (« Messages » est l'adresse nue). */
export function lienOnglet(onglet: OngletBureau): string {
  return onglet === "messages" ? "/bureau" : `/bureau?vue=${onglet}`;
}
