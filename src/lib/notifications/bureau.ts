import { filtrerAccesActif } from "@/lib/acces-actif";
import { CANAUX_BUREAU, type CanalBureau } from "@/lib/bureau-documents";
import { db } from "@/lib/db";
import { formatDateLongue, formatHoraire } from "@/lib/dates";
import { baseUrl } from "@/lib/env";
import { enqueueEmail } from "@/lib/email/mailer";
import type { EmailContenu } from "@/lib/email/templates/layout";
import { identite } from "@/lib/identite";
import { aUnEmail } from "@/lib/membres";
import { personnesDuClub } from "@/lib/permissions";
import { envoiPossible } from "./canaux";
import { COULEUR_BLEU, type DiscordEmbed } from "./discord";
import { clesDejaEnvoyees, journaliser, marquerEchec, notifierParPush, pushPossible } from "./journal";
import { destinataireRetenu, getPreferencesNotifications, type PreferencesNotifications } from "./preferences";
import type { ChargePush } from "./push";
import { publierSurSalon, publierSurTelegram } from "./salon";

/**
 * **Message du Bureau** (`/bureau`) : un instructeur ou le bureau envoie un message, avec ou sans
 * documents, à tout le club ou à des personnes choisies.
 *
 * Les mêmes garde-fous que l'annonce d'un événement (`notifications/evenements.ts`), dans le même
 * ordre :
 *
 * 1. `envoiPossible("message_bureau", canal)` — la matrice du club et l'état réel du canal : un canal
 *    non configuré ou décoché ne part pas ;
 * 2. `destinataireRetenu(...)` — le choix de chacun (« Mon profil ») ;
 * 3. une clé de déduplication **posée avant l'envoi**, libérée sur échec (`marquerEchec`).
 *
 * **Les salons (Discord, Telegram) ne reçoivent que les messages adressés à tout le monde** : un
 * salon est lu par tout le club, et un message à trois personnes choisies n'a pas à s'y afficher. Ils
 * reçoivent le titre, un extrait et le lien vers l'application — **jamais les documents**, qui ne se
 * téléchargent qu'une fois connecté, et par leurs destinataires.
 *
 * L'email ne passe jamais par la liste de distribution (`message_bureau` n'est pas routable) : il
 * peut ne viser que quelques personnes.
 *
 * Ne lève jamais : un message enregistré reste enregistré, même si un canal est en panne.
 */

export const TYPE_MESSAGE_BUREAU = "MESSAGE_BUREAU";

export type MessageAnnonce = {
  id: string;
  titre: string;
  corps: string;
  cible: string;
  auteur: { prenom: string; nom: string } | null;
  documents: { nom: string }[];
  /** La réunion que le message convoque : la publication du message est ce qui la fait savoir. */
  reunion?: { id: string; date: string; heureDebut: string; heureFin: string; lieu: string; annulee: boolean } | null;
};

/** « 📅 Réunion : samedi 12 décembre 2026 — 14h00 à 17h00 · Salle des fêtes » (ou rien). */
function ligneReunion(m: MessageAnnonce): string | null {
  const r = m.reunion;
  if (!r || r.annulee) return null;
  return `📅 Réunion : ${formatDateLongue(r.date)} — ${formatHoraire(r.heureDebut, r.heureFin)} · ${r.lieu}`;
}

export const EXTRAIT_MESSAGE_MAX = 400;

export function urlBureau(messageId: string): string {
  return `${baseUrl()}/bureau/message/${messageId}`;
}

export function cleMessageEmail(messageId: string, userId: string): string {
  return `bureau_email_${messageId}_${userId}`;
}
export function cleMessagePush(messageId: string, userId: string): string {
  return `bureau_push_${messageId}_${userId}`;
}
export function cleMessageDiscord(messageId: string): string {
  return `bureau_discord_${messageId}`;
}
export function cleMessageTelegram(messageId: string): string {
  return `bureau_telegram_${messageId}`;
}

function signature(m: MessageAnnonce): string {
  return m.auteur ? `${m.auteur.prenom} ${m.auteur.nom}`.trim() : "Le bureau";
}

function ligneDocuments(m: MessageAnnonce): string | null {
  if (m.documents.length === 0) return null;
  const n = m.documents.length;
  return `📎 ${n} document${n > 1 ? "s" : ""} joint${n > 1 ? "s" : ""} : ${m.documents.map((d) => d.nom).join(", ")}`;
}

