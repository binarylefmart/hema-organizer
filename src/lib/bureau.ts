import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, rm, stat, statfs, utimes, writeFile } from "node:fs/promises";
import path from "node:path";
import { filtrerAccesActif } from "./acces-actif";
import { dossierAffiches } from "./affiches";
import type { CurrentUser } from "./auth/current-user";
import {
  CANAUX_BUREAU,
  lireAbsenceJours,
  lireCanaux,
  lireCategorie,
  LIBELLES_CATEGORIE,
  NOM_FICHIER_DOCUMENT,
  phraseCible,
  type CanalBureau,
  type CategorieMessage,
  type CibleMessage,
  type StatutMessage,
} from "./bureau-documents";
import { notifierMessageBureau, prevenirEspaceBureau, prevenirSuppressionBureau, type BilanMessage, type MessageAEffacer } from "./notifications/bureau";
import { etatsCanaux, raisonCanalIndisponible } from "./notifications/canaux";
import { getPreferencesNotifications, LIBELLES_CANAUX, notificationActiveDans } from "./notifications/preferences";
import {
  effacementDe,
  etatDocument,
  etatMessage,
  jalonSuppression,
  lireConservation,
  lireLimiteMo,
  palierEspace,
  DISQUE_MINIMUM_OCTETS,
  periodeDuJour,
  type EtatArchive,
  type PeriodeMessage,
} from "./bureau-archives";
import { addDays, formatDateLongue, formatHorodatage, todayIso } from "./dates";
import { audit } from "./audit";
import { db } from "./db";
import { can, personnesDuClub } from "./permissions";
import { CLES, getSetting, setSetting } from "./settings";
import { ErreurDrive, fournisseurActif, fournisseurDe, getStockage } from "./drive";
import { SERVICES_DRIVE, type ServiceDrive } from "./drive-regles";
import { CACHE_KDRIVE_JOURS, cheminDocuments, REPRISE_KDRIVE_MINUTES } from "./drive-regles";

/**
 * **Le Bureau** (`/bureau`) : messages et documents que le **groupe Bureau** de l'association
 * transmet au club. Partie serveur : stockage des fichiers, destinataires, lectures, lien du Drive.
 *
 * Qui lit quoi :
 * - le groupe Bureau (`bureau.envoyer`, `User.estBureau`) voit **tous** les messages — c'est son
 *   espace de travail commun, et c'est ce qui évite d'envoyer deux fois la même chose ;
 * - tous les autres — administrateurs et instructeurs compris — comme les membres :
 * - un membre ne voit **que** les messages dont il est destinataire, en lecture seule, et ne
 *   télécharge que leurs documents.
 */

/* ───────────────────────────── Lien du Drive ───────────────────────────── */

export const CLE_LIEN_DRIVE = CLES.lienDrive;

/** Une adresse https, et rien d'autre : elle finit en `href` d'un bouton montré à le groupe Bureau. */
export function lienDriveValide(url: string): boolean {
  if (url.length > 500) return false;
  try {
    const u = new URL(url);
    return u.protocol === "https:" && u.hostname.includes(".");
  } catch {
    return false;
  }
}

/** Le lien du Drive du club, ou "" tant que le bureau ne l'a pas réglé (*Club → Drive du club*). */
export async function getLienDrive(): Promise<string> {
  const v = (await getSetting(CLE_LIEN_DRIVE))?.trim() ?? "";
  return lienDriveValide(v) ? v : "";
}

export async function setLienDrive(url: string): Promise<void> {
  await setSetting(CLE_LIEN_DRIVE, url.trim() === "" ? null : url.trim());
}

/* ───────────────────────────── Réglages de l'espace ───────────────────────────── */

/**
 * **Les réglages du Bureau** (*Espace admin → Bureau*) : ce que le formulaire coche d'office, et si
 * les réponses des membres peuvent s'ouvrir. Tant que rien n'est enregistré : tous les canaux
 * disponibles cochés, aucune option cochée, réponses permises — le comportement d'avant ces réglages.
 */
export type ReglagesBureau = {
  lienDrive: string;
  conservationMois: number;
  /** Effacement automatique des archives au bout de la conservation (vrai tant que rien n'est enregistré) */
  suppressionAuto: boolean;
  /** Canaux cochés d'office dans le formulaire (parmi ceux qui sont disponibles) */
  canauxDefaut: CanalBureau[];
  reponsesDefaut: boolean;
  accuseDefaut: boolean;
  /** Faux : l'option « Autoriser les réponses » disparaît du formulaire et le serveur la refuse */
  reponsesPermises: boolean;
};

export function lireOptionsDefaut(v: string | null): { reponses: boolean; accuse: boolean } {
  const liste = (v ?? "").split(",");
  return { reponses: liste.includes("reponses"), accuse: liste.includes("accuse") };
}

export async function getReglagesBureau(): Promise<ReglagesBureau> {
  const [lienDrive, conservationMois, suppressionAuto, canaux, options, reponses] = await Promise.all([
    getLienDrive(),
    getConservationMois(),
    getSuppressionAuto(),
    getSetting(CLES.bureauCanauxDefaut),
    getSetting(CLES.bureauOptionsDefaut),
    getSetting(CLES.bureauReponsesPermises),
  ]);
  const o = lireOptionsDefaut(options);
  return {
    lienDrive,
    conservationMois,
    suppressionAuto,
    canauxDefaut: canaux === null ? [...CANAUX_BUREAU] : lireCanaux(canaux),
    reponsesDefaut: o.reponses,
    accuseDefaut: o.accuse,
    reponsesPermises: reponses !== "0",
  };
}

export async function setReglagesBureau(r: Omit<ReglagesBureau, "lienDrive" | "conservationMois" | "suppressionAuto">): Promise<void> {
  await Promise.all([
    setSetting(CLES.bureauCanauxDefaut, r.canauxDefaut.join(",")),
    setSetting(CLES.bureauOptionsDefaut, [r.reponsesDefaut && "reponses", r.accuseDefaut && "accuse"].filter(Boolean).join(",")),
    setSetting(CLES.bureauReponsesPermises, r.reponsesPermises ? "1" : "0"),
  ]);
}

