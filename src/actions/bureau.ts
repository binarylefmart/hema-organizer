"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { audit } from "@/lib/audit";
import { AccesRefuse, assertPermission, exigerReauth, requireUser, type CurrentUser } from "@/lib/auth/current-user";
import { checkRateLimit } from "@/lib/auth/rate-limit";
import {
  effacerFichiersOrphelins,
  getLienDrive,
  enregistrerDocument,
  destinatairesDe,
  periodeDEnvoi,
  etatDe,
  lienDriveValide,
  messagesLisibles,
  peutGererMessage,
  peutSupprimerMessage,
  publierMessage,
  getReglagesBureau,
  espaceDocuments,
  setConservationMois,
  setSuppressionAuto,
  setLimiteMo,
  setLienDrive,
  setReglagesBureau,
  synchroniserDrive,
} from "@/lib/bureau";
import { CONSERVATIONS_MOIS, LIMITES_MO, refusEspace } from "@/lib/bureau-archives";
import {
  canauxRetenus,
  estCibleMessage,
  formatDocument,
  LIBELLES_CIBLE,
  type CibleMessage,
  lireAbsenceJours,
  lireCategorie,
  nettoyerNomDocument,
  RELANCE_DELAI_MS,
  REPONSE_BUREAU_MAX,
} from "@/lib/bureau-documents";
import { formatHorodatage, parisDateTime, todayIso } from "@/lib/dates";
import { can } from "@/lib/permissions";
import {
  DOCUMENTS_BUREAU_MAX,
  DOCUMENTS_BUREAU_TAILLE_MAX,
  DOCUMENTS_BUREAU_TAILLE_MAX_LIBELLE,
  MESSAGE_BUREAU_CORPS_MAX,
  MESSAGE_BUREAU_TITRE_MAX,
} from "@/lib/constants";
import { db } from "@/lib/db";
import { caseCochee, champ, type FormState } from "@/lib/form";
import { notifierReponseBureau, relancerConfirmations, type BilanMessage } from "@/lib/notifications/bureau";
import { creerReunion } from "@/lib/reunions";
import { CHAMPS_REUNION, lireReglagesReunion, type ReglagesReunion } from "@/lib/reunions-regles";
import { ErreurDrive, estConnecte, getStockage, setStockage } from "@/lib/drive";
import { getConfigKdrive, reglerDepuisLien, setConfigKdrive } from "@/lib/drive/kdrive";
import { etatOAuth, getConfigOAuth, lireEtatOAuth, setConfigOAuth, terminerConnexion, urlAutorisation } from "@/lib/drive/oauth";
import { redirect } from "next/navigation";
import { cheminParDefaut, lireLienDossier, NOMS_SERVICE, serviceDuLien } from "@/lib/drive-regles";
import { identite } from "@/lib/identite";

/**
 * **Le Bureau** (`/bureau`) : envoyer un message — avec ou sans documents — à tout le club, aux
 * instructeurs ou à des personnes choisies ; l'effacer ; régler le lien du Drive du club.
 *
 * Envoyer, publier, modifier, épingler, relancer et effacer appartiennent au **groupe Bureau** de
 * l'association (`bureau.envoyer`, `estBureau`) ; tous les autres lisent, confirment et répondent. Le lien du Drive est un réglage du club (`settings.technical`,
 * donc espace admin ouvert). Chaque geste est journalisé.
 */

const messageSchema = z.object({
  titre: z.string().trim().min(1, "Donne un titre au message.").max(MESSAGE_BUREAU_TITRE_MAX, `${MESSAGE_BUREAU_TITRE_MAX} caractères au plus.`),
  corps: z.string().trim().max(MESSAGE_BUREAU_CORPS_MAX, `${MESSAGE_BUREAU_CORPS_MAX} caractères au plus.`),
});

function refus(e: unknown): FormState {
  if (e instanceof AccesRefuse) return { erreur: "Tu n'as pas le droit de faire ça." };
  throw e;
}

/** Le moment choisi pour un envoi programmé : « AAAA-MM-JJTHH:MM » dans le fuseau du club. */
function lireProgrammation(jour: string, heure: string, now: Date): Date | "invalide" | null {
  if (!jour && !heure) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(jour) || !/^\d{2}:\d{2}$/.test(heure)) return "invalide";
  const quand = parisDateTime(jour, heure);
  if (Number.isNaN(quand.getTime()) || quand.getTime() <= now.getTime() + 60_000) return "invalide";
  if (quand.getTime() > now.getTime() + 366 * 24 * 3600 * 1000) return "invalide";
  return quand;
}

function bilanEnMots(bilan: BilanMessage | null): string {
  if (!bilan) return " Aucune notification envoyée.";
  return ` ${bilan.emails} email${bilan.emails > 1 ? "s" : ""}${bilan.push > 0 ? `, ${bilan.push} notification${bilan.push > 1 ? "s" : ""} sur téléphone` : ""}${bilan.discord ? ", Discord" : ""}${bilan.telegram ? ", Telegram" : ""}.`;
}

type DocumentLu = { nom: string; type: string; taille: number; octets: Uint8Array; extension: string };

/**
 * Les fichiers du champ `documents` : nombre et taille vérifiés **avant** toute lecture (en comptant
 * ceux que le message porte déjà), format jugé sur les octets. Partagé par l'envoi et le dépôt.
 */
async function lireDocumentsDeposes(fd: FormData, deja: readonly { taille: number }[]): Promise<{ documents: DocumentLu[] } | { erreur: string }> {
  const fichiers = fd.getAll("documents").filter((f): f is File => f instanceof File && f.size > 0);
  if (fichiers.length + deja.length > DOCUMENTS_BUREAU_MAX) return { erreur: `${DOCUMENTS_BUREAU_MAX} documents au plus par message.` };
  const total = fichiers.reduce((s, f) => s + f.size, 0) + deja.reduce((s, d) => s + d.taille, 0);
  if (total > DOCUMENTS_BUREAU_TAILLE_MAX) {
    return {
      erreur: `Les documents dépassent ${DOCUMENTS_BUREAU_TAILLE_MAX_LIBELLE} à eux tous. Pour les gros fichiers, dépose-les sur le Drive du club et colle le lien dans le message.`,
    };
  }
  const documents: DocumentLu[] = [];
  for (const f of fichiers) {
    const octets = new Uint8Array(await f.arrayBuffer());
    const format = formatDocument(octets, f.name);
    if (!format) return { erreur: `« ${f.name.slice(0, 80)} » : format non accepté (PDF, images, Word, Excel, PowerPoint, LibreOffice ou texte).` };
    documents.push({ nom: nettoyerNomDocument(f.name, format.extension), type: format.type, taille: octets.byteLength, octets, extension: format.extension });
  }
  return { documents };
}

