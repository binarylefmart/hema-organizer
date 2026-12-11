import { z } from "zod";
import { ADRESSE_MAX, LIEU_MAX } from "./lieux";

/**
 * **Les règles des réunions du Bureau**, sans base ni React : le formulaire « Écrire », les actions
 * serveur et les écrans lisent les mêmes.
 *
 * Une réunion se répond **comme un cours** (Présent, Absent, Peut-être), mais elle n'est pas une
 * séance : ses invités sont ses **convoqués**, figés à sa création, et son taux se compte sur eux.
 * Elle peut accepter des **procurations** : qui ne vient pas (Absent ou Peut-être) peut confier sa
 * voix à un autre convoqué, dans la limite réglée à la création.
 */

/** Combien de procurations une même personne peut porter : la liste proposée à la création. */
export const PROCURATIONS_MAX_CHOIX = [1, 2, 3, 4, 5] as const;
export const PROCURATIONS_MAX_DEFAUT = 2;

const heure = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Une heure comme 14:00.");

/** Les réglages d'une réunion tels qu'on les saisit (étape « La réunion » du formulaire, ou sa fiche). */
export const reglagesReunionSchema = z
  .object({
    jour: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choisis le jour de la réunion."),
    debut: heure,
    fin: heure,
    lieu: z.string().trim().min(1, "Indique le lieu de la réunion.").max(LIEU_MAX, `${LIEU_MAX} caractères au plus.`),
    adresse: z.string().trim().max(ADRESSE_MAX, `${ADRESSE_MAX} caractères au plus.`),
    procurationsPermises: z.boolean(),
    procurationsMax: z.number().int().min(1).max(5),
    placer: z.boolean(),
  })
  .refine((r) => r.fin > r.debut, { message: "La fin doit venir après le début.", path: ["fin"] });

export type ReglagesReunion = z.infer<typeof reglagesReunionSchema>;

/** Le brouillon d'un message garde les réglages de sa réunion en JSON : relu sans jamais lever. */
export function lireReglagesBrouillon(json: string): Partial<ReglagesReunion> | null {
  if (!json) return null;
  try {
    const v = JSON.parse(json) as Record<string, unknown>;
    if (!v || typeof v !== "object") return null;
    const r: Partial<ReglagesReunion> = {};
    if (typeof v.jour === "string") r.jour = v.jour.slice(0, 10);
    if (typeof v.debut === "string") r.debut = v.debut.slice(0, 5);
    if (typeof v.fin === "string") r.fin = v.fin.slice(0, 5);
    if (typeof v.lieu === "string") r.lieu = v.lieu.slice(0, LIEU_MAX);
    if (typeof v.adresse === "string") r.adresse = v.adresse.slice(0, ADRESSE_MAX);
    if (typeof v.procurationsPermises === "boolean") r.procurationsPermises = v.procurationsPermises;
    if (typeof v.procurationsMax === "number") r.procurationsMax = Math.min(5, Math.max(1, Math.round(v.procurationsMax)));
    if (typeof v.placer === "boolean") r.placer = v.placer;
    return r;
  } catch {
    return null;
  }
}

/* ───────────────────────────── Procurations ───────────────────────────── */

export type EtatProcuration = {
  /** La réunion les accepte-t-elle ? */
  permises: boolean;
  max: number;
  donneurId: string;
  /** La réponse du donneur : seuls Absent et Peut-être peuvent donner procuration. */
  statutDonneur: string | null;
  mandataireId: string;
  convoques: ReadonlySet<string>;
  /** Combien de procurations le mandataire porte déjà, **sans compter** celle du donneur. */
  dejaPortees: number;
  /** Le mandataire a-t-il lui-même confié sa voix ? (pas de chaîne de procurations) */
  mandataireADonne: boolean;
  /** La réponse du mandataire (il ne peut pas être Absent). */
  statutMandataire: string | null;
};

/**
 * **Pourquoi une procuration est refusée**, ou `null` si elle est valable (fonction pure). Le serveur
 * l'applique ; l'écran ne propose que des personnes qui la passeraient.
 */
export function refusProcuration(e: EtatProcuration): string | null {
  if (!e.permises) return "Cette réunion n'accepte pas de procuration.";
  if (e.statutDonneur !== "ABSENT" && e.statutDonneur !== "PEUT_ETRE") return "Réponds d'abord « Absent » ou « Peut-être » : on donne procuration quand on ne vient pas.";
  if (e.mandataireId === e.donneurId) return "Tu ne peux pas te donner procuration à toi-même.";
  if (!e.convoques.has(e.mandataireId)) return "Cette personne n'est pas convoquée à la réunion.";
  if (e.statutMandataire === "ABSENT") return "Cette personne a répondu qu'elle ne viendra pas.";
  if (e.mandataireADonne) return "Cette personne a elle-même donné procuration : choisis quelqu'un d'autre.";
  if (e.dejaPortees >= e.max) return `Cette personne porte déjà ${e.max} procuration${e.max > 1 ? "s" : ""}, le maximum pour cette réunion.`;
  return null;
}

export type ReponseReunion = { userId: string; statut: string; mandataireId: string | null };