/** L'état des lieux de l'espace, pour la page d'administration. */
export async function etatBureau() {
  const [groupe, parStatut, documents] = await Promise.all([
    db.user.findMany({
      where: { estBureau: true, service: false },
      select: { id: true, prenom: true, nom: true, actif: true },
      orderBy: [{ prenom: "asc" }, { nom: "asc" }],
    }),
    db.messageBureau.groupBy({ by: ["statut"], _count: { _all: true } }),
    db.documentBureau.aggregate({ _count: { _all: true }, _sum: { taille: true } }),
  ]);
  const compte = (statut: string) => parStatut.find((p) => p.statut === statut)?._count._all ?? 0;
  return {
    groupe,
    publies: compte("PUBLIE"),
    programmes: compte("PROGRAMME"),
    brouillons: compte("BROUILLON"),
    documents: documents._count._all,
    octets: documents._sum.taille ?? 0,
  };
}

/* ───────────────────────────── Archivage ───────────────────────────── */

/** Combien de mois un message archivé est gardé avant d'être effacé (*Club → Bureau*). */
export async function getConservationMois(): Promise<number> {
  return lireConservation(await getSetting(CLES.bureauConservation));
}

export async function setConservationMois(mois: number): Promise<void> {
  await setSetting(CLES.bureauConservation, String(lireConservation(String(mois))));
}

/**
 * **L'effacement automatique est une option** (*Espace admin → Bureau*) : cochée par
 * défaut. Décochée, les archives restent indéfiniment — ni effacement, ni rappel, ni date affichée ; le
 * garde-fou d'espace reste seul à veiller.
 */
export async function getSuppressionAuto(): Promise<boolean> {
  return (await getSetting(CLES.bureauSuppressionAuto)) !== "0";
}

export async function setSuppressionAuto(actif: boolean): Promise<void> {
  await setSetting(CLES.bureauSuppressionAuto, actif ? "1" : "0");
}

/** La conservation en vigueur : `null` quand rien ne s'efface (effacement automatique coupé). */
/**
 * La durée de conservation qui s'applique, ou `null` (rien n'est effacé). **Sur le Drive du club, rien
 * n'est jamais effacé** : les réglages d'effacement ne valent que pour le stockage sur le serveur.
 */
async function conservationEnVigueur(): Promise<number | null> {
  const [mois, auto, stockage] = await Promise.all([getConservationMois(), getSuppressionAuto(), getStockage()]);
  return auto && stockage === "serveur" ? mois : null;
}

/** La période d'un envoi fait aujourd'hui (`periodeDuJour`), ou `null` (hors période). */
export async function periodeDEnvoi(now = new Date()): Promise<string | null> {
  const periodes = await db.period.findMany({ select: { id: true, dateDebut: true, dateFin: true, statut: true } });
  return periodeDuJour(periodes, todayIso(now))?.id ?? null;
}

/** Les colonnes qui décident de l'état d'archivage d'un message et de ses documents. */
const COLONNES_ETAT = {
  createdAt: true,
  publieLe: true,
  epingle: true,
  archiveManuel: true,
  archiveManuelLe: true,
  periode: { select: { id: true, nom: true, dateDebut: true, dateFin: true, statut: true } },
} as const;

type LigneEtat = {
  createdAt: Date;
  publieLe: Date | null;
  epingle: boolean;
  archiveManuel: boolean | null;
  archiveManuelLe: Date | null;
  periode: PeriodeMessage;
};

/** L'état d'archivage d'un message lu en base (`etatMessage`, la règle unique). */
export function etatDe(m: LigneEtat, jour: string): EtatArchive {
  return etatMessage(
    {
      envoyeLe: todayIso(m.publieLe ?? m.createdAt),
      periode: m.periode,
      epingle: m.epingle,
      archiveManuel: m.archiveManuel,
      archiveManuelLe: m.archiveManuelLe ? todayIso(m.archiveManuelLe) : null,
    },
    jour,
  );
}

/** L'état d'un document, à partir de celui de son message (`etatDocument`). */
export function etatDocDe(message: EtatArchive, d: { archiveManuel: boolean | null; archiveLe: Date | null }, jour: string): EtatArchive {
  return etatDocument(message, { archiveManuel: d.archiveManuel, archiveLe: d.archiveLe ? todayIso(d.archiveLe) : null }, jour);
}

/**
 * **Entretien de 7 h** : efface ce qui est archivé depuis plus longtemps que la conservation réglée
 * (deux ans par défaut), fichiers compris. Un message part avec ses documents — **sauf** s'il en garde
 * un « en cours » à la main : le message reste alors, et seuls ses documents arrivés à échéance partent.
 * Un document archivé seul part à sa propre échéance. Rend le nombre d'éléments effacés.
 */
export async function purgerMessagesArchives(now = new Date()): Promise<number> {
  // Effacement coupé, ou documents sur le Drive du club (rien n'y est jamais effacé) : rien à faire.
  if ((await conservationEnVigueur()) === null) return 0;
  const [mois, messages] = await Promise.all([
    getConservationMois(),
    db.messageBureau.findMany({
      where: { statut: "PUBLIE" },
      select: { id: true, ...COLONNES_ETAT, documents: { select: { id: true, fichier: true, distantId: true, archiveManuel: true, archiveLe: true } } },
    }),
  ]);
  const jour = todayIso(now);
  const echu = (e: EtatArchive) => {
    const d = effacementDe(e, mois);
    return d !== null && d <= jour;
  };
  const messagesEchus: string[] = [];
  const docsEchus: { id: string; fichier: string; distantId: string | null }[] = [];
  const fichiersDesMessages: { fichier: string; distantId: string | null }[] = [];
  for (const m of messages) {
    const etat = etatDe(m, jour);
    const etatsDocs = m.documents.map((d) => ({ d, e: etatDocDe(etat, d, jour) }));
    if (echu(etat) && etatsDocs.every(({ e }) => e.archive)) {
      messagesEchus.push(m.id);
      fichiersDesMessages.push(...m.documents);
      continue;
    }
    for (const { d, e } of etatsDocs) if (echu(e)) docsEchus.push(d);
  }
  if (messagesEchus.length > 0) await db.messageBureau.deleteMany({ where: { id: { in: messagesEchus } } });
  if (docsEchus.length > 0) await db.documentBureau.deleteMany({ where: { id: { in: docsEchus.map((d) => d.id) } } });
  await effacerFichiersOrphelins([...fichiersDesMessages, ...docsEchus]);
  return messagesEchus.length + docsEchus.length;
}

/**
 * **Entretien de 7 h** : prévient le groupe Bureau de ce qui sera effacé (`JALONS_SUPPRESSION` : un
 * mois, deux semaines, une semaine, la veille), avec le lien du Drive. Un document dissocié de son
 * message (archivé seul) est annoncé à part, à sa propre échéance. Rend le nombre d'emails partis.
 */