/**
 * **Écrire depuis le Bureau.** Le bouton choisi (`mode`) décide : « publier » tout de suite,
 * « programmer » à une date, ou ranger en « brouillon ». Les options — réponses des membres,
 * confirmation de lecture, catégorie, canaux — se cochent **avant** la publication et voyagent avec
 * le message jusqu'à elle.
 */
export async function envoyerMessageBureau(_prev: FormState, fd: FormData): Promise<FormState> {
  let user: CurrentUser;
  try {
    user = await assertPermission("bureau.envoyer");
  } catch (e) {
    return refus(e);
  }
  if (!(await checkRateLimit("bureau_envoi_user", user.id))) return { erreur: "Beaucoup de messages envoyés d'un coup : réessaie dans un moment." };
  const now = new Date();

  const lu = messageSchema.safeParse({ titre: champ(fd, "titre"), corps: champ(fd, "corps") });
  if (!lu.success) {
    const erreurs: Record<string, string> = {};
    for (const issue of lu.error.issues) erreurs[String(issue.path[0])] ??= issue.message;
    return { erreur: "Vérifie les champs en rouge.", erreurs };
  }
  const cible = champ(fd, "cible");
  if (!estCibleMessage(cible)) return { erreur: "Choisis à qui envoyer le message." };
  const mode = champ(fd, "mode");
  if (mode !== "publier" && mode !== "programmer" && mode !== "brouillon" && mode !== "reunion_seule") return { erreur: "Geste inconnu." };
  let cibleParam = "";
  if (cible === "PERIODE") {
    cibleParam = champ(fd, "periode");
    if (!cibleParam || !(await db.period.findUnique({ where: { id: cibleParam.slice(0, 64) }, select: { id: true } })))
      return { erreur: "Choisis une période." };
  }
  if (cible === "ABSENTS") cibleParam = String(lireAbsenceJours(champ(fd, "absence")));
  let programmeLe: Date | null = null;
  if (mode === "programmer") {
    const p = lireProgrammation(champ(fd, "programmeJour"), champ(fd, "programmeHeure"), now);
    if (p === null || p === "invalide")
      return { erreur: "Choisis une date et une heure d'envoi à venir (dans l'année).", erreurs: { programmeJour: "Date et heure à venir." } };
    programmeLe = p;
  }

  /*
   * **Un brouillon repris** (choisi dans la liste sous le formulaire, ou « Modifier » depuis
   * l'onglet Programmés) : on met à jour ce même message au lieu d'en créer un second. Ses documents
   * se gardent un par un (`garderDocument`), les autres partent.
   */
  const brouillonId = champ(fd, "brouillonId").slice(0, 64);
  const repris = brouillonId
    ? await db.messageBureau.findUnique({
        where: { id: brouillonId },
        select: { id: true, statut: true, reunion: { select: { id: true } }, documents: { select: { id: true, nom: true, taille: true, fichier: true } } },
      })
    : null;
  if (brouillonId && (!repris || repris.statut === "PUBLIE")) return { erreur: "Ce brouillon n'existe plus, ou il a déjà été publié." };
  const garder = new Set(fd.getAll("garderDocument").filter((v): v is string => typeof v === "string"));
  const gardes = repris?.documents.filter((d) => garder.has(d.id)) ?? [];
  const retires = repris?.documents.filter((d) => !garder.has(d.id)) ?? [];

  const lus = await lireDocumentsDeposes(fd, gardes);
  if ("erreur" in lus) return { erreur: lus.erreur };
  const documents = lus.documents;

  /*
   * **La réunion** (case « Créer une réunion », réglée à l'étape 2) : elle naît à « Programmer
   * l'envoi », « Envoyer » ou « Créer la réunion sans publier le message » — jamais en brouillon, où
   * seuls ses réglages sont gardés. Un envoi programmé qui a déjà la sienne n'en crée pas une seconde.
   */
  const avecReunion = caseCochee(fd, "avecReunion") && !repris?.reunion;
  if (mode === "reunion_seule" && !avecReunion) return { erreur: "Coche « Créer une réunion » pour la créer." };
  let reglages: ReglagesReunion | null = null;
  if (avecReunion && mode !== "brouillon") {
    const r = lireReglagesReunion(fd);
    if ("erreurs" in r) return { erreur: "Vérifie les réglages de la réunion.", erreurs: r.erreurs };
    if (parisDateTime(r.reglages.jour, r.reglages.debut).getTime() <= now.getTime()) {
      return { erreur: "La réunion doit avoir lieu plus tard.", erreurs: { [CHAMPS_REUNION.jour]: "Un jour et une heure à venir." } };
    }
    reglages = r.reglages;
  }
  if (mode === "reunion_seule" && (documents.length > 0 || gardes.length > 0)) {
    return { erreur: "Sans message publié, les documents n'iraient nulle part : retire-les, ou envoie le message avec la réunion." };
  }

  const choisis = fd
    .getAll("destinataire")
    .filter((v): v is string => typeof v === "string")
    .slice(0, 1000);
  // Vérifiés dès maintenant, même pour un brouillon : on ne range pas un message sans destinataire.
  const destinataires = await destinatairesDe(cible, cibleParam, choisis, now);
  if (destinataires.length === 0) {
    return { erreur: cible === "CHOIX" ? "Choisis au moins une personne." : "Personne à qui envoyer ce message pour l'instant." };
  }

  const canauxChoisis = canauxRetenus(fd.getAll("canal"), cible);
  if (mode === "reunion_seule" && reglages) {
    const reunionId = await creerReunion({
      titre: lu.data.titre,
      description: lu.data.corps,
      reglages,
      cible,
      canaux: canauxChoisis,
      convoques: destinataires,
      messageId: null,
      creeParId: user.id,
    });
    // Le brouillon repris devient la réunion : il n'a plus de raison d'attendre dans la liste.
    if (repris) {
      await db.messageBureau.delete({ where: { id: repris.id } });
      await effacerFichiersOrphelins(repris.documents);
    }
    await audit(user, "reunion.creee", reunionId, { titre: lu.data.titre, date: reglages.jour, heureDebut: reglages.debut, lieu: reglages.lieu, convoques: destinataires.length, sansMessage: true });
    // Sans message, rien ne part : c'est la publication d'un message qui prévient, jamais la réunion.
    revalidatePath("/bureau");
    revalidatePath("/", "layout");
    return { succes: `Réunion créée : ${destinataires.length} convoqué${destinataires.length > 1 ? "s" : ""}. Aucune notification envoyée.` };
  }

  // **Le garde-fou d'espace** : la limite des documents (Espace admin → Bureau) et la place libre du disque.
  const ajout = documents.reduce((n, d) => n + d.taille, 0);
  if (ajout > 0) {
    const espace = await espaceDocuments();
    const refus = refusEspace({ ...espace, ajout });
    if (refus) return { erreur: refus };
  }

  let fichiersRanges: string[];
  try {
    fichiersRanges = await Promise.all(documents.map((d) => enregistrerDocument(d.octets, d.extension)));
  } catch (e) {
    console.error("[bureau] enregistrement d'un document en échec", e);
    return { erreur: "L'enregistrement des documents a échoué. Réessaie." };
  }

  const canaux = canauxChoisis;
  // Les réponses des membres ne s'ouvrent que si l'espace admin les permet (*Espace admin → Bureau*).
  const { reponsesPermises } = await getReglagesBureau();
  const options = { reponsesOuvertes: reponsesPermises && caseCochee(fd, "reponsesOuvertes"), accuseDemande: caseCochee(fd, "accuseDemande") };
  const categorie = lireCategorie(champ(fd, "categorie"));
  const donnees = {
    titre: lu.data.titre,
    corps: lu.data.corps,
    cible,
    cibleParam,
    categorie,
    canaux: canaux.join(","),
    ...options,
    // Le brouillon et l'envoi programmé gardent leurs destinataires choisis ; les autres cibles se
    // résolvent à la publication.
    statut: mode === "programmer" ? "PROGRAMME" : "BROUILLON",
    programmeLe,
    // En brouillon, les réglages de la réunion attendent avec le message (relus à la reprise).
    reunionBrouillon: mode === "brouillon" && avecReunion ? reglagesBruts(fd) : "",
  };
  const nouveauxDocuments = documents.map((d, i) => ({ nom: d.nom, type: d.type, taille: d.taille, fichier: fichiersRanges[i] }));
  const choixEnBase = (cible === "CHOIX" ? destinataires : []).map((userId) => ({ userId }));
  const message = repris
    ? await db.messageBureau.update({
        where: { id: repris.id },
        data: {
          ...donnees,
          destinataires: { deleteMany: {}, create: choixEnBase },
          documents: { deleteMany: { id: { in: retires.map((d) => d.id) } }, create: nouveauxDocuments },
        },
        select: { id: true },
      })
    : await db.messageBureau.create({
        data: { auteurId: user.id, ...donnees, destinataires: { create: choixEnBase }, documents: { create: nouveauxDocuments } },
        select: { id: true },
      });
  if (retires.length > 0) await effacerFichiersOrphelins(retires);
  // Le kDrive choisi : les documents y partent tout de suite, sans faire attendre l'écran (repris sinon).
  if (nouveauxDocuments.length > 0) void synchroniserDrive({ messageId: message.id });
  const trace = {
    titre: lu.data.titre,
    cible,
    cibleParam,
    categorie,
    documents: [...gardes.map((d) => d.nom), ...documents.map((d) => d.nom)],
    canaux,
    ...options,
    ...(repris ? { brouillonRepris: true, documentsRetires: retires.map((d) => d.nom) } : {}),
  };
  revalidatePath("/bureau");
  /**
   * La réunion du message (envoyé ou programmé) : créée maintenant, **sans notification à elle** —
   * c'est la publication du message qui prévient, et son email porte la réunion.
   */
  const reunionCreee = async () => {
    if (!reglages) return;
    const reunionId = await creerReunion({
      titre: lu.data.titre,
      description: lu.data.corps,
      reglages,
      cible,
      canaux,
      convoques: destinataires,
      messageId: message.id,
      creeParId: user.id,
    });
    await audit(user, "reunion.creee", reunionId, { titre: lu.data.titre, date: reglages.jour, heureDebut: reglages.debut, lieu: reglages.lieu, convoques: destinataires.length, messageId: message.id });
  };
  if (mode === "brouillon") {
    await audit(user, "bureau.brouillon_enregistre", message.id, trace);
    return {
      succes:
        repris?.statut === "PROGRAMME"
          ? "Envoi déprogrammé : le message est revenu dans les brouillons."
          : repris
            ? "Brouillon mis à jour."
            : "Brouillon enregistré : il attend juste en dessous, dans « Brouillons ».",
    };
  }
  if (mode === "programmer") {
    await audit(user, repris?.statut === "PROGRAMME" ? "bureau.programmation_modifiee" : "bureau.message_programme", message.id, {
      ...trace,
      programmeLe: programmeLe?.toISOString(),
    });
    const libelle = formatHorodatage(programmeLe as Date).replace(/:\d{2}$/, "");
    if (reglages) {
      await reunionCreee();
      revalidatePath("/", "layout");
      return { succes: `Réunion créée ; le message partira le ${libelle}, et c'est lui qui préviendra.` };
    }
    return {
      succes:
        repris?.statut === "PROGRAMME"
          ? `Envoi programmé mis à jour : il part le ${libelle}.`
          : `Envoi programmé le ${libelle} : il est dans l'onglet « Programmés ».`,
    };
  }
  // La réunion d'abord : la notification du message la mentionne (jour, heure, lieu, lien pour répondre).
  await reunionCreee();
  const r = await publierMessage(message.id, user, now);
  if (!r) return { erreur: "Personne à qui envoyer ce message : il reste en brouillon." };
  if (reglages) {
    await audit(user, "bureau.message_envoye", message.id, { ...trace, destinataires: r.destinataires, avecReunion: true });
    revalidatePath("/", "layout");
    return { succes: `Message envoyé et réunion créée : ${r.destinataires} convoqué${r.destinataires > 1 ? "s" : ""}.${bilanEnMots(r.bilan)}` };
  }
  await audit(user, "bureau.message_envoye", message.id, { ...trace, destinataires: r.destinataires });
  revalidatePath("/", "layout");
  const qui =
    cible === "CHOIX" ? `${r.destinataires} personne${r.destinataires > 1 ? "s" : ""}` : `${LIBELLES_CIBLE[cible].toLowerCase()} (${r.destinataires})`;
  return { succes: `Message envoyé à ${qui}.${bilanEnMots(r.bilan)}` };
}

