import { addDays, moisAvant } from "./dates";

/**
 * **Archivage des messages du Bureau** — règle unique, module pur (sans base), partagé par l'écran
 * et par l'entretien de 7 h.
 *
 * Un message appartient à la **période** dans laquelle il a été envoyé (`MessageBureau.periodId`,
 * posée à l'envoi : la période dont les dates couvrent le jour d'envoi, l'active de préférence).
 *
 * 1. **En cours** tant que sa période n'est pas finie : il s'affiche normalement.
 * 2. **Archivé** dès que sa période est terminée (date de fin passée, ou période close) : il passe
 *    dans l'onglet « Archivés », un menu dépliant par année puis par période.
 * 3. **Effacé**, documents compris, `conservationMois` après l'archivage (réglage du club, *Club →
 *    Bureau* ; 12 mois tant que rien n'est réglé). C'est ce qui évite d'accumuler des années de
 *    fichiers sur le disque du club.
 *
 * Un message envoyé **hors période** (aucune période ne couvrait ce jour-là, ou sa période a été
 * effacée) est archivé `HORS_PERIODE_JOURS` après son envoi — la durée d'un trimestre — et suit
 * ensuite la même conservation.
 */

export const HORS_PERIODE_JOURS = 120;
/** Deux ans tant que le club n'a rien réglé (Delta : « au bout de deux ans, comme c'est censé être »). */
export const CONSERVATION_MOIS_DEFAUT = 24;
/** Deux ans au plus : le Bureau n'est pas un coffre, c'est le Drive qui garde. */
export const CONSERVATIONS_MOIS = [6, 12, 24] as const;

/** Le groupe Bureau est prévenu un mois, deux semaines, une semaine puis la veille de l'effacement (jours avant). */
export const JALONS_SUPPRESSION = [30, 14, 7, 1] as const;
export type JalonSuppression = (typeof JALONS_SUPPRESSION)[number];

/**
 * Le jalon d'alerte où tombe un effacement prévu : le plus petit palier encore devant soi — 30 entre
 * J-30 et J-15, 14 entre J-14 et J-8, 7 entre J-7 et J-2, 1 la veille ; rien sinon. Une fenêtre plutôt
 * qu'un jour exact : un entretien manqué rattrape le lendemain (la déduplication empêche un doublon).
 */
export function jalonSuppression(effaceLe: string, aujourdHui: string): JalonSuppression | null {
  if (effaceLe <= aujourdHui) return null;
  for (const j of [...JALONS_SUPPRESSION].sort((a, b) => a - b)) {
    if (effaceLe <= addDays(aujourdHui, j)) return j;
  }
  return null;
}

/* ───────────────────── Archivage lié, dissociable à la main ───────────────────── */

/** Archivé ou non, et depuis quand (le jour d'où se compte l'effacement). */
export type EtatArchive = { archive: boolean; depuis: string | null };

/**
 * **L'état d'un message** : épinglé → jamais archivé ; archivé ou gardé en cours **à la main** →
 * c'est ce choix qui compte ; sinon il suit sa période (`estArchive`, archivé depuis `dateArchivage`).
 */
export function etatMessage(
  m: { envoyeLe: string; periode: PeriodeMessage; epingle: boolean; archiveManuel: boolean | null; archiveManuelLe: string | null },
  aujourdHui: string,
): EtatArchive {
  if (m.epingle) return { archive: false, depuis: null };
  if (m.archiveManuel === true) return { archive: true, depuis: m.archiveManuelLe ?? aujourdHui };
  if (m.archiveManuel === false) return { archive: false, depuis: null };
  return estArchive(m.envoyeLe, m.periode, aujourdHui) ? { archive: true, depuis: dateArchivage(m.envoyeLe, m.periode) } : { archive: false, depuis: null };
}

/**
 * **L'état d'un document** : celui de son message (archivage lié), sauf s'il en a été **dissocié à la
 * main** (archivé seul, ou gardé en cours seul).
 */
export function etatDocument(message: EtatArchive, d: { archiveManuel: boolean | null; archiveLe: string | null }, aujourdHui: string): EtatArchive {
  if (d.archiveManuel === true) return { archive: true, depuis: d.archiveLe ?? aujourdHui };
  if (d.archiveManuel === false) return { archive: false, depuis: null };
  return message;
}

/** Le jour de l'effacement d'un élément archivé (`conservationMois` après son archivage), ou `null`. */
export function effacementDe(etat: EtatArchive, conservationMois: number): string | null {
  return etat.archive && etat.depuis ? moisAvant(etat.depuis, -conservationMois) : null;
}

export type PeriodeMessage = { id: string; nom: string; dateDebut: string; dateFin: string; statut: string } | null;

/**
 * Le jour ("AAAA-MM-JJ") de l'archivage **compté pour la conservation** : le lendemain de la fin de
 * la période. Une période close avant sa date de fin archive ses messages tout de suite
 * (`estArchive`), mais la conservation se compte toujours depuis sa date de fin prévue — on garde
 * un peu plus, jamais moins.
 */
export function dateArchivage(envoyeLe: string, periode: PeriodeMessage): string {
  return periode ? addDays(periode.dateFin, 1) : addDays(envoyeLe, HORS_PERIODE_JOURS);
}

export function estArchive(envoyeLe: string, periode: PeriodeMessage, aujourdHui: string): boolean {
  if (periode?.statut === "CLOSE") return true;
  return dateArchivage(envoyeLe, periode) <= aujourdHui;
}

/** Le jour à partir duquel le message (et ses documents) est effacé. */
export function dateEffacement(envoyeLe: string, periode: PeriodeMessage, conservationMois: number): string {
  return moisAvant(dateArchivage(envoyeLe, periode), -conservationMois);
}