export async function alerterSuppressionsProchaines(now = new Date()): Promise<number> {
  // Effacement coupé, ou documents sur le Drive du club (rien n'y est jamais effacé) : rien à faire.
  if ((await conservationEnVigueur()) === null) return 0;
  const [mois, lienDrive, messages] = await Promise.all([
    getConservationMois(),
    getLienDrive(),
    db.messageBureau.findMany({
      where: { statut: "PUBLIE" },
      select: { id: true, titre: true, ...COLONNES_ETAT, documents: { select: { id: true, nom: true, archiveManuel: true, archiveLe: true } } },
    }),
  ]);
  const jour = todayIso(now);
  const parJalon = new Map<number, MessageAEffacer[]>();
  const ajouter = (effaceLe: string | null, entree: Omit<MessageAEffacer, "effaceLe">) => {
    if (!effaceLe) return;
    const jalon = jalonSuppression(effaceLe, jour);
    if (jalon === null) return;
    if (!parJalon.has(jalon)) parJalon.set(jalon, []);
    parJalon.get(jalon)!.push({ ...entree, effaceLe });
  };
  for (const m of messages) {
    const etat = etatDe(m, jour);
    const effaceMessage = effacementDe(etat, mois);
    ajouter(effaceMessage, { id: m.id, titre: m.titre, documents: m.documents.filter((d) => etatDocDe(etat, d, jour).archive).length });
    for (const d of m.documents) {
      const effaceDoc = effacementDe(etatDocDe(etat, d, jour), mois);
      if (effaceDoc && effaceDoc !== effaceMessage) ajouter(effaceDoc, { id: `doc-${d.id}`, titre: `📎 ${d.nom} (pièce jointe de « ${m.titre} »)`, documents: 0 });
    }
  }
  let emails = 0;
  for (const [jalon, liste] of parJalon) {
    const bilan = await prevenirSuppressionBureau(liste, jalon, lienDrive, (iso) => formatDateLongue(iso).toLowerCase(), now);
    emails += bilan.emails;
  }
  return emails;
}

/* ───────────────────────────── Espace ───────────────────────────── */

export async function getLimiteMo(): Promise<number> {
  return lireLimiteMo(await getSetting(CLES.bureauLimiteMo));
}

export async function setLimiteMo(mo: number): Promise<void> {
  await setSetting(CLES.bureauLimiteMo, String(lireLimiteMo(String(mo))));
}

/**
 * **L'espace des documents** : ce qu'ils pèsent (somme des tailles en base), la limite réglée, et la
 * place libre sur le disque du serveur (`null` si le système ne sait pas la dire).
 */
export async function espaceDocuments(): Promise<{ utilise: number; limiteMo: number; libreDisque: number | null; surDrive: boolean }> {
  // Un document rangé sur le Drive ne pèse plus sur le serveur (sa copie de passage s'efface seule) ;
  // et sur le Drive, la limite d'espace du serveur ne s'applique plus (seul le disque libre veille).
  const [agg, limiteReglee, stockage] = await Promise.all([db.documentBureau.aggregate({ _sum: { taille: true }, where: { distantId: null } }), getLimiteMo(), getStockage()]);
  const surDrive = stockage === "drive";
  const limiteMo = surDrive ? 1_000_000 : limiteReglee;
  let libreDisque: number | null = null;
  try {
    const dossier = dossierDocuments();
    await mkdir(dossier, { recursive: true, mode: 0o750 });
    const st = await statfs(dossier);
    libreDisque = Number(st.bavail) * Number(st.bsize);
  } catch {
    libreDisque = null;
  }
  return { utilise: agg._sum.taille ?? 0, limiteMo, libreDisque, surDrive };
}

/**
 * **Entretien de 7 h** : prévient le groupe Bureau quand les documents atteignent 80 % puis 95 % de la
 * limite, ou quand le disque du serveur passe sous 1 Go libre. Une alerte par palier et par mois au plus.
 * Rien n'est effacé pour faire de la place : c'est au bureau de décider.
 */
export async function alerterEspaceBureau(now = new Date()): Promise<number> {
  const { utilise, limiteMo, libreDisque } = await espaceDocuments();
  const palier = palierEspace(utilise, limiteMo);
  const disqueBas = libreDisque !== null && libreDisque < DISQUE_MINIMUM_OCTETS;
  if (palier === null && !disqueBas) return 0;
  const bilan = await prevenirEspaceBureau({ utilise, limiteMo, palier, disqueBas, libreDisque, mois: todayIso(now).slice(0, 7) }, now);
  return bilan.emails;
}

/* ───────────────────────────── Fichiers ───────────────────────────── */

/**
 * À côté des affiches, donc à côté de la base : même volume persistant (`/data`), aucune variable
 * de plus dans la stack.
 */
export function dossierDocuments(): string {
  return path.resolve(path.dirname(dossierAffiches()), "documents");
}

/** Range un document (adressé par son contenu) et rend son nom de fichier. */
export async function enregistrerDocument(octets: Uint8Array, extension: string): Promise<string> {
  const nom = `${createHash("sha256").update(octets).digest("hex")}.${extension}`;
  if (!NOM_FICHIER_DOCUMENT.test(nom)) throw new Error("Extension de document inconnue");
  const dossier = dossierDocuments();
  await mkdir(dossier, { recursive: true, mode: 0o750 });
  const complet = path.join(dossier, nom);
  try {
    await writeFile(complet, octets, { flag: "wx", mode: 0o640 });
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
    const maintenant = new Date();
    await utimes(complet, maintenant, maintenant).catch(() => undefined);
  }
  return nom;
}

/**
 * **Lire un document du Bureau**, où qu'il soit : la copie du serveur d'abord (son heure est rafraîchie,
 * c'est elle que la purge regarde), sinon le Drive qui le porte — d'où il est rapatrié et gardé un mois.
 */