/** L'email : le message en entier (texte brut, échappé par le gabarit), les documents nommés, le lien. */
export function emailMessageBureau(args: { prenom: string; message: MessageAnnonce; nomApp: string }): { sujet: string; contenu: EmailContenu } {
  const m = args.message;
  const docs = ligneDocuments(m);
  const reunion = ligneReunion(m);
  return {
    sujet: `📣 ${m.titre}`,
    contenu: {
      titre: `Bonjour ${args.prenom},`,
      paragraphes: [
        `${signature(m)} t'envoie un message depuis le Bureau : « ${m.titre} ».`,
        ...(m.corps.trim() ? [m.corps.trim()] : []),
        ...(reunion ? [`${reunion}\nDis si tu viens : Présent, Absent ou Peut-être.`] : []),
        ...(docs ? [`${docs}\nLes documents se consultent dans l'application, une fois connecté(e).`] : []),
      ],
      boutons: [
        ...(reunion && m.reunion ? [{ label: "Répondre à la réunion", url: `${baseUrl()}/reunions/${m.reunion.id}` }] : []),
        { label: docs ? "Voir le message et les documents" : "Voir le message", url: urlBureau(m.id) },
      ],
      piedDePage: [`Message envoyé par ${args.nomApp}.`, `Tu choisis les messages que tu reçois dans « Mon profil » : ${baseUrl()}/profil`],
    },
  };
}

export function chargeMessagePush(m: MessageAnnonce): ChargePush {
  const docs = m.documents.length;
  const extrait = m.corps.replace(/\s+/g, " ").trim().slice(0, 120);
  const reunion = ligneReunion(m);
  return {
    titre: `Bureau — ${m.titre}`,
    corps: reunion ? reunion.replace("📅 ", "") : extrait || (docs > 0 ? `${docs} document${docs > 1 ? "s" : ""} à consulter` : `De ${signature(m)}`),
    url: m.reunion && reunion ? `/reunions/${m.reunion.id}` : `/bureau/message/${m.id}`,
    tag: `bureau-${m.id}`,
  };
}

/** L'annonce sur les salons (Discord, et Telegram par transcription) : titre, extrait, documents nommés, lien. */
export function embedMessageBureau(m: MessageAnnonce, nomClub: string): DiscordEmbed {
  const extrait = m.corps.replace(/\s+/g, " ").trim().slice(0, EXTRAIT_MESSAGE_MAX);
  const docs = ligneDocuments(m);
  return {
    title: `📣 ${m.titre}`,
    url: urlBureau(m.id),
    description: [
      ...(extrait ? [extrait, ""] : []),
      ...(ligneReunion(m) ? [ligneReunion(m) as string, ""] : []),
      ...(docs ? [docs, ""] : []),
      `✍️ ${signature(m)}`,
      `👉 Dans l'app : ${urlBureau(m.id)}`,
    ].join("\n"),
    color: COULEUR_BLEU,
    footer: { text: nomClub },
  };
}

type Destinataire = {
  id: string;
  prenom: string;
  email: string | null;
  actif: boolean;
  rappelEmail: boolean;
  preferencesNotifications: string | null;
  service: boolean;
};

export type BilanMessage = { emails: number; push: number; discord: boolean; telegram: boolean };

