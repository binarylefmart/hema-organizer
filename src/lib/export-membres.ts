import { celluleCsv } from "./alertes";
import { ROLE_LABELS, type Role } from "./constants";
import { calculerTaux } from "./presences";

/**
 * **L'export de l'annuaire** : la liste des membres à colonnes choisies, ou leurs seules adresses.
 * Deux formats, une seule source :
 * - le **CSV à colonnes choisies** : une ligne par personne du club ; prénom et nom toujours présents,
 *   le reste coché sur `/admin/membres/export` ;
 * - les **adresses** : une adresse par ligne, **comptes actifs seulement**, prêtes à coller en « Cci ».
 *
 * **Les chiffres de présence suivent la règle des compteurs de personne** (`CLAUDE.md`, « Calcul du
 * taux ») : seuls comptent les cours **déjà donnés** (le lendemain, `seancePassee`), non annulés, **depuis
 * l'arrivée** de la personne dans la période. Ce sont exactement les chiffres de l'onglet « Personnes » du
 * tableau de bord, calculés par la même fonction (`statsPeriode`) ; les désistements se classent comme
 * dans `calculerStatsDesistements`. Quelqu'un qui n'est pas invité sur la période choisie a ces colonnes
 * **vides**, jamais à zéro : « 0 % » dirait qu'il n'est jamais venu.
 *
 * Fonctions pures, testées : la route lit la base et les appelle.
 */

export type GroupeColonne = "personne" | "presences";

export const COLONNES_MEMBRES = [
  { cle: "prenom", libelle: "Prénom", groupe: "personne", parDefaut: true, toujours: true },
  { cle: "nom", libelle: "Nom", groupe: "personne", parDefaut: true, toujours: true },
  { cle: "email", libelle: "Email", groupe: "personne", parDefaut: true },
  { cle: "role", libelle: "Rôle", groupe: "personne", parDefaut: true },
  { cle: "admin", libelle: "Administrateur", groupe: "personne", parDefaut: false },
  { cle: "bureau", libelle: "Bureau de l'association", groupe: "personne", parDefaut: false },
  { cle: "compte", libelle: "Compte (actif ou désactivé)", groupe: "personne", parDefaut: false },
  { cle: "inscrit", libelle: "Inscrit le", groupe: "personne", parDefaut: false },
  { cle: "periodes", libelle: "Périodes", groupe: "personne", parDefaut: false },
  { cle: "derniereConnexion", libelle: "Dernière connexion", groupe: "personne", parDefaut: true },
  { cle: "cours", libelle: "Cours comptés", groupe: "presences", parDefaut: false },
  { cle: "presents", libelle: "Présences", groupe: "presences", parDefaut: false },
  { cle: "absents", libelle: "Absences", groupe: "presences", parDefaut: false },
  { cle: "peutEtre", libelle: "Peut-être", groupe: "presences", parDefaut: false },
  { cle: "sansReponse", libelle: "Sans réponse", groupe: "presences", parDefaut: false },
  { cle: "tauxPresence", libelle: "Taux de présence (%)", groupe: "presences", parDefaut: true },
  { cle: "tauxAbsence", libelle: "Taux d'absence (%)", groupe: "presences", parDefaut: true },
  { cle: "desistements", libelle: "Désistements", groupe: "presences", parDefaut: false },
  { cle: "signales", libelle: "Désistements signalés", groupe: "presences", parDefaut: false },
  { cle: "derniereMinute", libelle: "Désistements de dernière minute", groupe: "presences", parDefaut: false },
  { cle: "nonSignales", libelle: "Désistements non signalés (pas venu)", groupe: "presences", parDefaut: false },
  { cle: "tauxDesistement", libelle: "Taux de désistement (%)", groupe: "presences", parDefaut: false },
  { cle: "tauxDerniereMinute", libelle: "Taux de désistement de dernière minute (%)", groupe: "presences", parDefaut: true },
] as const satisfies ReadonlyArray<{ cle: string; libelle: string; groupe: GroupeColonne; parDefaut: boolean; toujours?: boolean }>;

export type CleColonne = (typeof COLONNES_MEMBRES)[number]["cle"];

const TOUJOURS: readonly CleColonne[] = COLONNES_MEMBRES.filter((c) => "toujours" in c && c.toujours).map((c) => c.cle);

/**
 * Les colonnes demandées, **dans l'ordre du catalogue** (jamais celui de l'adresse), prénom et nom
 * compris d'office. Une clé inconnue est ignorée ; rien de reconnu → les colonnes par défaut.
 */