export async function lireDocumentBureau(doc: { fichier: string; distantId: string | null; distantFournisseur?: string | null }): Promise<Buffer | null> {
  const local = await lireDocument(doc.fichier);
  if (local) {
    const maintenant = new Date();
    if (doc.distantId !== null) await utimes(path.join(dossierDocuments(), doc.fichier), maintenant, maintenant).catch(() => undefined);
    return local;
  }
  if (doc.distantId === null || !NOM_FICHIER_DOCUMENT.test(doc.fichier)) return null;
  const service = serviceConnu(doc.distantFournisseur);
  const f = service ? await fournisseurDe(service) : null;
  if (!f) return null;
  try {
    const octets = await f.telecharger(doc.distantId);
    const dossier = dossierDocuments();
    await mkdir(dossier, { recursive: true, mode: 0o750 });
    await writeFile(path.join(dossier, doc.fichier), octets, { mode: 0o640 }).catch(() => undefined);
    return Buffer.from(octets);
  } catch (e) {
    console.error("[bureau] document introuvable sur le Drive", service, e instanceof ErreurDrive ? e.message : "");
    return null;
  }
}

const serviceConnu = (v: string | null | undefined): ServiceDrive | null => ((SERVICES_DRIVE as readonly string[]).includes(v ?? "") ? (v as ServiceDrive) : null);

/**
 * **Synchroniser le Drive du club avec l'application** (le Bureau a choisi le Drive : kDrive, Google
 * Drive ou OneDrive, selon le lien du Drive du club) : tout document d'un message publié y est rangé —
 * à l'envoi, puis toutes les quinze minutes pour les envois en échec et les documents d'avant —, et
 * **déplacé** quand son rangement change (le message reçoit sa période, son titre ou sa catégorie est
 * corrigé). Rangement : catégorie / année / période / message. Si le club change de Drive, les documents
 * y sont recopiés (depuis la copie du serveur, ou rapatriés de l'ancien Drive).
 *
 * **Les suppressions ne se synchronisent pas**, dans aucun sens : effacer dans l'application ne touche
 * pas au Drive (c'est l'archive du club), et un fichier effacé sur le Drive n'est pas renvoyé. Un essai
 * par document et par quart d'heure au plus. Ne lève jamais ; rend le nombre de documents rangés ou déplacés.
 */
export async function synchroniserDrive(options: { messageId?: string; max?: number } = {}, now = new Date()): Promise<number> {
  try {
    const f = await fournisseurActif();
    if (!f) return 0;
    const reprise = { OR: [{ distantEssaiLe: null }, { distantEssaiLe: { lt: new Date(now.getTime() - REPRISE_KDRIVE_MINUTES * 60_000) } }] };
    const docs = await db.documentBureau.findMany({
      // Les documents des messages publiés (un brouillon n'est pas encore une pièce du club).
      where: { message: { statut: "PUBLIE" }, ...(options.messageId ? { messageId: options.messageId } : reprise) },
      select: {
        id: true,
        nom: true,
        fichier: true,
        distantId: true,
        distantFournisseur: true,
        distantChemin: true,
        message: { select: { titre: true, publieLe: true, createdAt: true, documentsSeuls: true, categorie: true, periode: { select: { nom: true, dateDebut: true } } } },
      },
      orderBy: { createdAt: "asc" },
      take: options.messageId ? 50 : 2000,
    });
    const max = options.max ?? 20;
    let faits = 0;
    for (const d of docs) {
      if (faits >= max) break;
      const m = d.message;
      const chemin = cheminDocuments({
        titre: m.titre,
        jour: todayIso(m.publieLe ?? m.createdAt),
        documentsSeuls: m.documentsSeuls,
        periode: m.periode,
        categorie: LIBELLES_CATEGORIE[lireCategorie(m.categorie)],
      });
      const surCeDrive = d.distantId !== null && d.distantFournisseur === f.service;
      if (surCeDrive && d.distantChemin === chemin) continue;
      try {
        if (!surCeDrive) {
          // Pas encore sur ce Drive : la copie du serveur, sinon celle de l'ancien Drive.
          const octets = (await lireDocumentBureau(d)) ?? null;
          if (!octets) continue;
          const distantId = await f.televerser(chemin, d.nom, new Uint8Array(octets));
          await db.documentBureau.update({ where: { id: d.id }, data: { distantId, distantFournisseur: f.service, distantChemin: chemin, distantEssaiLe: now } });
        } else {
          await f.deplacer(d.distantId as string, chemin);
          await db.documentBureau.update({ where: { id: d.id }, data: { distantChemin: chemin, distantEssaiLe: now } });
        }
        faits++;
      } catch (e) {
        // Effacé sur le Drive : on n'y renvoie rien (les suppressions ne se synchronisent pas).
        const efface = e instanceof ErreurDrive && e.statut === 404 && surCeDrive;
        console.error("[bureau] synchronisation d'un document avec le Drive", d.id, efface ? "effacé sur le Drive : laissé tel quel" : e instanceof ErreurDrive ? e.message : "");
        await db.documentBureau.update({ where: { id: d.id }, data: { distantEssaiLe: now, ...(efface ? { distantChemin: chemin } : {}) } }).catch(() => undefined);
      }
    }
    return faits;
  } catch (e) {
    console.error("[bureau] synchronisation du Drive : échec non bloquant", e);
    return 0;
  }
}

/**
 * **Entretien** : efface du serveur les copies de passage des documents rangés sur le Drive, après
 * {@link CACHE_KDRIVE_JOURS} jours sans consultation. Un fichier qu'un document attend encore d'envoyer
 * (ou d'avant le kDrive) n'est jamais touché. Ne lève jamais.
 */
export async function purgerCacheDrive(now = new Date()): Promise<number> {
  let effaces = 0;
  try {
    const dossier = dossierDocuments();
    const fichiers = await readdir(dossier).catch(() => [] as string[]);
    const limite = now.getTime() - CACHE_KDRIVE_JOURS * 24 * 3600 * 1000;
    for (const fichier of fichiers) {
      if (!NOM_FICHIER_DOCUMENT.test(fichier)) continue;
      const st = await stat(path.join(dossier, fichier)).catch(() => null);
      if (!st || st.mtime.getTime() > limite) continue;
      const [tous, horsDrive] = await Promise.all([db.documentBureau.count({ where: { fichier } }), db.documentBureau.count({ where: { fichier, distantId: null } })]);
      if (tous === 0 || horsDrive > 0) continue;
      await rm(path.join(dossier, fichier), { force: true });
      effaces++;
    }
  } catch (e) {
    console.error("[bureau] purge des copies du Drive : échec non bloquant", e);
  }
  return effaces;
}

/** Lit un document par son nom de fichier (validé avant tout accès au disque). */
export async function lireDocument(fichier: string): Promise<Buffer | null> {
  if (!NOM_FICHIER_DOCUMENT.test(fichier)) return null;
  try {
    return await readFile(path.join(dossierDocuments(), fichier));
  } catch {
    return null;
  }
}