/** Les réglages de la réunion d'un brouillon, tels que saisis (relus sans jamais lever : `lireReglagesBrouillon`). */
function reglagesBruts(fd: FormData): string {
  const max = Number.parseInt(champ(fd, CHAMPS_REUNION.procurationsMax), 10);
  return JSON.stringify({
    jour: champ(fd, CHAMPS_REUNION.jour).slice(0, 10),
    debut: champ(fd, CHAMPS_REUNION.debut).slice(0, 5),
    fin: champ(fd, CHAMPS_REUNION.fin).slice(0, 5),
    lieu: champ(fd, CHAMPS_REUNION.lieu).slice(0, 120),
    adresse: champ(fd, CHAMPS_REUNION.adresse).slice(0, 200),
    procurationsPermises: caseCochee(fd, CHAMPS_REUNION.procurations),
    procurationsMax: Number.isFinite(max) ? max : 2,
    placer: caseCochee(fd, CHAMPS_REUNION.placer),
  });
}

/** Lit un message et vérifie que l'utilisateur peut le gérer. */
async function messageGere(
  messageId: unknown,
): Promise<{ user: CurrentUser; m: { id: string; titre: string; statut: string; epingle: boolean; auteurId: string | null } } | FormState> {
  let user: CurrentUser;
  try {
    user = await assertPermission("bureau.envoyer");
  } catch (e) {
    return refus(e);
  }
  if (typeof messageId !== "string" || messageId.length > 64) return { erreur: "Message introuvable." };
  const m = await db.messageBureau.findUnique({ where: { id: messageId }, select: { id: true, titre: true, statut: true, epingle: true, auteurId: true } });
  if (!m) return { erreur: "Message introuvable." };
  if (!peutGererMessage(user, m.auteurId)) return { erreur: "Seul son auteur ou le bureau peut faire ça." };
  return { user, m };
}