/** Point d'entrée : à appeler une fois le message enregistré (et ses destinataires figés). */
export async function notifierMessageBureau(messageId: string, canaux: readonly CanalBureau[] = CANAUX_BUREAU, now = new Date()): Promise<BilanMessage> {
  /** Coché par l'auteur à l'envoi : la matrice du club et l'état du canal décident ensuite. */
  const coche = (c: CanalBureau) => canaux.includes(c);
  const bilan: BilanMessage = { emails: 0, push: 0, discord: false, telegram: false };
  try {
    const m = await db.messageBureau.findUnique({
      where: { id: messageId },
      select: {
        id: true,
        titre: true,
        corps: true,
        cible: true,
        auteurId: true,
        auteur: { select: { prenom: true, nom: true } },
        documents: { select: { nom: true }, orderBy: { createdAt: "asc" } },
        reunion: { select: { id: true, date: true, heureDebut: true, heureFin: true, lieu: true, annulee: true } },
        destinataires: {
          select: { user: { select: { id: true, prenom: true, email: true, actif: true, rappelEmail: true, preferencesNotifications: true, service: true } } },
        },
      },
    });
    if (!m) return bilan;
    // L'auteur ne se prévient pas lui-même : il vient d'écrire le message.
    // Destinataires figés à l'envoi, mais rejugés ici : un compte coupé entre-temps n'est pas prévenu.
    const gens: Destinataire[] = await filtrerAccesActif(
      personnesDuClub(m.destinataires.map((d) => d.user)).filter((u) => u.actif && u.id !== m.auteurId),
      now,
    );
    const [parEmail, parPush] = await Promise.all([
      coche("email") && envoiPossible("message_bureau", "email"),
      coche("push") && pushPossible("message_bureau"),
    ]);
    if (parEmail || parPush) {
      const prefs = await getPreferencesNotifications();
      if (parEmail) bilan.emails = await parEmailA(m, prefs, gens);
      if (parPush) {
        bilan.push = await notifierParPush({
          type: TYPE_MESSAGE_BUREAU,
          destinataires: gens.filter((u) => destinataireRetenu(prefs, "message_bureau", "push", u)),
          cle: (u) => cleMessagePush(m.id, u.id),
          charge: () => chargeMessagePush(m),
        });
      }
    }
    if (m.cible === "TOUS") {
      const club = await identite();
      const embed = embedMessageBureau(m, club.nomClub);
      if (coche("discord") && (await envoiPossible("message_bureau", "discord"))) {
        bilan.discord = await publierSurSalon({ type: TYPE_MESSAGE_BUREAU, notification: "message_bureau", dedupKey: cleMessageDiscord(m.id), embed, now });
      }
      if (coche("telegram") && (await envoiPossible("message_bureau", "telegram"))) {
        bilan.telegram = await publierSurTelegram({
          type: TYPE_MESSAGE_BUREAU,
          notification: "message_bureau",
          dedupKey: cleMessageTelegram(m.id),
          embed,
          now,
        });
      }
    }
    return bilan;
  } catch (erreur) {
    console.error("[notifications] message du Bureau : échec non bloquant", erreur);
    return bilan;
  }
}

async function parEmailA(m: MessageAnnonce, prefs: PreferencesNotifications, gens: readonly Destinataire[]): Promise<number> {
  const destinataires = gens.filter((u): u is Destinataire & { email: string } => aUnEmail(u) && destinataireRetenu(prefs, "message_bureau", "email", u));
  if (destinataires.length === 0) return 0;
  const deja = await clesDejaEnvoyees(destinataires.map((u) => cleMessageEmail(m.id, u.id)));
  const club = await identite();
  let envoyes = 0;
  for (const u of destinataires) {
    const cle = cleMessageEmail(m.id, u.id);
    if (deja.has(cle)) continue;
    if (!(await journaliser({ type: TYPE_MESSAGE_BUREAU, canal: "EMAIL", userId: u.id, dedupKey: cle, statut: "ENVOYE" }))) continue;
    const { sujet, contenu } = emailMessageBureau({ prenom: u.prenom, message: m, nomApp: club.nomCourt });
    enqueueEmail({ to: u.email, sujet, contenu, ref: cle }, (err) => {
      if (err) void marquerEchec(cle, err.message);
    });
    envoyes++;
  }
  return envoyes;
}

/* ───────────────────────── Relance des confirmations de lecture ───────────────────────── */

/**
 * **Relancer** ceux qui n'ont pas confirmé leur lecture : un email et une notification sur le
 * téléphone, sous le type « Message du Bureau » (mêmes réglages du club, mêmes choix de chacun). La
 * clé porte l'instant de la relance : une seconde relance, un autre jour, repart.
 */