/**
 * Efface du disque les fichiers que plus aucun document ne référence (le même contenu peut être
 * joint à deux messages : on ne l'efface qu'au dernier). **Le Drive n'est jamais touché** : les
 * documents qui y sont rangés y restent, c'est l'archive du club. Ne lève jamais.
 */
export async function effacerFichiersOrphelins(docs: readonly { fichier: string }[]): Promise<void> {
  for (const fichier of new Set(docs.map((d) => d.fichier))) {
    try {
      if (!NOM_FICHIER_DOCUMENT.test(fichier)) continue;
      if ((await db.documentBureau.count({ where: { fichier } })) > 0) continue;
      await rm(path.join(dossierDocuments(), fichier), { force: true });
    } catch (e) {
      console.error("[bureau] fichier non effacé", fichier, e);
    }
  }
}

/* ───────────────────────────── Destinataires ───────────────────────────── */

export type PersonneBureau = { id: string; prenom: string; nom: string; role: string; estAdmin: boolean; estBureau?: boolean };

/**
 * Les personnes à qui l'on peut écrire : comptes actifs du club (jamais le compte du portail) qui
 * ont un accès vivant — on n'écrit pas à qui ne peut pas entrer lire.
 */
export async function personnesJoignables(now = new Date()): Promise<PersonneBureau[]> {
  const gens = await db.user.findMany({
    where: { actif: true, service: false },
    select: { id: true, prenom: true, nom: true, role: true, estAdmin: true, estBureau: true, service: true },
    orderBy: [{ prenom: "asc" }, { nom: "asc" }],
  });
  const vivants = await filtrerAccesActif(personnesDuClub(gens), now);
  return vivants.map(({ id, prenom, nom, role, estAdmin, estBureau }) => ({ id, prenom, nom, role, estAdmin, estBureau }));
}

/** Ce qu'il faut, en plus de la population joignable, pour les cibles « période » et « absents ». */
export type Groupes = { membresPeriode?: ReadonlySet<string>; absents?: ReadonlySet<string> };

/**
 * Qui reçoit, selon la cible choisie (fonction pure). Les identifiants d'un choix viennent du
 * navigateur : seuls ceux de la population joignable sont retenus. L'ordre est celui de la liste.
 */
export function resoudreDestinataires(cible: CibleMessage, joignables: readonly PersonneBureau[], choisis: readonly string[], groupes: Groupes = {}): string[] {
  if (cible === "TOUS") return joignables.map((p) => p.id);
  if (cible === "BUREAU") return joignables.filter((p) => p.estBureau).map((p) => p.id);
  if (cible === "INSTRUCTEURS") return joignables.filter((p) => p.role === "INSTRUCTEUR").map((p) => p.id);
  if (cible === "PERIODE") return joignables.filter((p) => groupes.membresPeriode?.has(p.id)).map((p) => p.id);
  if (cible === "ABSENTS") return joignables.filter((p) => groupes.absents?.has(p.id)).map((p) => p.id);
  const voulus = new Set(choisis);
  return joignables.filter((p) => voulus.has(p.id)).map((p) => p.id);
}

/** Les invités d'une période. */
export async function membresDePeriode(periodId: string): Promise<Set<string>> {
  const lignes = await db.periodMember.findMany({ where: { periodId }, select: { userId: true } });
  return new Set(lignes.map((l) => l.userId));
}

/**
 * « Pas venus depuis N jours » : les invités des périodes **actives** qui n'ont répondu « Présent » à
 * aucun des cours donnés (non annulés) pendant ces N derniers jours. Sans cours dans la fenêtre,
 * personne n'est absent — on ne relance pas tout le club parce qu'il y a eu des vacances.
 */
export async function absentsDepuis(jours: number, now = new Date()): Promise<Set<string>> {
  const aujourdHui = todayIso(now);
  const seances = await db.session.findMany({
    where: { annulee: false, date: { gte: addDays(aujourdHui, -jours), lt: aujourdHui }, period: { statut: "ACTIVE" } },
    select: { id: true, periodId: true },
  });
  if (seances.length === 0) return new Set();
  const periodes = [...new Set(seances.map((x) => x.periodId))];
  const [invites, presents] = await Promise.all([
    db.periodMember.findMany({ where: { periodId: { in: periodes } }, select: { userId: true } }),
    db.attendance.findMany({ where: { sessionId: { in: seances.map((x) => x.id) }, statut: "PRESENT" }, select: { userId: true } }),
  ]);
  const venus = new Set(presents.map((a) => a.userId));
  return new Set(invites.map((i) => i.userId).filter((id) => !venus.has(id)));
}

/** Les destinataires d'une cible, base comprise. */
export async function destinatairesDe(cible: CibleMessage, param: string, choisis: readonly string[], now = new Date()): Promise<string[]> {
  const joignables = await personnesJoignables(now);
  const groupes: Groupes = {};
  if (cible === "PERIODE" && param) groupes.membresPeriode = await membresDePeriode(param);
  if (cible === "ABSENTS") groupes.absents = await absentsDepuis(lireAbsenceJours(param), now);
  return resoudreDestinataires(cible, joignables, choisis, groupes);
}

/* ───────────────────────────── Publication ───────────────────────────── */

/**
 * **Publier** un brouillon ou un envoi programmé (et c'est aussi la fin d'un envoi immédiat) : les
 * destinataires sont **résolus à cet instant** — sauf un choix de personnes, gardé tel quel parmi
 * celles qu'on peut encore joindre —, la période est celle du jour, puis la notification part sur
 * les canaux cochés par l'auteur. Rend `null` si le message n'existe plus, n'est plus à publier,
 * ou n'a plus personne à qui partir (il reste alors en brouillon).
 */