/** Publier tout de suite un brouillon ou un envoi programmé. */
export async function publierMessageBureau(messageId: string): Promise<FormState> {
  const g = await messageGere(messageId);
  if (!("user" in g)) return g;
  if (g.m.statut === "PUBLIE") return { erreur: "Ce message est déjà publié." };
  const r = await publierMessage(g.m.id, g.user);
  if (!r) return { erreur: "Personne à qui envoyer ce message pour l'instant : il reste en brouillon." };
  await audit(g.user, "bureau.message_publie", g.m.id, { titre: g.m.titre, destinataires: r.destinataires, depuis: g.m.statut });
  revalidatePath("/bureau");
  revalidatePath("/", "layout");
  return { succes: `Message publié pour ${r.destinataires} personne${r.destinataires > 1 ? "s" : ""}.${bilanEnMots(r.bilan)}` };
}

/** Annuler un envoi programmé : il redevient un brouillon, rien ne part. */
export async function deprogrammerMessageBureau(messageId: string): Promise<FormState> {
  const g = await messageGere(messageId);
  if (!("user" in g)) return g;
  if (g.m.statut !== "PROGRAMME") return { erreur: "Ce message n'est pas programmé." };
  await db.messageBureau.update({ where: { id: g.m.id }, data: { statut: "BROUILLON", programmeLe: null } });
  await audit(g.user, "bureau.programmation_annulee", g.m.id, { titre: g.m.titre });
  revalidatePath("/bureau");
  return { succes: "Programmation annulée : le message est revenu dans les brouillons." };
}

/**
 * **Archiver un message à la main** (ou le remettre en cours), même avant la fin de sa période. Ses
 * documents le suivent, sauf ceux qu'on en a dissociés. L'effacement se compte depuis cet archivage.
 * Un message épinglé ne s'archive pas : on le désépingle d'abord.
 */
export async function archiverMessageBureau(messageId: string, archiver: boolean): Promise<FormState> {
  const g = await messageGere(messageId);
  if (!("user" in g)) return g;
  if (typeof archiver !== "boolean" || g.m.statut !== "PUBLIE") return { erreur: "Seul un message publié s'archive." };
  if (archiver && g.m.epingle) return { erreur: "Un message épinglé ne s'archive pas : désépingle-le d'abord." };
  await db.messageBureau.update({ where: { id: g.m.id }, data: { archiveManuel: archiver, archiveManuelLe: archiver ? new Date() : null } });
  await audit(g.user, archiver ? "bureau.message_archive" : "bureau.message_desarchive", g.m.id, { titre: g.m.titre });
  revalidatePath("/bureau");
  revalidatePath("/bureau/fil");
  revalidatePath("/", "layout");
  return { succes: archiver ? "Message archivé, avec ses documents." : "Message remis en cours, avec ses documents." };
}

/**
 * **Archiver un document à la main** (onglet Documents), ou le remettre en cours. **Le lien joue dans
 * les deux sens** : son message passe dans le même état (et ses autres documents le suivent). Pour
 * **dissocier**, on agit ensuite sur l'un des deux : ce document garde son choix à lui. Le groupe Bureau.
 */
export async function archiverDocumentBureau(documentId: string, archiver: boolean): Promise<FormState> {
  let user: CurrentUser;
  try {
    user = await assertPermission("bureau.envoyer");
  } catch (e) {
    return refus(e);
  }
  if (typeof documentId !== "string" || documentId.length > 64 || typeof archiver !== "boolean") return { erreur: "Document introuvable." };
  const d = await db.documentBureau.findUnique({
    where: { id: documentId },
    select: {
      id: true,
      nom: true,
      messageId: true,
      message: { select: { titre: true, statut: true, epingle: true, createdAt: true, publieLe: true, archiveManuel: true, archiveManuelLe: true, periode: true } },
    },
  });
  if (!d || d.message.statut !== "PUBLIE") return { erreur: "Document introuvable." };
  const now = new Date();
  await db.documentBureau.update({ where: { id: d.id }, data: { archiveManuel: archiver, archiveLe: archiver ? now : null } });
  // Le message suit, s'il n'est pas déjà dans cet état (et jamais un épinglé vers l'archive).
  const etatMessageActuel = etatDe(d.message, todayIso(now)).archive;
  let messageSuit = false;
  if (etatMessageActuel !== archiver && !(archiver && d.message.epingle)) {
    await db.messageBureau.update({ where: { id: d.messageId }, data: { archiveManuel: archiver, archiveManuelLe: archiver ? now : null } });
    messageSuit = true;
  }
  await audit(user, archiver ? "bureau.document_archive" : "bureau.document_desarchive", d.messageId, { document: d.nom, messageSuit });
  revalidatePath("/bureau");
  revalidatePath("/bureau/fil");
  revalidatePath("/", "layout");
  const suite = messageSuit ? ` Son message « ${d.message.titre} » ${archiver ? "est archivé" : "est remis en cours"} aussi.` : "";
  return { succes: `« ${d.nom} » ${archiver ? "archivé" : "remis en cours"}.${suite}` };
}

