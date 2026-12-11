import type { CurrentUser } from "@/lib/auth/current-user";
import { addDays, seanceCommencee, seancePassee, todayIso } from "@/lib/dates";
import { db } from "@/lib/db";
import { can } from "@/lib/permissions";
import { compteursReunion, mandatairesPossibles, reponsesEffectives, type CompteursReunion, type ReglagesReunion, type ReponseReunion } from "@/lib/reunions-regles";

/**
 * **Les réunions du Bureau, côté base.** Les règles pures vivent dans `reunions-regles.ts`.
 *
 * Qui voit une réunion : **ses convoqués, et le groupe Bureau** (qui les gère). Personne d'autre — une
 * réunion de bureau n'a pas à s'afficher chez tout le club. Ce n'est **pas** une séance : aucune de
 * ces lectures ne touche les compteurs des cours, et aucune requête des cours ne lit ces tables.
 */

type UserVue = Pick<CurrentUser, "id" | "role" | "estAdmin" | "estBureau" | "actif">;

/** Le groupe Bureau gère toutes les réunions (créer, annuler, placer, effacer). */
export function gereReunions(user: UserVue | null | undefined): boolean {
  return can(user, "bureau.envoyer");
}

/** Ce qu'une réunion peut montrer à une personne : visible à ses convoqués et au groupe Bureau. */
function filtreVisible(user: UserVue) {
  return gereReunions(user) ? {} : { convoques: { some: { userId: user.id } } };
}

const nomDe = (u: { prenom: string; nom: string }) => `${u.prenom} ${u.nom}`.trim();

/**
 * Ce qu'une carte lit. Le cours où la réunion est placée apporte ses **réponses** (elles valent pour la
 * réunion) et dit si la personne y est invitée (sa réponse au cours suit alors la réunion).
 */
const selectReunion = (userId: string) => ({
  id: true,
  titre: true,
  description: true,
  date: true,
  heureDebut: true,
  heureFin: true,
  lieu: true,
  adresse: true,
  cible: true,
  annulee: true,
  motifAnnulation: true,
  procurationsPermises: true,
  procurationsMax: true,
  placerDansProgramme: true,
  sessionId: true,
  bloc: true,
  messageId: true,
  session: {
    select: {
      date: true,
      heureDebut: true,
      lieu: true,
      attendances: { select: { userId: true, statut: true } },
      period: { select: { membres: { where: { userId }, select: { userId: true } } } },
    },
  },
  convoques: { select: { user: { select: { id: true, prenom: true, nom: true, actif: true, service: true } } } },
  reponses: { select: { userId: true, statut: true, mandataireId: true } },
}) as const;

export type ReunionCarte = {
  id: string;
  titre: string;
  description: string;
  date: string;
  heureDebut: string;
  heureFin: string;
  lieu: string;
  adresse: string;
  annulee: boolean;
  motifAnnulation: string | null;
  /** L'heure de début est passée : plus aucune réponse ne s'écrit (la règle des cours). */
  commencee: boolean;
  procurationsPermises: boolean;
  procurationsMax: number;
  compteurs: CompteursReunion;
  /** La personne connectée est convoquée (elle peut répondre). */
  convoque: boolean;
  monStatut: string | null;
  /** À qui elle a confié sa voix */
  maProcuration: { id: string; nom: string } | null;
  /** Les voix qu'on lui a confiées */
  procurationsRecues: string[];
  /** À qui elle pourrait confier sa voix (procuration ouverte et réponse Absent / Peut-être) */
  mandataires: { id: string; nom: string; portees: number }[];
  /** « Qui vient ? » : les listes nominatives, réservées aux convoqués et au groupe Bureau */
  listes: { presents: string[]; peutEtre: string[]; absents: string[]; sansReponse: string[]; procurations: { de: string; a: string }[] };
  messageId: string | null;
  placerDansProgramme: boolean;
  /** Le cours où elle a été placée */
  placement: { sessionId: string; bloc: number; date: string; heureDebut: string; lieu: string } | null;
  /** Le groupe Bureau : annuler, modifier, placer, effacer */
  gestion: boolean;
  /**
   * Placée dans un cours où la personne est invitée : **sa réponse au cours vaut pour la réunion**. Elle
   * répond sur la carte du cours, et la réunion se lit dans cette carte (pas de seconde carte).
   */
  suitLeCours: boolean;
};