export async function publierMessage(
  messageId: string,
  acteur: { id: string; email: string | null } | null,
  now = new Date(),
  options: { notifier?: boolean } = {},
): Promise<{ destinataires: number; bilan: BilanMessage | null } | null> {
  const m = await db.messageBureau.findUnique({
    where: { id: messageId },
    select: { id: true, titre: true, statut: true, cible: true, cibleParam: true, canaux: true, destinataires: { select: { userId: true } } },
  });
  if (!m || m.statut === "PUBLIE") return null;
  const cible = (m.cible as CibleMessage) ?? "TOUS";
  const ids = await destinatairesDe(
    cible,
    m.cibleParam,
    m.destinataires.map((d) => d.userId),
    now,
  );
  if (ids.length === 0) {
    if (m.statut === "PROGRAMME") await db.messageBureau.update({ where: { id: m.id }, data: { statut: "BROUILLON", programmeLe: null } });
    await audit(acteur, "bureau.publication_impossible", m.id, { titre: m.titre, raison: "aucun destinataire" });
    return null;
  }
  // Le passage à PUBLIE se fait sous condition : deux passages simultanés n'en publient qu'un.
  const pris = await db.messageBureau.updateMany({
    where: { id: m.id, statut: { not: "PUBLIE" } },
    data: { statut: "PUBLIE", publieLe: now, programmeLe: null, periodId: await periodeDEnvoi(now) },
  });
  if (pris.count === 0) return null;
  await db.$transaction([
    db.messageBureauDestinataire.deleteMany({ where: { messageId: m.id } }),
    db.messageBureauDestinataire.createMany({ data: ids.map((userId) => ({ messageId: m.id, userId })) }),
  ]);
  const canaux = lireCanaux(m.canaux);
  // Publié avec sa réunion : c'est la convocation qui prévient (un seul email, avec le jour et le lieu).
  const bilan = canaux.length > 0 && options.notifier !== false ? await notifierMessageBureau(m.id, canaux, now) : null;
  return { destinataires: ids.length, bilan };
}

/** Tâche de chaque minute : publie les envois programmés arrivés à échéance. Ne lève jamais. */
export async function publierMessagesProgrammes(now = new Date()): Promise<number> {
  try {
    const dus = await db.messageBureau.findMany({ where: { statut: "PROGRAMME", programmeLe: { lte: now } }, select: { id: true, titre: true } });
    let n = 0;
    for (const m of dus) {
      const r = await publierMessage(m.id, null, now);
      if (r) {
        n++;
        await audit(null, "bureau.message_publie", m.id, { titre: m.titre, programme: true, destinataires: r.destinataires });
      }
    }
    return n;
  } catch (e) {
    console.error("[bureau] publication des envois programmés : échec non bloquant", e);
    return 0;
  }
}

/* ───────────────────────────── Lectures ───────────────────────────── */

export type ReponseLue = { id: string; auteur: string; auteurId: string | null; texte: string; createdAt: Date; peutSupprimer: boolean };

export type MessageLu = {
  id: string;
  titre: string;
  corps: string;
  cible: CibleMessage;
  /** « à tout le monde (12) »… pour le groupe Bureau */
  phraseCible: string;
  statut: StatutMessage;
  /** Déposé sans message (onglet Documents) : jamais dans les listes de messages */
  documentsSeuls: boolean;
  categorie: CategorieMessage;
  epingle: boolean;
  reponsesOuvertes: boolean;
  accuseDemande: boolean;
  createdAt: Date;
  publieLe: Date | null;
  programmeLe: Date | null;
  modifieLe: Date | null;
  auteur: { id: string; prenom: string; nom: string } | null;
  nombreDestinataires: number;
  /**
   * `archive` : archivé (avec son message, ou seul à la main) ; `archiveManuel` : choix fait à la main
   * pour ce document (nul = suit son message) ; `effaceLe` : son effacement ("AAAA-MM-JJ", vide s'il
   * n'est pas archivé).
   */
  documents: { id: string; nom: string; type: string; taille: number; archive: boolean; archiveManuel: boolean | null; archiveLe: Date | null; effaceLe: string }[];
  reponses: ReponseLue[];
  /** L'auteur ou le bureau : modifier, épingler, publier, relancer, effacer */
  peutGerer: boolean;
  /** Peut écrire une réponse (destinataire ou groupe Bureau, réponses ouvertes, message publié non archivé) */
  peutRepondre: boolean;
  periode: PeriodeMessage;
  /** Jour d'envoi ("AAAA-MM-JJ"), ou de création pour un brouillon */
  envoyeLe: string;
  archive: boolean;
  effaceLe: string;
  /** Pour le groupe Bureau : combien l'ont lu, combien ont confirmé, et qui n'a pas encore confirmé */
  lectures: { lus: number; confirmes: number; nonConfirmes: string[] } | null;
  /** Pour le destinataire connecté : sa lecture et sa confirmation */
  moi: { luLe: Date | null; accuseLe: Date | null } | null;
  /** Les canaux cochés par l'auteur (pour le groupe Bureau : reprendre un brouillon, lire un envoi programmé) */
  canaux: CanalBureau[];
  cibleParam: string;
  /** Les personnes choisies (cible « choix »), pour le groupe Bureau et avant publication seulement */
  destinataireIds: string[];
  /** Les réglages de la réunion d'un brouillon (JSON), pour le groupe Bureau */
  reunionBrouillon: string;
  /** La réunion que ce message convoque, s'il y en a une */
  reunion: { id: string; date: string; heureDebut: string; heureFin: string; lieu: string; annulee: boolean } | null;
};

export const MESSAGES_BUREAU_MAX = 300;

/**
 * Les messages qu'une personne peut lire, du plus récent au plus ancien : pour un membre, les
 * messages **publiés** qui lui sont adressés ; pour le groupe Bureau, tout — brouillons et envois
 * programmés compris.
 */