export async function relancerConfirmations(message: MessageAnnonce, userIds: readonly string[], now = new Date()): Promise<{ emails: number; push: number }> {
  const bilan = { emails: 0, push: 0 };
  try {
    if (userIds.length === 0) return bilan;
    const gens = await filtrerAccesActif(
      personnesDuClub(
        await db.user.findMany({
          where: { id: { in: [...userIds] }, actif: true },
          select: { id: true, prenom: true, email: true, actif: true, rappelEmail: true, preferencesNotifications: true, service: true },
        }),
      ),
      now,
    );
    const [parEmail, parPush, prefs, club] = await Promise.all([
      envoiPossible("message_bureau", "email"),
      pushPossible("message_bureau"),
      getPreferencesNotifications(),
      identite(),
    ]);
    const t = now.getTime();
    if (parEmail) {
      for (const u of gens) {
        if (!aUnEmail(u) || !destinataireRetenu(prefs, "message_bureau", "email", u)) continue;
        const cle = `bureau_relance_email_${message.id}_${u.id}_${t}`;
        if (!(await journaliser({ type: TYPE_MESSAGE_BUREAU, canal: "EMAIL", userId: u.id, dedupKey: cle, statut: "ENVOYE" }))) continue;
        enqueueEmail(
          {
            to: u.email,
            sujet: `📣 À lire et confirmer : ${message.titre}`,
            contenu: {
              titre: `Bonjour ${u.prenom},`,
              paragraphes: [
                `${signature(message)} te demande de confirmer que tu as lu « ${message.titre} ».`,
                "Un appui sur « J'ai lu », sous le message, suffit.",
              ],
              boutons: [{ label: "Lire et confirmer", url: urlBureau(message.id) }],
              piedDePage: [`Message envoyé par ${club.nomCourt}.`],
            },
            ref: cle,
          },
          (err) => {
            if (err) void marquerEchec(cle, err.message);
          },
        );
        bilan.emails++;
      }
    }
    if (parPush) {
      bilan.push = await notifierParPush({
        type: TYPE_MESSAGE_BUREAU,
        destinataires: gens.filter((u) => destinataireRetenu(prefs, "message_bureau", "push", u)),
        cle: (u) => `bureau_relance_push_${message.id}_${u.id}_${t}`,
        charge: () => ({ titre: "Bureau — à lire et confirmer", corps: message.titre, url: `/bureau/message/${message.id}`, tag: `bureau-${message.id}` }),
      });
    }
    return bilan;
  } catch (erreur) {
    console.error("[notifications] relance du Bureau : échec non bloquant", erreur);
    return bilan;
  }
}

/* ───────────────────────── Réponse d'un membre ───────────────────────── */

export function cleReponseEmail(reponseId: string, userId: string): string {
  return `bureau_reponse_email_${reponseId}_${userId}`;
}

/** L'email d'une réponse : qui, à quel message, le texte cité, le lien. */
export function emailReponseBureau(args: { prenom: string; auteurReponse: string; titre: string; texte: string; messageId: string; nomApp: string }): {
  sujet: string;
  contenu: EmailContenu;
} {
  return {
    sujet: `💬 ${args.auteurReponse} a répondu : ${args.titre}`,
    contenu: {
      titre: `Bonjour ${args.prenom},`,
      paragraphes: [`${args.auteurReponse} a répondu au message du Bureau « ${args.titre} » :`, args.texte],
      boutons: [{ label: "Voir la réponse", url: urlBureau(args.messageId) }],
      piedDePage: [`Message envoyé par ${args.nomApp}.`, `Tu choisis les messages que tu reçois dans « Mon profil » : ${baseUrl()}/profil`],
    },
  };
}

/**
 * **Une réponse de membre** prévient l'auteur du message et le **groupe Bureau**, **sauf** la
 * personne qui répond — type « Réponse à un message du
 * Bureau », email et téléphone seulement : le message nomme quelqu'un. Ne lève jamais.
 */