/** Corriger le titre, le texte ou la catégorie — sans renvoyer aucune notification. */
export async function modifierMessageBureau(_prev: FormState, fd: FormData): Promise<FormState> {
  const g = await messageGere(champ(fd, "messageId"));
  if (!("user" in g)) return g;
  const lu = messageSchema.safeParse({ titre: champ(fd, "titre"), corps: champ(fd, "corps") });
  if (!lu.success) {
    const erreurs: Record<string, string> = {};
    for (const issue of lu.error.issues) erreurs[String(issue.path[0])] ??= issue.message;
    return { erreur: "Vérifie les champs en rouge.", erreurs };
  }
  const categorie = lireCategorie(champ(fd, "categorie"));
  await db.messageBureau.update({
    where: { id: g.m.id },
    data: { titre: lu.data.titre, corps: lu.data.corps, categorie, modifieLe: g.m.statut === "PUBLIE" ? new Date() : null },
  });
  await audit(g.user, "bureau.message_modifie", g.m.id, { avant: g.m.titre, titre: lu.data.titre, categorie });
  revalidatePath("/bureau");
  revalidatePath(`/bureau/message/${g.m.id}`);
  return { succes: "Message modifié. Aucune notification n'est repartie." };
}

/**
 * **Ajouter une réunion à un message déjà publié** (sa page, en mode modification) : ses convoqués sont
 * les destinataires du message, figés à sa publication. **Rien ne part** : le message publié fait foi.
 * Un message ne convoque qu'une réunion.
 */
export async function ajouterReunionAuMessage(_prev: FormState, fd: FormData): Promise<FormState> {
  const g = await messageGere(champ(fd, "messageId"));
  if (!("user" in g)) return g;
  if (g.m.statut !== "PUBLIE") return { erreur: "Un brouillon ou un envoi programmé se règle dans le formulaire « Écrire »." };
  const m = await db.messageBureau.findUnique({
    where: { id: g.m.id },
    select: { titre: true, corps: true, cible: true, canaux: true, reunion: { select: { id: true } }, destinataires: { select: { userId: true } } },
  });
  if (!m) return { erreur: "Message introuvable." };
  if (m.reunion) return { erreur: "Ce message convoque déjà une réunion : elle se règle sur sa page." };
  const r = lireReglagesReunion(fd);
  if ("erreurs" in r) return { erreur: "Vérifie les réglages de la réunion.", erreurs: r.erreurs };
  if (parisDateTime(r.reglages.jour, r.reglages.debut).getTime() <= Date.now()) {
    return { erreur: "La réunion doit avoir lieu plus tard.", erreurs: { [CHAMPS_REUNION.jour]: "Un jour et une heure à venir." } };
  }
  const convoques = m.destinataires.map((d) => d.userId);
  if (convoques.length === 0) return { erreur: "Ce message n'a pas de destinataire à convoquer." };
  const reunionId = await creerReunion({
    titre: m.titre,
    description: m.corps,
    reglages: r.reglages,
    cible: m.cible,
    canaux: m.canaux.split(",").filter(Boolean),
    convoques,
    messageId: g.m.id,
    creeParId: g.user.id,
  });
  await audit(g.user, "reunion.creee", reunionId, { titre: m.titre, date: r.reglages.jour, heureDebut: r.reglages.debut, lieu: r.reglages.lieu, convoques: convoques.length, messageId: g.m.id, apresPublication: true });
  // Aucune notification : le message publié fait foi.
  revalidatePath("/bureau");
  revalidatePath(`/bureau/message/${g.m.id}`);
  revalidatePath("/", "layout");
  return { succes: `Réunion ajoutée : ${convoques.length} convoqué${convoques.length > 1 ? "s" : ""}. Aucune notification envoyée : le message publié fait foi.` };
}

/** Épingler en tête de page (jamais archivé tant qu'il l'est), ou désépingler. */
export async function basculerEpingleBureau(messageId: string): Promise<FormState> {
  const g = await messageGere(messageId);
  if (!("user" in g)) return g;
  const epingle = !g.m.epingle;
  await db.messageBureau.update({ where: { id: g.m.id }, data: { epingle } });
  await audit(g.user, epingle ? "bureau.message_epingle" : "bureau.message_desepingle", g.m.id, { titre: g.m.titre });
  revalidatePath("/bureau");
  return { succes: epingle ? "Message épinglé en tête." : "Message désépinglé." };
}

/** Relancer ceux qui n'ont pas confirmé leur lecture (une fois par jour et par personne au plus). */
export async function relancerConfirmationsBureau(messageId: string): Promise<FormState> {
  const g = await messageGere(messageId);
  if (!("user" in g)) return g;
  const now = new Date();
  const m = await db.messageBureau.findUnique({
    where: { id: g.m.id },
    select: {
      id: true,
      titre: true,
      corps: true,
      cible: true,
      accuseDemande: true,
      statut: true,
      auteur: { select: { prenom: true, nom: true } },
      documents: { select: { nom: true } },
      destinataires: { where: { accuseLe: null }, select: { userId: true, relanceLe: true } },
    },
  });
  if (!m || m.statut !== "PUBLIE" || !m.accuseDemande) return { erreur: "Ce message ne demande pas de confirmation de lecture." };
  const aRelancer = m.destinataires.filter((d) => !d.relanceLe || now.getTime() - d.relanceLe.getTime() >= RELANCE_DELAI_MS).map((d) => d.userId);
  if (aRelancer.length === 0)
    return { erreur: m.destinataires.length === 0 ? "Tout le monde a confirmé." : "Tout le monde a déjà été relancé il y a moins de 24 heures." };
  await db.messageBureauDestinataire.updateMany({ where: { messageId: m.id, userId: { in: aRelancer } }, data: { relanceLe: now } });
  const bilan = await relancerConfirmations(m, aRelancer, now);
  await audit(g.user, "bureau.relance", m.id, { titre: m.titre, personnes: aRelancer.length, emails: bilan.emails, push: bilan.push });
  revalidatePath("/bureau");
  return {
    succes: `${aRelancer.length} personne${aRelancer.length > 1 ? "s" : ""} relancée${aRelancer.length > 1 ? "s" : ""} : ${bilan.emails} email${bilan.emails > 1 ? "s" : ""}, ${bilan.push} notification${bilan.push > 1 ? "s" : ""} sur téléphone.`,
  };
}

/** « Tout marquer comme lu » (pied du volet du parchemin) : tous les messages publiés qui attendaient cette personne. */
export async function marquerMessagesLus(): Promise<{ lus: number }> {
  const user = await requireUser("/bureau");
  const r = await db.messageBureauDestinataire.updateMany({ where: { userId: user.id, luLe: null, message: { statut: "PUBLIE" } }, data: { luLe: new Date() } });
  if (r.count > 0) revalidatePath("/", "layout");
  return { lus: r.count };
}