export async function messagesLisibles(user: CurrentUser, now = new Date()): Promise<MessageLu[]> {
  const equipe = can(user, "bureau.envoyer");
  const jour = todayIso(now);
  const mois = await conservationEnVigueur();
  const messages = await db.messageBureau.findMany({
    where: equipe ? {} : { statut: "PUBLIE", destinataires: { some: { userId: user.id } } },
    orderBy: [{ publieLe: "desc" }, { createdAt: "desc" }],
    take: MESSAGES_BUREAU_MAX,
    select: {
      id: true,
      titre: true,
      corps: true,
      cible: true,
      cibleParam: true,
      canaux: true,
      statut: true,
      categorie: true,
      epingle: true,
      reponsesOuvertes: true,
      accuseDemande: true,
      createdAt: true,
      publieLe: true,
      programmeLe: true,
      modifieLe: true,
      archiveManuel: true,
      archiveManuelLe: true,
      documentsSeuls: true,
      reunionBrouillon: true,
      reunion: { select: { id: true, date: true, heureDebut: true, heureFin: true, lieu: true, annulee: true } },
      periode: { select: { id: true, nom: true, dateDebut: true, dateFin: true, statut: true } },
      auteur: { select: { id: true, prenom: true, nom: true } },
      documents: { select: { id: true, nom: true, type: true, taille: true, archiveLe: true, archiveManuel: true }, orderBy: { createdAt: "asc" } },
      reponses: {
        select: { id: true, texte: true, createdAt: true, auteurId: true, auteur: { select: { prenom: true, nom: true } } },
        orderBy: { createdAt: "asc" },
      },
      // Les noms et les lectures des autres ne quittent la base que pour le groupe Bureau.
      destinataires: {
        where: equipe ? {} : { userId: user.id },
        select: { userId: true, luLe: true, accuseLe: true, user: { select: { prenom: true, nom: true } } },
      },
    },
  });
  const nomsPeriodes = new Map((await db.period.findMany({ select: { id: true, nom: true } })).map((p) => [p.id, p.nom]));
  return messages.map((m) => {
    const cible = (m.cible as CibleMessage) ?? "TOUS";
    const statut = (m.statut as StatutMessage) ?? "PUBLIE";
    const envoye = todayIso(m.publieLe ?? m.createdAt);
    const etat = statut === "PUBLIE" ? etatDe(m, jour) : { archive: false, depuis: null };
    const archive = etat.archive;
    const peutGerer = peutGererMessage(user, m.auteur?.id ?? null);
    const estDestinataire = m.destinataires.some((d) => d.userId === user.id);
    const ligneMoi = m.destinataires.find((d) => d.userId === user.id);
    const nombre = equipe ? m.destinataires.length : 0;
    return {
      id: m.id,
      titre: m.titre,
      corps: m.corps,
      cible,
      phraseCible: equipe
        ? cible === "CHOIX"
          ? `à ${m.destinataires.map((d) => `${d.user.prenom} ${d.user.nom}`.trim()).join(", ")}`
          : phraseCibleMessage(cible, m.cibleParam, nomsPeriodes.get(m.cibleParam) ?? null, nombre, statut)
        : "",
      statut,
      categorie: lireCategorie(m.categorie),
      documentsSeuls: m.documentsSeuls,
      epingle: m.epingle,
      reponsesOuvertes: m.reponsesOuvertes,
      accuseDemande: m.accuseDemande,
      createdAt: m.createdAt,
      publieLe: m.publieLe,
      programmeLe: m.programmeLe,
      modifieLe: m.modifieLe,
      auteur: m.auteur,
      nombreDestinataires: nombre,
      documents: m.documents.map((d) => {
        const e = statut === "PUBLIE" ? etatDocDe(etat, d, jour) : { archive: false, depuis: null };
        return { ...d, archive: e.archive, effaceLe: mois === null ? "" : (effacementDe(e, mois) ?? "") };
      }),
      reponses: m.reponses.map((r) => ({
        id: r.id,
        auteur: r.auteur ? `${r.auteur.prenom} ${r.auteur.nom}`.trim() : "Compte effacé",
        auteurId: r.auteurId,
        texte: r.texte,
        createdAt: r.createdAt,
        peutSupprimer: equipe || r.auteurId === user.id,
      })),
      peutGerer,
      peutRepondre: statut === "PUBLIE" && m.reponsesOuvertes && !archive && (equipe || estDestinataire),
      periode: m.periode,
      envoyeLe: envoye,
      archive,
      archiveManuel: m.archiveManuel,
      effaceLe: mois === null ? "" : (effacementDe(etat, mois) ?? ""),
      lectures:
        equipe && statut === "PUBLIE"
          ? {
              lus: m.destinataires.filter((d) => d.luLe).length,
              confirmes: m.destinataires.filter((d) => d.accuseLe).length,
              nonConfirmes: m.accuseDemande ? m.destinataires.filter((d) => !d.accuseLe).map((d) => `${d.user.prenom} ${d.user.nom}`.trim()) : [],
            }
          : null,
      moi: ligneMoi ? { luLe: ligneMoi.luLe, accuseLe: ligneMoi.accuseLe } : null,
      canaux: equipe ? lireCanaux(m.canaux) : [],
      cibleParam: equipe ? m.cibleParam : "",
      destinataireIds: equipe && statut !== "PUBLIE" ? m.destinataires.map((d) => d.userId) : [],
      reunionBrouillon: equipe ? m.reunionBrouillon : "",
      reunion: m.reunion,
    };
  });
}

function phraseCibleMessage(cible: CibleMessage, param: string, nomPeriode: string | null, nombre: number, statut: StatutMessage): string {
  // Avant la publication, la liste n'est pas encore figée : on dit la cible, sans compte.
  if (statut !== "PUBLIE") {
    const sansNombre = phraseCible(cible, param, nomPeriode, 0).replace(/ \(0\)$/, "");
    return sansNombre;
  }
  return phraseCible(cible, param, nomPeriode, nombre);
}

/**
 * Gérer un message (modifier, épingler, publier, relancer, effacer) : **tout membre du groupe
 * Bureau** — c'est l'équipe qui tient la page, et un message de l'un se corrige par l'autre.
 * `auteurId` reste dans la signature : la règle a été « l'auteur ou l'administration », elle
 * pourrait le redevenir.
 */
export function peutGererMessage(user: Pick<CurrentUser, "id" | "estAdmin" | "estBureau" | "role" | "actif">, auteurId: string | null): boolean {
  void auteurId;
  return can(user, "bureau.envoyer");
}
/** Ancien nom, gardé pour les appelants : effacer est un geste de gestion. */
export const peutSupprimerMessage = peutGererMessage;

/** Combien de messages publiés attendent la lecture de cette personne (la bulle de l'en-tête). */
/**
 * **La bulle du parchemin** : les messages **en cours** que cette personne n'a pas encore ouverts —
 * épinglés compris tant qu'ils ne sont pas lus (Delta) ; pas les archivés (une période finie ne
 * réclame plus rien). La bulle compte exactement les points visibles sous « En cours » dans le volet.
 */
export async function nombreMessagesNonLus(userId: string, now = new Date()): Promise<number> {
  const lignes = await db.messageBureauDestinataire.findMany({
    where: { userId, luLe: null, message: { statut: "PUBLIE", documentsSeuls: false, NOT: { auteurId: userId } } },
    select: { message: { select: COLONNES_ETAT } },
  });
  const jour = todayIso(now);
  // Un épinglé n'est jamais archivé : il compte tant qu'il n'est pas lu.
  return lignes.filter((l) => !etatDe(l.message, jour).archive).length;
}