export async function notifierReponseBureau(reponseId: string, now = new Date()): Promise<{ emails: number; push: number }> {
  const bilan = { emails: 0, push: 0 };
  try {
    const r = await db.reponseBureau.findUnique({
      where: { id: reponseId },
      select: {
        id: true,
        texte: true,
        auteurId: true,
        auteur: { select: { prenom: true, nom: true } },
        message: { select: { id: true, titre: true, auteurId: true } },
      },
    });
    if (!r) return bilan;
    // Le groupe Bureau, et l'auteur du message s'il n'en est plus.
    const groupe = await db.user.findMany({
      where: { actif: true, OR: [{ estBureau: true }, ...(r.message.auteurId ? [{ id: r.message.auteurId }] : [])] },
      select: { id: true, prenom: true, email: true, actif: true, rappelEmail: true, preferencesNotifications: true, service: true },
    });
    const gens = await filtrerAccesActif(
      personnesDuClub(groupe).filter((u) => u.id !== r.auteurId),
      now,
    );
    const [parEmail, parPush, prefs, club] = await Promise.all([
      envoiPossible("reponse_bureau", "email"),
      pushPossible("reponse_bureau"),
      getPreferencesNotifications(),
      identite(),
    ]);
    const qui = r.auteur ? `${r.auteur.prenom} ${r.auteur.nom}`.trim() : "Quelqu'un";
    if (parEmail) {
      const cibles = gens.filter((u): u is typeof u & { email: string } => aUnEmail(u) && destinataireRetenu(prefs, "reponse_bureau", "email", u));
      const deja = await clesDejaEnvoyees(cibles.map((u) => cleReponseEmail(r.id, u.id)));
      for (const u of cibles) {
        const cle = cleReponseEmail(r.id, u.id);
        if (deja.has(cle)) continue;
        if (!(await journaliser({ type: "REPONSE_BUREAU", canal: "EMAIL", userId: u.id, dedupKey: cle, statut: "ENVOYE" }))) continue;
        const { sujet, contenu } = emailReponseBureau({
          prenom: u.prenom,
          auteurReponse: qui,
          titre: r.message.titre,
          texte: r.texte,
          messageId: r.message.id,
          nomApp: club.nomCourt,
        });
        enqueueEmail({ to: u.email, sujet, contenu, ref: cle }, (err) => {
          if (err) void marquerEchec(cle, err.message);
        });
        bilan.emails++;
      }
    }
    if (parPush) {
      bilan.push = await notifierParPush({
        type: "REPONSE_BUREAU",
        destinataires: gens.filter((u) => destinataireRetenu(prefs, "reponse_bureau", "push", u)),
        cle: (u) => `bureau_reponse_push_${r.id}_${u.id}`,
        charge: () => ({
          titre: `Réponse de ${qui}`,
          corps: `${r.message.titre} — ${r.texte.replace(/\s+/g, " ").slice(0, 100)}`,
          url: `/bureau/message/${r.message.id}`,
          tag: `bureau-reponse-${r.message.id}`,
        }),
      });
    }
    return bilan;
  } catch (erreur) {
    console.error("[notifications] réponse du Bureau : échec non bloquant", erreur);
    return bilan;
  }
}

/* ───────────────────────── Archives bientôt effacées ───────────────────────── */

/** « dans un mois », « dans deux semaines », « dans une semaine », « demain ». */
export function libelleJalon(jalon: number): string {
  if (jalon >= 30) return "dans un mois";
  if (jalon >= 14) return "dans deux semaines";
  if (jalon >= 7) return "dans une semaine";
  return "demain";
}

export type MessageAEffacer = { id: string; titre: string; effaceLe: string; documents: number };

/** L'email du rappel : les messages concernés, leur date d'effacement, et le lien du Drive. */
/**
 * **La marche à suivre pour copier sur le Drive** avant l'effacement, pas à pas.
 * Avec un Drive réglé : ouvrir le message, tout télécharger, déposer sur le Drive. Sans Drive : garder la
 * copie ailleurs, et la façon de régler le lien pour la prochaine fois.
 */
export function etapesTransfertDrive(lienDrive: string): string[] {
  const communes = [
    "1. Ouvre chaque message de la liste (bouton « Voir les messages archivés » ci-dessous).",
    "2. Dans « Que veux-tu faire ? », choisis « Tout télécharger (.zip) » : le texte du message et tous ses documents arrivent dans un seul fichier. Pour une pièce jointe seule, la flèche à côté de son nom la télécharge.",
  ];
  return lienDrive
    ? [
        "Pour garder ce qui doit l'être, copie-le sur le Drive du club :",
        [
          ...communes,
          `3. Ouvre le Drive du club (bouton « Ouvrir le Drive du club », ou ${lienDrive}).`,
          "4. Dépose le fichier téléchargé dans le dossier de l'année, et vérifie qu'il s'ouvre.",
        ].join("\n"),
        "Ce qui n'a pas besoin d'être gardé : rien à faire, l'effacement se fera tout seul.",
      ]
    : [
        "Pour garder ce qui doit l'être :",
        [...communes, "3. Range le fichier téléchargé dans un endroit partagé par le bureau."].join("\n"),
        "Le club n'a pas encore de Drive réglé dans l'application : ajoute son adresse dans Espace admin → Bureau, et les prochains rappels mèneront directement au Drive.",
      ];
}