/** Ouvrir la page d'un message le marque comme lu (appel POST après l'affichage, jamais au rendu). */
export async function marquerMessageLu(messageId: string): Promise<{ lu: boolean }> {
  const user = await requireUser("/bureau");
  if (typeof messageId !== "string" || messageId.length > 64) return { lu: false };
  const r = await db.messageBureauDestinataire.updateMany({ where: { messageId, userId: user.id, luLe: null, message: { statut: "PUBLIE" } }, data: { luLe: new Date() } });
  if (r.count > 0) revalidatePath("/", "layout");
  return { lu: r.count > 0 };
}

/** « J'ai lu » : la confirmation demandée par l'auteur, pour un message dont on est destinataire. */
export async function confirmerLectureBureau(messageId: string): Promise<FormState> {
  const user = await requireUser("/bureau");
  if (typeof messageId !== "string" || messageId.length > 64) return { erreur: "Message introuvable." };
  const ligne = await db.messageBureauDestinataire.findUnique({
    where: { messageId_userId: { messageId, userId: user.id } },
    select: { accuseLe: true, message: { select: { titre: true, statut: true, accuseDemande: true } } },
  });
  if (!ligne || ligne.message.statut !== "PUBLIE" || !ligne.message.accuseDemande) return { erreur: "Message introuvable." };
  if (ligne.accuseLe) return { succes: "Lecture déjà confirmée." };
  const now = new Date();
  await db.messageBureauDestinataire.update({ where: { messageId_userId: { messageId, userId: user.id } }, data: { accuseLe: now, luLe: now } });
  await audit(user, "bureau.lecture_confirmee", messageId, { titre: ligne.message.titre });
  revalidatePath("/bureau");
  return { succes: "Merci, ta lecture est confirmée." };
}

/** Répondre à un message dont les réponses sont ouvertes (destinataire ou groupe Bureau). */
export async function repondreMessageBureau(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser("/bureau");
  if (!(await checkRateLimit("bureau_reponse_user", user.id))) return { erreur: "Beaucoup de réponses d'un coup : réessaie dans un moment." };
  const messageId = champ(fd, "messageId").slice(0, 64);
  const texte = champ(fd, "texte").trim();
  if (!texte) return { erreur: "Écris ta réponse.", erreurs: { texte: "Réponse vide." } };
  if (texte.length > REPONSE_BUREAU_MAX)
    return { erreur: `${REPONSE_BUREAU_MAX} caractères au plus.`, erreurs: { texte: `${REPONSE_BUREAU_MAX} caractères au plus.` } };
  const lisibles = await messagesLisibles(user);
  const m = lisibles.find((x) => x.id === messageId);
  if (!m || !m.peutRepondre) return { erreur: "Les réponses ne sont pas ouvertes sur ce message." };
  const reponse = await db.reponseBureau.create({ data: { messageId, auteurId: user.id, texte }, select: { id: true } });
  await audit(user, "bureau.reponse", messageId, { titre: m.titre, reponse: reponse.id, longueur: texte.length });
  await notifierReponseBureau(reponse.id);
  revalidatePath("/bureau");
  return { succes: "Réponse envoyée. Le bureau est prévenu." };
}

/** Effacer une réponse : la sienne, ou n'importe laquelle pour le groupe Bureau (modération). */
export async function supprimerReponseBureau(reponseId: string): Promise<FormState> {
  const user = await requireUser("/bureau");
  if (typeof reponseId !== "string" || reponseId.length > 64) return { erreur: "Réponse introuvable." };
  const r = await db.reponseBureau.findUnique({ where: { id: reponseId }, select: { id: true, auteurId: true, messageId: true, texte: true } });
  if (!r) return { erreur: "Réponse introuvable." };
  if (r.auteurId !== user.id && !can(user, "bureau.envoyer")) return { erreur: "Tu ne peux effacer que tes propres réponses." };
  await db.reponseBureau.delete({ where: { id: r.id } });
  await audit(user, "bureau.reponse_supprimee", r.messageId, { reponse: r.id, sienne: r.auteurId === user.id, extrait: r.texte.slice(0, 80) });
  revalidatePath("/bureau");
  return { succes: "Réponse effacée." };
}

export async function supprimerMessageBureau(messageId: string): Promise<FormState> {
  let user: CurrentUser;
  try {
    user = await assertPermission("bureau.envoyer");
  } catch (e) {
    return refus(e);
  }
  if (typeof messageId !== "string" || messageId.length > 64) return { erreur: "Message introuvable." };
  const m = await db.messageBureau.findUnique({
    where: { id: messageId },
    select: { id: true, titre: true, auteurId: true, documents: { select: { fichier: true, nom: true } }, _count: { select: { destinataires: true } } },
  });
  if (!m) return { erreur: "Message introuvable." };
  if (!peutSupprimerMessage(user, m.auteurId)) return { erreur: "Seul son auteur ou le bureau peut effacer ce message." };
  await db.messageBureau.delete({ where: { id: m.id } });
  await effacerFichiersOrphelins(m.documents);
  await audit(user, "bureau.message_supprime", m.id, { titre: m.titre, documents: m.documents.map((d) => d.nom), destinataires: m._count.destinataires });
  revalidatePath("/bureau");
  return { succes: "Message effacé." };
}

/**
 * **Les réglages du Bureau** (*Espace admin → Bureau*) : le lien du Drive, la conservation des
 * archives, ce que le formulaire coche d'office, et si les réponses des membres peuvent s'ouvrir.
 */
export async function enregistrerReglagesBureau(_prev: FormState, fd: FormData): Promise<FormState> {
  let user: CurrentUser;
  try {
    user = await assertPermission("settings.technical");
  } catch (e) {
    return refus(e);
  }
  const url = champ(fd, "lienDrive").trim();
  if (url !== "" && !lienDriveValide(url))
    return { erreur: "Colle une adresse qui commence par https://", erreurs: { lienDrive: "Adresse https:// attendue." } };
  const mois = Number(champ(fd, "conservationMois"));
  if (!(CONSERVATIONS_MOIS as readonly number[]).includes(mois)) return { erreur: "Choisis une durée de conservation dans la liste." };
  const reglages = {
    canauxDefaut: canauxRetenus(fd.getAll("canalDefaut"), "TOUS"),
    reponsesDefaut: caseCochee(fd, "reponsesDefaut"),
    accuseDefaut: caseCochee(fd, "accuseDefaut"),
    reponsesPermises: caseCochee(fd, "reponsesPermises"),
  };
  const limiteMo = Number(champ(fd, "limiteMo"));
  if (!(LIMITES_MO as readonly number[]).includes(limiteMo)) return { erreur: "Choisis une limite d'espace dans la liste." };
  await setLienDrive(url);
  const kdrive = await suivreLienDrive(url);
  await setConservationMois(mois);
  const suppressionAuto = caseCochee(fd, "suppressionAuto");
  await setSuppressionAuto(suppressionAuto);
  await setLimiteMo(limiteMo);
  await setReglagesBureau(reglages);
  await audit(user, "bureau.reglages", null, { lienDrive: url !== "", conservationMois: mois, suppressionAuto, limiteMo, ...reglages });
  revalidatePath("/bureau");
  revalidatePath("/admin/bureau");
  return { succes: `Réglages du Bureau enregistrés.${kdrive}` };
}