/**
 * Le document demandé, **si cette personne a le droit de le lire** : le groupe Bureau, ou un
 * destinataire d'un message publié. `null` sinon — sans dire si le document existe.
 */
export async function documentLisible(user: CurrentUser, documentId: string) {
  const doc = await db.documentBureau.findUnique({
    where: { id: documentId },
    select: { id: true, nom: true, type: true, taille: true, fichier: true, distantId: true, distantFournisseur: true, messageId: true, message: { select: { statut: true } } },
  });
  if (!doc) return null;
  if (can(user, "bureau.envoyer")) return doc;
  if (doc.message.statut !== "PUBLIE") return null;
  const destinataire = await db.messageBureauDestinataire.findUnique({
    where: { messageId_userId: { messageId: doc.messageId, userId: user.id } },
    select: { userId: true },
  });
  return destinataire ? doc : null;
}

/* ───────────────────────────── Canaux proposés à l'envoi ───────────────────────────── */

/**
 * Ce que le formulaire peut proposer de cocher : un canal est **disponible** s'il est configuré
 * (`etatsCanaux`) **et** si le club laisse partir « Message du Bureau » dessus (matrice de
 * *Notifications*). Sinon il est grisé, avec sa raison. Le serveur rejuge tout à l'envoi.
 */
export async function canauxProposes(): Promise<{ canal: CanalBureau; disponible: boolean; raison: string }[]> {
  const [etats, prefs] = await Promise.all([etatsCanaux(), getPreferencesNotifications()]);
  return CANAUX_BUREAU.map((canal) => {
    if (!etats[canal].operationnel) return { canal, disponible: false, raison: raisonCanalIndisponible(etats[canal]) };
    if (!notificationActiveDans(prefs, "message_bureau", canal)) {
      return { canal, disponible: false, raison: `Coupé par le club pour ce message (${LIBELLES_CANAUX[canal]} — Espace admin → Notifications).` };
    }
    return { canal, disponible: true, raison: "" };
  });
}

/**
 * **Exporter un message** (page HTML, ou archive avec ses documents) : le groupe Bureau, ou un
 * destinataire d'un message publié. `null` sinon, sans dire si le message existe.
 */
export async function messageExportable(user: CurrentUser, messageId: string) {
  const lisibles = await messagesLisibles(user);
  const m = lisibles.find((x) => x.id === messageId);
  if (!m) return null;
  if (m.statut !== "PUBLIE" && !can(user, "bureau.envoyer")) return null;
  const fichiers = await db.documentBureau.findMany({ where: { messageId }, select: { id: true, nom: true, fichier: true, distantId: true, distantFournisseur: true }, orderBy: { createdAt: "asc" } });
  return { message: m, fichiers };
}

/* ───────────────────────────── Aperçus (volet de l'en-tête, listes) ───────────────────────────── */

export type ApercuMessage = {
  id: string;
  titre: string;
  /** Le début du texte, sur une ligne */
  extrait: string;
  auteur: string;
  /** Date d'envoi, déjà écrite (« JJ/MM/AAAA à HH:MM ») */
  date: string;
  epingle: boolean;
  documents: number;
  /** Publié et pas encore ouvert par cette personne */
  nonLu: boolean;
  /** Sa période est finie (onglet « Archivés ») */
  archive: boolean;
};

export const EXTRAIT_APERCU = 140;

/** Un message lu → son aperçu (pour les listes de la page Bureau). */
export function versApercu(m: MessageLu, userId: string): ApercuMessage {
  const d = m.publieLe ?? m.createdAt;
  return {
    id: m.id,
    titre: m.titre,
    extrait: m.corps.replace(/\s+/g, " ").trim().slice(0, EXTRAIT_APERCU),
    auteur: m.auteur ? `${m.auteur.prenom} ${m.auteur.nom}`.trim() : "Compte effacé",
    date: formatHorodatage(d).replace(/:\d{2}$/, ""),
    epingle: m.epingle,
    documents: m.documents.length,
    nonLu: m.statut === "PUBLIE" && !m.archive && m.moi !== null && m.moi.luLe === null && m.auteur?.id !== userId,
    archive: m.archive,
  };
}

/**
 * **Le volet du parchemin** : les derniers messages publiés que cette personne peut lire (épinglés
 * d'abord), en aperçu, et le nombre de non lus. Une requête légère — l'en-tête est sur toutes les pages.
 */
export async function apercusEntete(user: CurrentUser, max = 30): Promise<{ apercus: ApercuMessage[]; nonLus: number }> {
  const equipe = can(user, "bureau.envoyer");
  const [messages, nonLus] = await Promise.all([
    db.messageBureau.findMany({
      where: { statut: "PUBLIE", documentsSeuls: false, ...(equipe ? {} : { destinataires: { some: { userId: user.id } } }) },
      orderBy: [{ epingle: "desc" }, { publieLe: "desc" }],
      take: max,
      select: {
        id: true,
        titre: true,
        corps: true,
        epingle: true,
        publieLe: true,
        createdAt: true,
        auteurId: true,
        auteur: { select: { prenom: true, nom: true } },
        archiveManuel: true,
        archiveManuelLe: true,
        periode: { select: { id: true, nom: true, dateDebut: true, dateFin: true, statut: true } },
        _count: { select: { documents: true } },
        destinataires: { where: { userId: user.id }, select: { luLe: true } },
      },
    }),
    nombreMessagesNonLus(user.id),
  ]);
  return {
    nonLus,
    apercus: messages.map((m) => ({
      id: m.id,
      titre: m.titre,
      extrait: m.corps.replace(/\s+/g, " ").trim().slice(0, EXTRAIT_APERCU),
      auteur: m.auteur ? `${m.auteur.prenom} ${m.auteur.nom}`.trim() : "Compte effacé",
      date: formatHorodatage(m.publieLe ?? m.createdAt).replace(/:\d{2}$/, ""),
      epingle: m.epingle,
      documents: m._count.documents,
      archive: etatDe(m, todayIso()).archive,
    })).map((a, i) => ({
      ...a,
      // Pas de point sur un archivé : la bulle ne le compte pas non plus. Un épinglé, si, tant qu'il n'est pas lu.
      nonLu: !a.archive && messages[i].destinataires.length > 0 && messages[i].destinataires[0].luLe === null && messages[i].auteurId !== user.id,
    })),
  };
}