export function emailSuppressionBureau(args: {
  prenom: string;
  jalon: number;
  messages: readonly MessageAEffacer[];
  lienDrive: string;
  nomApp: string;
  dateLisible: (iso: string) => string;
}): {
  sujet: string;
  contenu: EmailContenu;
} {
  const n = args.messages.length;
  const quand = libelleJalon(args.jalon);
  return {
    sujet: `🗂️ ${n} message${n > 1 ? "s" : ""} archivé${n > 1 ? "s" : ""} du Bureau effacé${n > 1 ? "s" : ""} ${quand}`,
    contenu: {
      titre: `Bonjour ${args.prenom},`,
      paragraphes: [
        `${n > 1 ? "Ces messages du Bureau seront effacés" : "Ce message du Bureau sera effacé"}, documents compris, ${quand} :`,
        args.messages
          .map((m) => `• ${m.titre} — le ${args.dateLisible(m.effaceLe)}${m.documents > 0 ? ` (${m.documents} document${m.documents > 1 ? "s" : ""})` : ""}`)
          .join("\n"),
        ...etapesTransfertDrive(args.lienDrive),
      ],
      boutons: [
        { label: "Voir les messages archivés", url: `${baseUrl()}/bureau?vue=archives` },
        ...(args.lienDrive ? [{ label: "Ouvrir le Drive du club", url: args.lienDrive }] : []),
      ],
      piedDePage: [`Message automatique de ${args.nomApp}.`, `Tu choisis les messages que tu reçois dans « Mon profil » : ${baseUrl()}/profil`],
    },
  };
}

/**
 * **Prévenir le groupe Bureau** que des messages archivés vont être effacés, au jalon
 * donné (30 ou 14 jours). Une clé par message, jalon et personne : jamais deux fois le même rappel.
 * Un seul email par personne, qui liste les messages pas encore annoncés. Ne lève jamais.
 */
export async function prevenirSuppressionBureau(
  messages: readonly MessageAEffacer[],
  jalon: number,
  lienDrive: string,
  dateLisible: (iso: string) => string,
  now = new Date(),
): Promise<{ emails: number; push: number }> {
  const bilan = { emails: 0, push: 0 };
  try {
    if (messages.length === 0) return bilan;
    const groupe = await db.user.findMany({
      where: { actif: true, estBureau: true },
      select: { id: true, prenom: true, email: true, actif: true, rappelEmail: true, preferencesNotifications: true, service: true },
    });
    const gens = await filtrerAccesActif(personnesDuClub(groupe), now);
    const [parEmail, parPush, prefs, club] = await Promise.all([
      envoiPossible("bureau_suppression", "email"),
      pushPossible("bureau_suppression"),
      getPreferencesNotifications(),
      identite(),
    ]);
    const cle = (canal: string, messageId: string, userId: string) => `bureau_suppression_${canal}_j${jalon}_${messageId}_${userId}`;
    if (parEmail) {
      for (const u of gens) {
        if (!aUnEmail(u) || !destinataireRetenu(prefs, "bureau_suppression", "email", u)) continue;
        const deja = await clesDejaEnvoyees(messages.map((m) => cle("email", m.id, u.id)));
        const nouveaux: MessageAEffacer[] = [];
        for (const m of messages) {
          const k = cle("email", m.id, u.id);
          if (deja.has(k)) continue;
          if (await journaliser({ type: "BUREAU_SUPPRESSION", canal: "EMAIL", userId: u.id, dedupKey: k, statut: "ENVOYE" })) nouveaux.push(m);
        }
        if (nouveaux.length === 0) continue;
        const { sujet, contenu } = emailSuppressionBureau({ prenom: u.prenom, jalon, messages: nouveaux, lienDrive, nomApp: club.nomCourt, dateLisible });
        enqueueEmail({ to: u.email, sujet, contenu, ref: cle("email", nouveaux[0].id, u.id) }, (err) => {
          if (err) for (const m of nouveaux) void marquerEchec(cle("email", m.id, u.id), err.message);
        });
        bilan.emails++;
      }
    }
    if (parPush) {
      const premier = messages[0];
      bilan.push = await notifierParPush({
        type: "BUREAU_SUPPRESSION",
        destinataires: gens.filter((u) => destinataireRetenu(prefs, "bureau_suppression", "push", u)),
        // Une notification par personne et par jalon, nommée d'après le premier message de la liste du jour.
        cle: (u) => cle("push", premier.id, u.id),
        charge: () => ({
          titre: `Bureau — ${messages.length} message${messages.length > 1 ? "s" : ""} archivé${messages.length > 1 ? "s" : ""} bientôt effacé${messages.length > 1 ? "s" : ""}`,
          corps: `${libelleJalon(jalon).replace(/^./, (c) => c.toUpperCase())}. Pour garder : « Tout télécharger (.zip) » sur le message, puis ${lienDrive ? "dépose-le sur le Drive du club" : "range-le en lieu sûr"}.`,
          url: "/bureau?vue=archives",
          tag: `bureau-suppression-${jalon}`,
        }),
      });
    }
    return bilan;
  } catch (erreur) {
    console.error("[notifications] rappel d'effacement du Bureau : échec non bloquant", erreur);
    return bilan;
  }
}