type LigneReunion = {
  id: string;
  titre: string;
  description: string;
  date: string;
  heureDebut: string;
  heureFin: string;
  lieu: string;
  adresse: string;
  annulee: boolean;
  motifAnnulation: string | null;
  procurationsPermises: boolean;
  procurationsMax: number;
  placerDansProgramme: boolean;
  sessionId: string | null;
  bloc: number | null;
  messageId: string | null;
  session: { date: string; heureDebut: string; lieu: string; attendances: { userId: string; statut: string }[]; period: { membres: { userId: string }[] } } | null;
  convoques: { user: { id: string; prenom: string; nom: string; actif: boolean; service: boolean } }[];
  reponses: { userId: string; statut: string; mandataireId: string | null }[];
};

function versCarte(r: LigneReunion, user: UserVue, now: Date): ReunionCarte {
  const gens = r.convoques
    .map((c) => c.user)
    .filter((u) => !u.service)
    .sort((a, b) => nomDe(a).localeCompare(nomDe(b), "fr"));
  const convoques = new Set(gens.map((u) => u.id));
  const parId = new Map(gens.map((u) => [u.id, nomDe(u)]));
  // Placée dans un cours : les réponses au cours valent pour la réunion.
  const presencesCours = r.session ? new Map(r.session.attendances.map((a) => [a.userId, a.statut])) : null;
  const reponses: ReponseReunion[] = reponsesEffectives([...convoques], r.reponses, presencesCours);
  const moi = reponses.find((x) => x.userId === user.id) ?? null;
  const statutDe = new Map(reponses.map((x) => [x.userId, x.statut]));
  const listes = {
    presents: gens.filter((u) => statutDe.get(u.id) === "PRESENT").map(nomDe),
    peutEtre: gens.filter((u) => statutDe.get(u.id) === "PEUT_ETRE").map(nomDe),
    absents: gens.filter((u) => statutDe.get(u.id) === "ABSENT").map(nomDe),
    sansReponse: gens.filter((u) => !statutDe.has(u.id)).map(nomDe),
    procurations: reponses
      .filter((x) => x.statut !== "PRESENT" && x.mandataireId && convoques.has(x.mandataireId) && statutDe.get(x.mandataireId) !== "ABSENT")
      .map((x) => ({ de: parId.get(x.userId) ?? "?", a: parId.get(x.mandataireId as string) ?? "?" })),
  };
  const peutDonner = r.procurationsPermises && (moi?.statut === "ABSENT" || moi?.statut === "PEUT_ETRE");
  return {
    id: r.id,
    titre: r.titre,
    description: r.description,
    date: r.date,
    heureDebut: r.heureDebut,
    heureFin: r.heureFin,
    lieu: r.lieu,
    adresse: r.adresse,
    annulee: r.annulee,
    motifAnnulation: r.motifAnnulation,
    commencee: seanceCommencee(r.date, r.heureDebut, now),
    procurationsPermises: r.procurationsPermises,
    procurationsMax: r.procurationsMax,
    compteurs: compteursReunion(convoques, reponses),
    convoque: convoques.has(user.id),
    monStatut: moi?.statut ?? null,
    maProcuration:
      moi?.mandataireId && moi.statut !== "PRESENT" && parId.has(moi.mandataireId) && statutDe.get(moi.mandataireId) !== "ABSENT"
        ? { id: moi.mandataireId, nom: parId.get(moi.mandataireId) as string }
        : null,
    procurationsRecues: reponses.filter((x) => x.mandataireId === user.id && x.statut !== "PRESENT").map((x) => parId.get(x.userId) ?? "?"),
    mandataires: peutDonner
      ? mandatairesPossibles({ donneurId: user.id, convoques: gens.map((u) => ({ id: u.id, nom: nomDe(u) })), reponses, max: r.procurationsMax })
      : [],
    listes,
    messageId: r.messageId,
    placerDansProgramme: r.placerDansProgramme,
    placement:
      r.sessionId && r.session ? { sessionId: r.sessionId, bloc: r.bloc ?? 1, date: r.session.date, heureDebut: r.session.heureDebut, lieu: r.session.lieu } : null,
    gestion: gereReunions(user),
    suitLeCours: Boolean(r.session && r.session.period.membres.length > 0 && convoques.has(user.id)),
  };
}