/** Les personnes à qui l'on peut confier sa voix, dans l'ordre de la liste des convoqués (fonction pure). */
export function mandatairesPossibles(args: {
  donneurId: string;
  convoques: readonly { id: string; nom: string }[];
  reponses: readonly ReponseReunion[];
  max: number;
}): { id: string; nom: string; portees: number }[] {
  const parId = new Map(args.reponses.map((r) => [r.userId, r]));
  const portees = new Map<string, number>();
  for (const r of args.reponses) {
    if (r.mandataireId && r.userId !== args.donneurId) portees.set(r.mandataireId, (portees.get(r.mandataireId) ?? 0) + 1);
  }
  return args.convoques
    .filter((p) => {
      if (p.id === args.donneurId) return false;
      const r = parId.get(p.id);
      if (r?.statut === "ABSENT") return false;
      if (r?.mandataireId) return false;
      return (portees.get(p.id) ?? 0) < args.max;
    })
    .map((p) => ({ ...p, portees: portees.get(p.id) ?? 0 }));
}

/* ───────────────────────────── Compteurs ───────────────────────────── */

export type CompteursReunion = {
  convoques: number;
  presents: number;
  absents: number;
  peutEtre: number;
  sansReponse: number;
  /** Procurations données (par des absents ou des « peut-être ») */
  representes: number;
  /** Présents sur convoqués, arrondi à l'entier — la même règle que le taux d'un cours. */
  taux: number;
};

/**
 * Les chiffres d'une réunion (fonction pure). **Seules les réponses des convoqués comptent** : une
 * ligne laissée par quelqu'un retiré de la liste ne gonfle aucun chiffre — la règle des cours.
 */
export function compteursReunion(convoques: ReadonlySet<string>, reponses: readonly ReponseReunion[]): CompteursReunion {
  let presents = 0;
  let absents = 0;
  let peutEtre = 0;
  let representes = 0;
  const statutDe = new Map(reponses.map((r) => [r.userId, r.statut]));
  for (const r of reponses) {
    if (!convoques.has(r.userId)) continue;
    if (r.statut === "PRESENT") presents++;
    else if (r.statut === "ABSENT") absents++;
    else if (r.statut === "PEUT_ETRE") peutEtre++;
    // Une voix confiée à quelqu'un qui ne vient pas ne représente personne.
    if (r.statut !== "PRESENT" && r.mandataireId && convoques.has(r.mandataireId) && statutDe.get(r.mandataireId) !== "ABSENT") representes++;
  }
  const total = convoques.size;
  return {
    convoques: total,
    presents,
    absents,
    peutEtre,
    sansReponse: Math.max(0, total - presents - absents - peutEtre),
    representes,
    taux: total > 0 ? Math.round((presents / total) * 100) : 0,
  };
}

/** « Réunion du Bureau » : l'étiquette de toutes les cartes. */
export const ETIQUETTE_REUNION = "Réunion du Bureau";

/** Les champs du formulaire (étape « La réunion » de « Écrire », et la fiche d'une réunion). */
export const CHAMPS_REUNION = {
  jour: "reunionJour",
  debut: "reunionDebut",
  fin: "reunionFin",
  lieu: "reunionLieu",
  adresse: "reunionAdresse",
  procurations: "reunionProcurations",
  procurationsMax: "reunionProcurationsMax",
  placer: "reunionPlacer",
} as const;

/**
 * Lit les réglages d'une réunion dans un formulaire (fonction pure) : les réglages validés, ou les
 * erreurs par champ (clés de {@link CHAMPS_REUNION}).
 */
export function lireReglagesReunion(fd: FormData): { reglages: ReglagesReunion } | { erreurs: Record<string, string> } {
  const texte = (nom: string) => {
    const v = fd.get(nom);
    return typeof v === "string" ? v : "";
  };
  const coche = (nom: string) => {
    const v = fd.get(nom);
    return v === "on" || v === "true" || v === "1";
  };
  const max = Number.parseInt(texte(CHAMPS_REUNION.procurationsMax), 10);
  const lu = reglagesReunionSchema.safeParse({
    jour: texte(CHAMPS_REUNION.jour),
    debut: texte(CHAMPS_REUNION.debut),
    fin: texte(CHAMPS_REUNION.fin),
    lieu: texte(CHAMPS_REUNION.lieu),
    adresse: texte(CHAMPS_REUNION.adresse),
    procurationsPermises: coche(CHAMPS_REUNION.procurations),
    procurationsMax: Number.isFinite(max) ? max : PROCURATIONS_MAX_DEFAUT,
    placer: coche(CHAMPS_REUNION.placer),
  });
  if (lu.success) return { reglages: lu.data };
  const cles: Record<string, string> = { jour: CHAMPS_REUNION.jour, debut: CHAMPS_REUNION.debut, fin: CHAMPS_REUNION.fin, lieu: CHAMPS_REUNION.lieu, adresse: CHAMPS_REUNION.adresse, procurationsMax: CHAMPS_REUNION.procurationsMax };
  const erreurs: Record<string, string> = {};
  for (const issue of lu.error.issues) {
    const cle = cles[String(issue.path[0])] ?? CHAMPS_REUNION.jour;
    erreurs[cle] ??= issue.message;
  }
  return { erreurs };
}

/**
 * **Les réponses d'une réunion placée dans un cours** (fonction pure) : la réponse au cours vaut pour la
 * réunion. Pour chaque convoqué, sa réponse au cours (s'il en a une) prime sur celle donnée à la
 * réunion ; la procuration, elle, reste celle de la réunion.
 */
export function reponsesEffectives(
  convoques: readonly string[],
  reponses: readonly ReponseReunion[],
  presencesCours: ReadonlyMap<string, string> | null,
): ReponseReunion[] {
  const parId = new Map(reponses.map((r) => [r.userId, r]));
  const sortie: ReponseReunion[] = [];
  for (const userId of convoques) {
    const r = parId.get(userId);
    const statut = presencesCours?.get(userId) ?? r?.statut;
    if (!statut) continue;
    sortie.push({ userId, statut, mandataireId: r?.mandataireId ?? null });
  }
  return sortie;
}