export function lireColonnes(demandees: readonly string[]): CleColonne[] {
  const voulues = new Set(demandees);
  const reconnues = COLONNES_MEMBRES.filter((c) => voulues.has(c.cle) && !TOUJOURS.includes(c.cle));
  const choix = reconnues.length ? new Set<string>(reconnues.map((c) => c.cle)) : new Set<string>(COLONNES_MEMBRES.filter((c) => c.parDefaut).map((c) => c.cle));
  return COLONNES_MEMBRES.filter((c) => TOUJOURS.includes(c.cle) || choix.has(c.cle)).map((c) => c.cle);
}

/** Une colonne du groupe « présences » est-elle demandée ? Sans elle, la route ne calcule aucun taux. */
export function demandePresences(colonnes: readonly CleColonne[]): boolean {
  return COLONNES_MEMBRES.some((c) => c.groupe === "presences" && colonnes.includes(c.cle));
}

/** Les chiffres d'une personne sur la période choisie (ou cumulés sur toutes). */
export type StatsPersonne = {
  cours: number;
  presents: number;
  absents: number;
  peutEtre: number;
  sansReponse: number;
  desistements: number;
  signales: number;
  derniereMinute: number;
  nonSignales: number;
};

export const STATS_VIDES: StatsPersonne = { cours: 0, presents: 0, absents: 0, peutEtre: 0, sansReponse: 0, desistements: 0, signales: 0, derniereMinute: 0, nonSignales: 0 };

export function cumulerStats(a: StatsPersonne, b: StatsPersonne): StatsPersonne {
  const r = { ...a };
  for (const k of Object.keys(r) as Array<keyof StatsPersonne>) r[k] += b[k];
  return r;
}

export type Desistements = Pick<StatsPersonne, "desistements" | "signales" | "derniereMinute" | "nonSignales">;

/**
 * **Les désistements de chacun**, couple personne × séance compté une fois, sur les seules séances qui
 * comptent pour lui (`seancesDe`). Même classement que le tableau de bord : un retrait dans une fenêtre
 * d'alerte est **signalé** (et peut être en plus **de dernière minute**) ; un « pas venu » noté par le
 * bureau est **non signalé** et l'emporte sur un retrait de la même séance ; un retrait anticipé, hors de
 * toute fenêtre, n'est pas un désistement.
 */
export function desistementsParPersonne(
  retraits: ReadonlyArray<{ userId: string; sessionId: string; tardif: boolean; derniereMinute: boolean }>,
  pasVenus: ReadonlyArray<{ userId: string; sessionId: string }>,
  seancesDe: (userId: string) => ReadonlySet<string> | undefined,
): Map<string, Desistements> {
  type Couple = { userId: string; signale: boolean; derniereMinute: boolean; nonSignale: boolean };
  const couples = new Map<string, Couple>();
  const compte = (userId: string, sessionId: string) => seancesDe(userId)?.has(sessionId) === true;
  for (const r of retraits) {
    if (!compte(r.userId, r.sessionId)) continue;
    const cle = `${r.userId}|${r.sessionId}`;
    const c = couples.get(cle) ?? { userId: r.userId, signale: false, derniereMinute: false, nonSignale: false };
    if (r.tardif) c.signale = true;
    if (r.derniereMinute) c.derniereMinute = true;
    couples.set(cle, c);
  }
  for (const p of pasVenus) {
    if (!compte(p.userId, p.sessionId)) continue;
    couples.set(`${p.userId}|${p.sessionId}`, { userId: p.userId, signale: false, derniereMinute: false, nonSignale: true });
  }
  const parPersonne = new Map<string, Desistements>();
  for (const c of couples.values()) {
    if (!c.signale && !c.derniereMinute && !c.nonSignale) continue;
    const d = parPersonne.get(c.userId) ?? { desistements: 0, signales: 0, derniereMinute: 0, nonSignales: 0 };
    d.desistements += 1;
    if (c.signale) d.signales += 1;
    if (c.derniereMinute) d.derniereMinute += 1;
    if (c.nonSignale) d.nonSignales += 1;
    parPersonne.set(c.userId, d);
  }
  return parPersonne;
}

export type MembreExporte = {
  prenom: string;
  nom: string;
  email: string | null;
  role: string;
  estAdmin: boolean;
  /** Groupe Bureau de l'association ; absent = non */
  estBureau?: boolean;
  actif: boolean;
  createdAt: Date;
  periodes: string[];
  derniereConnexion: Date | null;
  /** `null` : pas invité sur la période choisie — les colonnes de présence restent vides. */
  stats: StatsPersonne | null;
};