/**
 * Le lien du Drive du club a changé : le stockage le suit. Un autre kDrive → on y règle l'accès avec le
 * jeton enregistré ; un service non reconnu ou pas connecté → les nouveaux documents restent sur le
 * serveur. Rend une phrase à ajouter au message, ou rien.
 */
async function suivreLienDrive(lien: string): Promise<string> {
  if ((await getStockage()) !== "drive") return "";
  const service = serviceDuLien(lien);
  if (service === "kdrive") {
    const config = await getConfigKdrive();
    const lu = lireLienDossier(lien);
    if (config && lu && lu.driveId !== config.driveId) {
      const r = await reglerDepuisLien(config.jeton, lien, cheminParDefaut((await identite()).nomCourt));
      if (!r.ok) {
        await setStockage("serveur");
        return ` Le jeton enregistré n'ouvre pas ce kDrive (${r.raison}) : les documents restent sur le serveur.`;
      }
      await setConfigKdrive(r.config);
    }
  }
  if (!service || !(await estConnecte(service))) {
    await setStockage("serveur");
    return service
      ? ` ${NOMS_SERVICE[service]} n'est pas encore connecté : les documents restent sur le serveur (carte « Stockage des documents »).`
      : " Ce lien n'est ni un kDrive, ni Google Drive, ni OneDrive : les nouveaux documents restent sur le serveur.";
  }
  return ` Le stockage suit ce Drive (${NOMS_SERVICE[service]}).`;
}

/** À qui peut aller un document déposé seul (sans message) : les groupes, sans liste de personnes. */
const CIBLES_DOCUMENT_SEUL = ["TOUS", "INSTRUCTEURS", "BUREAU"] as const;

/**
 * **Déposer des documents** depuis l'onglet Documents (groupe Bureau), de deux façons :
 * - **sans message** (le défaut) : on choisit à qui ils vont et leur catégorie ; un porteur caché
 *   (`documentsSeuls`) les range — c'est lui qui dit qui les lit et quand ils s'archivent, avec les
 *   mêmes règles qu'un message, mais il n'apparaît jamais parmi les messages ni dans les non lus ;
 * - **joints à un message publié** : ils rejoignent ses destinataires.
 * Mêmes plafonds par envoi, même garde-fou d'espace que l'envoi. **Aucune notification** ; journal
 * `bureau.documents_ajoutes`.
 */
export async function deposerDocumentsBureau(_prev: FormState, fd: FormData): Promise<FormState> {
  let user: CurrentUser;
  try {
    user = await assertPermission("bureau.envoyer");
  } catch (e) {
    return refus(e);
  }
  const now = new Date();
  const messageId = champ(fd, "messageId");
  if (messageId.length > 64) return { erreur: "Message introuvable." };
  let existant: { id: string; titre: string; documents: { taille: number }[] } | null = null;
  if (messageId) {
    const m = await db.messageBureau.findUnique({
      where: { id: messageId },
      select: { id: true, titre: true, statut: true, documentsSeuls: true, documents: { select: { taille: true } } },
    });
    if (!m || m.statut !== "PUBLIE" || m.documentsSeuls) return { erreur: "Message introuvable.", erreurs: { messageId: "Choisis un message publié." } };
    existant = m;
  }
  const cible = champ(fd, "cible") || "TOUS";
  if (!existant && !(CIBLES_DOCUMENT_SEUL as readonly string[]).includes(cible)) return { erreur: "Choisis à qui vont ces documents." };
  const lus = await lireDocumentsDeposes(fd, existant?.documents ?? []);
  if ("erreur" in lus) return { erreur: lus.erreur };
  if (lus.documents.length === 0) return { erreur: "Choisis au moins un document.", erreurs: { documents: "Aucun fichier choisi." } };
  let destinataires: string[] = [];
  if (!existant) {
    destinataires = await destinatairesDe(cible as CibleMessage, "", [], now);
    if (destinataires.length === 0) return { erreur: "Personne à qui donner ces documents pour l'instant." };
  }
  const espace = await espaceDocuments();
  const refusPlace = refusEspace({ ...espace, ajout: lus.documents.reduce((n, d) => n + d.taille, 0) });
  if (refusPlace) return { erreur: refusPlace };
  let fichiers: string[];
  try {
    fichiers = await Promise.all(lus.documents.map((d) => enregistrerDocument(d.octets, d.extension)));
  } catch (e) {
    console.error("[bureau] enregistrement d'un document en échec", e);
    return { erreur: "L'enregistrement des documents a échoué. Réessaie." };
  }
  const docs = lus.documents.map((d, i) => ({ nom: d.nom, type: d.type, taille: d.taille, fichier: fichiers[i] }));
  const noms = lus.documents.map((d) => d.nom);
  let cibleId: string;
  let titre: string;
  if (existant) {
    await db.$transaction(docs.map((d) => db.documentBureau.create({ data: { ...d, messageId: existant.id } })));
    cibleId = existant.id;
    titre = existant.titre;
  } else {
    titre = noms.join(", ").slice(0, MESSAGE_BUREAU_TITRE_MAX);
    const porteur = await db.messageBureau.create({
      data: {
        auteurId: user.id,
        titre,
        cible,
        statut: "PUBLIE",
        publieLe: now,
        periodId: await periodeDEnvoi(now),
        categorie: lireCategorie(champ(fd, "categorie")),
        documentsSeuls: true,
        destinataires: { create: destinataires.map((userId) => ({ userId, ...(userId === user.id ? { luLe: now } : {}) })) },
        documents: { create: docs },
      },
      select: { id: true },
    });
    cibleId = porteur.id;
  }
  await audit(user, "bureau.documents_ajoutes", cibleId, { titre, seuls: !existant, cible: existant ? undefined : cible, documents: noms });
  void synchroniserDrive({ messageId: cibleId });
  revalidatePath("/bureau");
  revalidatePath("/bureau/fil");
  revalidatePath(`/bureau/message/${cibleId}`);
  const n = noms.length;
  const pluriel = n > 1 ? "s" : "";
  return {
    succes: existant
      ? `${n} document${pluriel} joint${pluriel} à « ${titre} ».`
      : `${n} document${pluriel} déposé${pluriel} pour : ${LIBELLES_CIBLE[cible as CibleMessage].toLowerCase()}.`,
  };
}