export function aEffacer(envoyeLe: string, periode: PeriodeMessage, conservationMois: number, aujourdHui: string): boolean {
  return dateEffacement(envoyeLe, periode, conservationMois) <= aujourdHui;
}

/** Relit le réglage : une des durées proposées, sinon la valeur livrée. */
export function lireConservation(valeur: string | null | undefined): number {
  const n = Number(valeur);
  return (CONSERVATIONS_MOIS as readonly number[]).includes(n) ? n : CONSERVATION_MOIS_DEFAUT;
}

/** La période d'un envoi : celle qui couvre le jour, l'active d'abord, puis la plus récente. */
export function periodeDuJour<T extends { dateDebut: string; dateFin: string; statut: string }>(periodes: readonly T[], jour: string): T | null {
  const couvrent = periodes.filter((p) => p.dateDebut <= jour && jour <= p.dateFin);
  return couvrent.find((p) => p.statut === "ACTIVE") ?? [...couvrent].sort((a, b) => b.dateDebut.localeCompare(a.dateDebut))[0] ?? null;
}

export type GroupeArchive<M> = { cle: string; titre: string; messages: M[] };

/**
 * Les messages archivés, rangés par période (la plus récente en haut), puis « Hors période ».
 * Dans un groupe, l'ordre reçu est gardé (du plus récent au plus ancien).
 */
export function grouperArchives<M extends { periode: PeriodeMessage }>(messages: readonly M[]): GroupeArchive<M>[] {
  const groupes = new Map<string, GroupeArchive<M> & { debut: string }>();
  for (const m of messages) {
    const cle = m.periode?.id ?? "hors-periode";
    if (!groupes.has(cle)) groupes.set(cle, { cle, titre: m.periode?.nom ?? "Hors période", debut: m.periode?.dateDebut ?? "", messages: [] });
    groupes.get(cle)!.messages.push(m);
  }
  return [...groupes.values()]
    .sort((a, b) => (a.cle === "hors-periode" ? 1 : b.cle === "hors-periode" ? -1 : b.debut.localeCompare(a.debut)))
    .map(({ cle, titre, messages: liste }) => ({ cle, titre, messages: liste }));
}

export type AnneeArchive<M> = { annee: string; periodes: GroupeArchive<M>[]; nombre: number };

/**
 * **Par année, puis par période** : l'année d'une période est celle de son début ; un message hors
 * période se range à l'année de son envoi. Les années vont de la plus récente à la plus ancienne.
 */
export function grouperArchivesParAnnee<M extends { periode: PeriodeMessage; envoyeLe: string }>(messages: readonly M[]): AnneeArchive<M>[] {
  const parAnnee = new Map<string, M[]>();
  for (const m of messages) {
    const annee = (m.periode?.dateDebut ?? m.envoyeLe).slice(0, 4);
    if (!parAnnee.has(annee)) parAnnee.set(annee, []);
    parAnnee.get(annee)!.push(m);
  }
  return [...parAnnee.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([annee, liste]) => ({ annee, periodes: grouperArchives(liste), nombre: liste.length }));
}

/* ───────────────────────────── Garde-fou d'espace ───────────────────────────── */

/** La taille totale permise aux documents du Bureau, en Mo (réglable ; 1 Go tant que rien n'est réglé). */
export const LIMITES_MO = [250, 500, 1024, 2048, 5120] as const;
export const LIMITE_MO_DEFAUT = 1024;
/** On prévient le groupe Bureau à 80 % puis 95 % de la limite… */
export const PALIERS_ESPACE = [80, 95] as const;
/** … et quand le disque du serveur n'a plus que ce qu'il faut (1 Go). */
export const DISQUE_MINIMUM_OCTETS = 1024 * 1024 * 1024;
/** Marge gardée sur le disque à chaque envoi, en plus des documents eux-mêmes (200 Mo). */
export const MARGE_ENVOI_OCTETS = 200 * 1024 * 1024;

export function lireLimiteMo(v: string | null | undefined): number {
  const n = Number(v);
  return (LIMITES_MO as readonly number[]).includes(n) ? n : LIMITE_MO_DEFAUT;
}

export function libelleLimite(mo: number): string {
  return mo >= 1024 ? `${(mo / 1024).toLocaleString("fr-FR")} Go` : `${mo} Mo`;
}

/**
 * Peut-on ranger `ajout` octets de plus ? Non si la limite des documents serait dépassée, ou si le
 * disque n'aurait plus sa marge. Rend la raison, à afficher telle quelle, ou `null`.
 */
export function refusEspace(args: { utilise: number; ajout: number; limiteMo: number; libreDisque: number | null }): string | null {
  if (args.ajout <= 0) return null;
  const limite = args.limiteMo * 1024 * 1024;
  if (args.utilise + args.ajout > limite) {
    return `L'espace des documents est plein (limite de ${libelleLimite(args.limiteMo)}). Archive ou efface d'anciens documents, demande au bureau de relever la limite, ou dépose les fichiers sur le Drive du club.`;
  }
  if (args.libreDisque !== null && args.libreDisque - args.ajout < MARGE_ENVOI_OCTETS) {
    return "Le serveur n'a presque plus de place : les documents ne peuvent pas être enregistrés. Préviens le bureau, et passe par le Drive du club en attendant.";
  }
  return null;
}

/** Le palier d'alerte atteint (80, 95) par l'espace utilisé, ou `null`. */
export function palierEspace(utilise: number, limiteMo: number): number | null {
  const pourcent = (utilise / (limiteMo * 1024 * 1024)) * 100;
  return [...PALIERS_ESPACE].reverse().find((p) => pourcent >= p) ?? null;
}