/* ───────────────────────── Espace des documents ───────────────────────── */

const Mo = (o: number) => `${Math.round(o / (1024 * 1024)).toLocaleString("fr-FR")} Mo`;

/**
 * **L'espace des documents se remplit** (ou le disque du serveur) : un email et une notification au
 * groupe Bureau, sous le type « Messages archivés du Bureau bientôt effacés » (même public, même
 * affaire : le stockage). Une clé par palier et par mois : jamais deux fois la même alerte. Ne lève jamais.
 */
export async function prevenirEspaceBureau(
  e: { utilise: number; limiteMo: number; palier: number | null; disqueBas: boolean; libreDisque: number | null; mois: string },
  now = new Date(),
): Promise<{ emails: number; push: number }> {
  const bilan = { emails: 0, push: 0 };
  try {
    const groupe = await db.user.findMany({
      where: { actif: true, estBureau: true },
      select: { id: true, prenom: true, email: true, actif: true, rappelEmail: true, preferencesNotifications: true, service: true },
    });
    const gens = await filtrerAccesActif(personnesDuClub(groupe), now);
    const [parEmail, parPush, prefs, club] = await Promise.all([envoiPossible("bureau_suppression", "email"), pushPossible("bureau_suppression"), getPreferencesNotifications(), identite()]);
    const cleAlerte = e.disqueBas ? `disque_${e.mois}` : `p${e.palier}_${e.mois}`;
    const limite = e.limiteMo * 1024 * 1024;
    const phrase = e.disqueBas
      ? `Le disque du serveur n'a plus que ${Mo(e.libreDisque ?? 0)} de libre.`
      : `Les documents du Bureau occupent ${Mo(e.utilise)} sur ${Mo(limite)} permis (${e.palier} %).`;
    if (parEmail) {
      for (const u of gens) {
        if (!aUnEmail(u) || !destinataireRetenu(prefs, "bureau_suppression", "email", u)) continue;
        const cle = `bureau_espace_email_${cleAlerte}_${u.id}`;
        if (!(await journaliser({ type: "BUREAU_ESPACE", canal: "EMAIL", userId: u.id, dedupKey: cle, statut: "ENVOYE" }))) continue;
        enqueueEmail(
          {
            to: u.email,
            sujet: e.disqueBas ? "⚠️ Le serveur manque de place" : `🗂️ Espace des documents du Bureau rempli à ${e.palier} %`,
            contenu: {
              titre: `Bonjour ${u.prenom},`,
              paragraphes: [
                phrase,
                "Pour faire de la place : archive ou efface d'anciens messages et documents (après les avoir copiés sur le Drive du club), ou relève la limite dans Espace admin → Bureau. Rien n'est effacé automatiquement pour faire de la place.",
              ],
              boutons: [{ label: "Voir les documents", url: `${baseUrl()}/bureau?vue=documents` }],
              piedDePage: [`Message automatique de ${club.nomCourt}.`],
            },
            ref: cle,
          },
          (err) => {
            if (err) void marquerEchec(cle, err.message);
          },
        );
        bilan.emails++;
      }
    }
    if (parPush) {
      bilan.push = await notifierParPush({
        type: "BUREAU_ESPACE",
        destinataires: gens.filter((u) => destinataireRetenu(prefs, "bureau_suppression", "push", u)),
        cle: (u) => `bureau_espace_push_${cleAlerte}_${u.id}`,
        charge: () => ({ titre: e.disqueBas ? "Le serveur manque de place" : `Documents du Bureau : ${e.palier} % de l'espace`, corps: phrase, url: "/bureau?vue=documents", tag: "bureau-espace" }),
      });
    }
    return bilan;
  } catch (erreur) {
    console.error("[notifications] alerte d'espace du Bureau : échec non bloquant", erreur);
    return bilan;
  }
}