/**
 * Les réunions **à venir** visibles par la personne — celles du jour comprises jusqu'au lendemain,
 * comme un cours —, la plus proche en premier.
 */
export async function reunionsAVenir(user: UserVue, now = new Date()): Promise<ReunionCarte[]> {
  const lignes = await db.reunion.findMany({
    where: { date: { gte: todayIso(now) }, ...filtreVisible(user) },
    select: selectReunion(user.id),
    orderBy: [{ date: "asc" }, { heureDebut: "asc" }],
    take: 50,
  });
  return lignes.filter((r) => !seancePassee(r.date, now)).map((r) => versCarte(r, user, now));
}

/** Les réunions passées visibles (les 12 derniers mois), la plus récente en premier. */
export async function reunionsPassees(user: UserVue, now = new Date()): Promise<ReunionCarte[]> {
  const lignes = await db.reunion.findMany({
    where: { date: { lt: todayIso(now), gte: addDays(todayIso(now), -366) }, ...filtreVisible(user) },
    select: selectReunion(user.id),
    orderBy: [{ date: "desc" }, { heureDebut: "desc" }],
    take: 50,
  });
  return lignes.map((r) => versCarte(r, user, now));
}

/** Une réunion, si la personne peut la voir ; `null` sinon (l'écran répond « introuvable »). */
export async function reunionPour(user: UserVue, id: string, now = new Date()): Promise<ReunionCarte | null> {
  if (!id || id.length > 64) return null;
  const r = await db.reunion.findFirst({ where: { id, ...filtreVisible(user) }, select: selectReunion(user.id) });
  return r ? versCarte(r, user, now) : null;
}

/**
 * Les réunions placées dans ces cours, visibles par la personne : elles se lisent **dans** la carte
 * du cours (Séances, accueil) au lieu d'une seconde carte.
 */
export async function reunionsDesSeances(user: UserVue, sessionIds: readonly string[], now = new Date()): Promise<Map<string, ReunionCarte[]>> {
  const parSeance = new Map<string, ReunionCarte[]>();
  if (sessionIds.length === 0) return parSeance;
  const lignes = await db.reunion.findMany({
    where: { sessionId: { in: [...sessionIds] }, ...filtreVisible(user) },
    select: selectReunion(user.id),
    orderBy: [{ date: "asc" }, { heureDebut: "asc" }],
  });
  for (const r of lignes) {
    if (!r.sessionId) continue;
    parSeance.set(r.sessionId, [...(parSeance.get(r.sessionId) ?? []), versCarte(r, user, now)]);
  }
  return parSeance;
}

/**
 * **Les réponses d'une réunion telles qu'elles valent** (serveur) : celles du cours où elle est placée
 * priment. Lu par les actions (procuration) et par le rappel de la veille.
 */
export async function etatReponsesReunion(reunionId: string): Promise<{ reponses: ReponseReunion[]; convoques: string[]; sessionId: string | null; periodId: string | null }> {
  const r = await db.reunion.findUnique({
    where: { id: reunionId },
    select: {
      sessionId: true,
      session: { select: { periodId: true, attendances: { select: { userId: true, statut: true } } } },
      convoques: { select: { userId: true } },
      reponses: { select: { userId: true, statut: true, mandataireId: true } },
    },
  });
  if (!r) return { reponses: [], convoques: [], sessionId: null, periodId: null };
  const convoques = r.convoques.map((c) => c.userId);
  const cours = r.session ? new Map(r.session.attendances.map((a) => [a.userId, a.statut])) : null;
  return { reponses: reponsesEffectives(convoques, r.reponses, cours), convoques, sessionId: r.sessionId, periodId: r.session?.periodId ?? null };
}