/**
 * **Où ranger les documents du Bureau** (*Espace admin → Bureau*) : le serveur, ou le **Drive du club**.
 * Un seul lien pour tout : celui du Drive du club (réglages, plus haut), qui dit le service — kDrive,
 * Google Drive, OneDrive. Le kDrive se connecte par un jeton d'API (vérifié, chiffré, jamais
 * réaffiché) ; Google Drive et OneDrive par une autorisation (`connecterDrive`). Sans service reconnu
 * ou connecté, les documents restent sur le serveur. Rien n'est jamais effacé du Drive. Exige un code
 * récent : ce réglage ouvre le Drive du club.
 */
export async function enregistrerStockageBureau(_prev: FormState, fd: FormData): Promise<FormState> {
  let user: CurrentUser;
  try {
    user = await assertPermission("settings.technical");
  } catch (e) {
    return refus(e);
  }
  await exigerReauth(user, "/admin/bureau");
  const stockage = champ(fd, "stockage") === "drive" ? "drive" : "serveur";
  const jetonSaisi = champ(fd, "jeton").trim();
  if (jetonSaisi.length > 400) return { erreur: "Ce jeton est trop long pour en être un." };
  const lienDrive = await getLienDrive();
  const service = serviceDuLien(lienDrive);
  if (stockage === "drive" && !service) {
    return {
      erreur:
        "Le lien du Drive du club (dans « Réglages ») ne mène ni à un kDrive, ni à Google Drive, ni à OneDrive : les documents restent sur le serveur.",
    };
  }
  // Le kDrive : un nouveau jeton, ou un lien qui mène désormais à un autre kDrive — on (re)vérifie.
  if (service === "kdrive") {
    const actuel = await getConfigKdrive();
    const lu = lireLienDossier(lienDrive);
    if (lu && (jetonSaisi || (actuel && actuel.driveId !== lu.driveId))) {
      const jeton = jetonSaisi || actuel?.jeton || "";
      const r = await reglerDepuisLien(jeton, lienDrive, cheminParDefaut((await identite()).nomCourt));
      if (!r.ok) return { erreur: `Accès au kDrive refusé : ${r.raison}.` };
      await setConfigKdrive(r.config);
    }
  }
  if (stockage === "drive" && service && !(await estConnecte(service))) {
    return {
      erreur:
        service === "kdrive"
          ? "Colle le jeton d'accès Infomaniak pour ranger les documents sur le kDrive."
          : `Connecte d'abord ${NOMS_SERVICE[service]} (bouton « Connecter » ci-dessous) : les documents restent sur le serveur en attendant.`,
    };
  }
  await setStockage(stockage);
  await audit(user, "bureau.stockage", null, { stockage, service, jetonChange: Boolean(jetonSaisi) });
  if (stockage === "drive") void synchroniserDrive({ max: 50 });
  revalidatePath("/admin/bureau");
  return {
    succes:
      stockage === "drive" && service
        ? `Les documents du Bureau vont sur ${NOMS_SERVICE[service]} (« ${cheminParDefaut((await identite()).nomCourt).join("/")} »). Ceux déjà sur le serveur y partent peu à peu.`
        : "Les documents du Bureau restent sur le serveur.",
  };
}

/**
 * **Connecter Google Drive ou OneDrive** : enregistre l'identifiant et le secret de l'application que le
 * club a déclarée chez le service (chiffrés ; le secret laissé vide garde l'ancien), puis ouvre la page
 * d'autorisation du service. Exige un code récent.
 */
export async function connecterDrive(_prev: FormState, fd: FormData): Promise<FormState> {
  let user: CurrentUser;
  try {
    user = await assertPermission("settings.technical");
  } catch (e) {
    return refus(e);
  }
  await exigerReauth(user, "/admin/bureau");
  const service = champ(fd, "service");
  if (service !== "google" && service !== "onedrive") return { erreur: "Service inconnu." };
  const clientId = champ(fd, "clientId").trim();
  const secretSaisi = champ(fd, "clientSecret").trim();
  if (clientId.length > 300 || secretSaisi.length > 300) return { erreur: "Identifiant ou secret trop long." };
  const actuel = await getConfigOAuth(service);
  const id = clientId || actuel?.clientId || "";
  const secret = secretSaisi || (actuel && id === actuel.clientId ? actuel.clientSecret : "");
  if (!id || !secret) return { erreur: "Colle l'identifiant (Client ID) et le secret (Client secret) de l'application déclarée." };
  const memes = actuel && actuel.clientId === id && actuel.clientSecret === secret;
  await setConfigOAuth(service, memes ? actuel : { clientId: id, clientSecret: secret, refreshToken: "", accessToken: "", expireLe: 0 });
  await audit(user, "bureau.drive_connexion_demandee", null, { service });
  redirect(urlAutorisation(service, id, etatOAuth(service, user.id)));
}

/**
 * **Terminer la connexion** (appui sur la page de retour du service) : le code reçu s'échange contre les
 * jetons, rangés chiffrés. L'état signé doit avoir été émis pour ce compte et ce service, il y a moins de
 * quinze minutes.
 */
export async function terminerConnexionDrive(_prev: FormState, fd: FormData): Promise<FormState> {
  let user: CurrentUser;
  try {
    user = await assertPermission("settings.technical");
  } catch (e) {
    return refus(e);
  }
  const service = champ(fd, "service");
  if (service !== "google" && service !== "onedrive") return { erreur: "Service inconnu." };
  const code = champ(fd, "code");
  if (!code || code.length > 4000 || !lireEtatOAuth(champ(fd, "state"), service, user.id)) {
    return { erreur: "Cette autorisation n'est plus valable : recommence depuis Espace admin → Bureau." };
  }
  try {
    await terminerConnexion(service, code);
  } catch (e) {
    return { erreur: e instanceof ErreurDrive ? e.message : "La connexion n'a pas abouti. Recommence." };
  }
  await audit(user, "bureau.drive_connecte", null, { service });
  revalidatePath("/admin/bureau");
  redirect("/admin/bureau?drive=connecte#stockage");
}