/** Dans le fuseau du club : « JJ/MM/AAAA », et « JJ/MM/AAAA HH:MM » avec l'heure. */
function dateFr(d: Date, fuseau: string, avecHeure = false): string {
  const options: Intl.DateTimeFormatOptions = { timeZone: fuseau, day: "2-digit", month: "2-digit", year: "numeric" };
  if (avecHeure) Object.assign(options, { hour: "2-digit", minute: "2-digit" });
  return new Intl.DateTimeFormat("fr-FR", options).format(d).replace(",", "");
}

/** Le rôle de base en clair ; une valeur inconnue est rendue telle quelle plutôt que tue. */
function libelleRole(role: string): string {
  return ROLE_LABELS[role as Role] ?? role;
}

/**
 * Un taux **vide** tant qu'aucun cours n'a été donné depuis l'arrivée : `calculerTaux` rendrait 0, et
 * « 0 % de présence » accuserait quelqu'un qui n'a encore rien eu à honorer.
 */
function taux(n: number, cours: number): string {
  return cours > 0 ? String(calculerTaux(n, cours)) : "";
}

function cellule(m: MembreExporte, cle: CleColonne, fuseau: string): string | null {
  const s = m.stats;
  switch (cle) {
    case "prenom": return m.prenom;
    case "nom": return m.nom;
    case "email": return m.email;
    case "role": return libelleRole(m.role);
    case "admin": return m.estAdmin ? "Oui" : "Non";
    case "bureau": return m.estBureau ? "Oui" : "Non";
    case "compte": return m.actif ? "Actif" : "Désactivé";
    case "inscrit": return dateFr(m.createdAt, fuseau);
    case "periodes": return m.periodes.join(", ");
    case "derniereConnexion": return m.derniereConnexion ? dateFr(m.derniereConnexion, fuseau, true) : "Jamais";
    case "tauxPresence": return s ? taux(s.presents, s.cours) : "";
    case "tauxAbsence": return s ? taux(s.absents, s.cours) : "";
    case "tauxDesistement": return s ? taux(s.desistements, s.cours) : "";
    case "tauxDerniereMinute": return s ? taux(s.derniereMinute, s.cours) : "";
    default: return s ? String(s[cle]) : "";
  }
}

/** Ordre d'un annuaire papier : nom, puis prénom, sans tenir compte des accents ni de la casse. */
export function trierMembres<T extends { prenom: string; nom: string }>(gens: readonly T[]): T[] {
  const cmp = (a: string, b: string) => a.localeCompare(b, "fr", { sensitivity: "base" });
  return [...gens].sort((a, b) => cmp(a.nom, b.nom) || cmp(a.prenom, b.prenom));
}

/** CSV de l'annuaire, colonnes choisies (séparateur `;`, cellules neutralisées pour les tableurs, CRLF). */
export function csvMembres(gens: readonly MembreExporte[], colonnes: readonly CleColonne[], fuseau: string): string {
  const entete = colonnes.map((cle) => COLONNES_MEMBRES.find((c) => c.cle === cle)!.libelle);
  const lignes = trierMembres(gens).map((m) => colonnes.map((cle) => celluleCsv(cellule(m, cle, fuseau))).join(";"));
  return [entete.map(celluleCsv).join(";"), ...lignes].join("\r\n") + "\r\n";
}

/** Les adresses des comptes actifs, une par ligne, sans doublon (casse ignorée), dans l'ordre de l'annuaire. */
export function adressesMembres(gens: ReadonlyArray<Pick<MembreExporte, "prenom" | "nom" | "email" | "actif">>): string[] {
  const vues = new Set<string>();
  const sortie: string[] = [];
  for (const m of trierMembres(gens)) {
    const email = m.email?.trim();
    if (!m.actif || !email) continue;
    const cle = email.toLowerCase();
    if (vues.has(cle)) continue;
    vues.add(cle);
    sortie.push(email);
  }
  return sortie;
}

/** La plus récente de plusieurs dates (sources de « dernière connexion »), `null` s'il n'y en a aucune. */
export function plusRecente(...dates: ReadonlyArray<Date | null | undefined>): Date | null {
  let max: Date | null = null;
  for (const d of dates) if (d && (!max || d > max)) max = d;
  return max;
}