/* ───────────────────────────── Programme ───────────────────────────── */

export type ReunionProgramme = {
  id: string;
  titre: string;
  date: string;
  heureDebut: string;
  heureFin: string;
  lieu: string;
  annulee: boolean;
  /** Le cours et la partie où elle est placée */
  sessionId: string | null;
  bloc: number | null;
};

/**
 * Les réunions que le Programme montre à la personne entre deux dates : placées dans un cours (elles
 * s'y lisent comme un élément), ou seules à leur date. Une réunion annulée ne s'y affiche plus.
 */
export async function reunionsDuProgramme(user: UserVue, debut: string, fin: string): Promise<ReunionProgramme[]> {
  const lignes = await db.reunion.findMany({
    where: { annulee: false, date: { gte: debut, lte: fin }, ...filtreVisible(user) },
    select: { id: true, titre: true, date: true, heureDebut: true, heureFin: true, lieu: true, annulee: true, sessionId: true, bloc: true },
    orderBy: [{ date: "asc" }, { heureDebut: "asc" }],
    take: 200,
  });
  return lignes;
}

/** Les réunions à placer, pour le menu « Ajouter dans la partie… » (groupe Bureau seulement). */
export async function reunionsAPlacer(user: UserVue, now = new Date()): Promise<{ id: string; titre: string; date: string; heureDebut: string }[]> {
  if (!gereReunions(user)) return [];
  const lignes = await db.reunion.findMany({
    where: { placerDansProgramme: true, sessionId: null, annulee: false, date: { gte: todayIso(now) } },
    select: { id: true, titre: true, date: true, heureDebut: true },
    orderBy: [{ date: "asc" }, { heureDebut: "asc" }],
    take: 30,
  });
  return lignes.filter((r) => !seanceCommencee(r.date, r.heureDebut, now));
}

/* ───────────────────────────── Création ───────────────────────────── */

/**
 * **Créer la réunion** d'un message (ou sans message) : ses réglages, ses convoqués figés. Ne
 * notifie pas — l'appelant le fait après, hors transaction.
 */
export async function creerReunion(args: {
  titre: string;
  description: string;
  reglages: ReglagesReunion;
  cible: string;
  canaux: readonly string[];
  convoques: readonly string[];
  messageId: string | null;
  creeParId: string;
}): Promise<string> {
  const r = await db.reunion.create({
    data: {
      titre: args.titre,
      description: args.description,
      date: args.reglages.jour,
      heureDebut: args.reglages.debut,
      heureFin: args.reglages.fin,
      lieu: args.reglages.lieu,
      adresse: args.reglages.adresse,
      cible: args.cible,
      canaux: args.canaux.join(","),
      procurationsPermises: args.reglages.procurationsPermises,
      procurationsMax: args.reglages.procurationsMax,
      placerDansProgramme: args.reglages.placer,
      messageId: args.messageId,
      creeParId: args.creeParId,
      convoques: { create: [...new Set(args.convoques)].map((userId) => ({ userId })) },
    },
    select: { id: true },
  });
  return r.id;
}

/**
 * **Le planning, avec ses réunions** : celles de la période visibles par la personne, et pour le
 * groupe Bureau celles qui attendent d'être placées (avec les cours du même jour, proposés en premier).
 */
export async function avecReunions<P extends { periode: { dateDebut: string; dateFin: string }; colonnes: { id: string; date: string }[] }>(
  p: P,
  user: UserVue,
): Promise<P & { reunions: ReunionProgramme[]; reunionsAPlacer: { id: string; titre: string; date: string; heureDebut: string; sessionsMemeJour: string[] }[]; gereReunions: boolean }> {
  const [reunions, aPlacer] = await Promise.all([reunionsDuProgramme(user, p.periode.dateDebut, p.periode.dateFin), reunionsAPlacer(user)]);
  return {
    ...p,
    reunions,
    gereReunions: gereReunions(user),
    reunionsAPlacer: aPlacer.map((r) => ({ ...r, sessionsMemeJour: p.colonnes.filter((c) => c.date === r.date).map((c) => c.id) })),
  };
}
