import { filtrerAccesActif } from "@/lib/acces-actif";
import { addDays, formatDateLongue, formatHoraire, todayIso } from "@/lib/dates";
import { db } from "@/lib/db";
import { baseUrl } from "@/lib/env";
import { enqueueEmail } from "@/lib/email/mailer";
import type { EmailContenu } from "@/lib/email/templates/layout";
import { identite } from "@/lib/identite";
import { aUnEmail } from "@/lib/membres";
import { personnesDuClub } from "@/lib/permissions";
import { getDelaisDesistement } from "@/lib/settings";
import { envoiPossible } from "./canaux";
import { estDesistement, fenetreDesistement } from "./desistement";
import { COULEUR_BLEU, COULEUR_ROUGE, type DiscordEmbed } from "./discord";
import { clesDejaEnvoyees, journaliser, marquerEchec, notifierParPush, pushPossible } from "./journal";
import { destinataireRetenu, getPreferencesNotifications } from "./preferences";
import { publierSurSalon, publierSurTelegram } from "./salon";

/**
 * **Réunions du Bureau** : convocation, rappel la veille, annulation, procuration reçue, désistement.
 * Un seul type de notification (`reunion`), réglé par le club et par chacun comme les autres.
 *
 * Les garde-fous de tous les modules d'envoi, dans le même ordre : `envoiPossible` (matrice du club et
 * état du canal), `destinataireRetenu` (le choix de chacun), clé de déduplication **posée avant
 * l'envoi** et libérée sur échec (`marquerEchec`).
 *
 * **Les salons** (Discord, Telegram) ne reçoivent que la convocation et l'annulation d'une réunion
 * **ouverte à tout le club** (cible TOUS), cochés par l'auteur — jamais un nom. Les clés portent
 * l'**empreinte du créneau** : une réunion déplacée se reconvoque, une correction de lieu seule non.
 *
 * Ne lève jamais : une réunion enregistrée reste enregistrée, même si un canal est en panne.
 */

export const TYPE_JOURNAL_REUNION = "REUNION";

export function urlReunion(id: string): string {
  return `${baseUrl()}/reunions/${id}`;
}

/** Ce qui identifie l'occurrence annoncée : la date et l'heure (jamais le lieu, jamais le titre). */
export function empreinteReunion(r: { date: string; heureDebut: string }): string {
  return `${r.date.replaceAll("-", "")}${r.heureDebut.replace(":", "")}`;
}

type Personne = { id: string; prenom: string; email: string | null; actif: boolean; rappelEmail: boolean; preferencesNotifications: string | null; service: boolean };

const SELECT_PERSONNE = { id: true, prenom: true, email: true, actif: true, rappelEmail: true, preferencesNotifications: true, service: true } as const;

type ReunionLue = {
  id: string;
  titre: string;
  description: string;
  date: string;
  heureDebut: string;
  heureFin: string;
  lieu: string;
  cible: string;
  canaux: string;
  annulee: boolean;
  motifAnnulation: string | null;
  procurationsPermises: boolean;
  creeParId: string | null;
};

async function lire(id: string): Promise<ReunionLue | null> {
  return db.reunion.findUnique({
    where: { id },
    select: {
      id: true,
      titre: true,
      description: true,
      date: true,
      heureDebut: true,
      heureFin: true,
      lieu: true,
      cible: true,
      canaux: true,
      annulee: true,
      motifAnnulation: true,
      procurationsPermises: true,
      creeParId: true,
    },
  });
}

/** Les lignes communes : quand et où (fonction pure, partagée par l'email, le téléphone et les salons). */
export function lignesReunion(r: Pick<ReunionLue, "date" | "heureDebut" | "heureFin" | "lieu">): string[] {
  return [`📅 ${formatDateLongue(r.date)} — ${formatHoraire(r.heureDebut, r.heureFin)}`, `📍 ${r.lieu}`];
}

const coche = (r: ReunionLue, canal: string) => r.canaux.split(",").includes(canal);

/** Les convoqués joignables, filtrés (compte actif, accès vivant, jamais le portail). */
async function convoquesJoignables(reunionId: string, now: Date, filtre?: (userId: string) => boolean): Promise<Personne[]> {
  const lignes = await db.reunionConvoque.findMany({ where: { reunionId }, select: { user: { select: SELECT_PERSONNE } } });
  const gens = personnesDuClub(lignes.map((l) => l.user)).filter((u) => u.actif && (!filtre || filtre(u.id)));
  return filtrerAccesActif(gens, now);
}

export type BilanReunion = { emails: number; push: number; discord: boolean; telegram: boolean };

/** Email + téléphone à une liste de personnes, une clé par personne et par canal. */
async function envoyerA(
  gens: readonly Personne[],
  args: {
    cle: (canal: "email" | "push", userId: string) => string;
    email: (prenom: string) => { sujet: string; contenu: EmailContenu };
    push: { titre: string; corps: string; url: string; tag: string };
    canaux?: { email: boolean; push: boolean };
  },
): Promise<{ emails: number; push: number }> {
  const bilan = { emails: 0, push: 0 };
  const [parEmail, parPush, prefs] = await Promise.all([
    args.canaux?.email === false ? false : envoiPossible("reunion", "email"),
    args.canaux?.push === false ? false : pushPossible("reunion"),
    getPreferencesNotifications(),
  ]);
  if (parEmail) {
    const cibles = gens.filter((u): u is Personne & { email: string } => aUnEmail(u) && destinataireRetenu(prefs, "reunion", "email", u));
    const deja = await clesDejaEnvoyees(cibles.map((u) => args.cle("email", u.id)));
    for (const u of cibles) {
      const cle = args.cle("email", u.id);
      if (deja.has(cle)) continue;
      if (!(await journaliser({ type: TYPE_JOURNAL_REUNION, canal: "EMAIL", userId: u.id, dedupKey: cle, statut: "ENVOYE" }))) continue;
      const { sujet, contenu } = args.email(u.prenom);
      enqueueEmail({ to: u.email, sujet, contenu, ref: cle }, (err) => {
        if (err) void marquerEchec(cle, err.message);
      });
      bilan.emails++;
    }
  }
  if (parPush) {
    bilan.push = await notifierParPush({
      type: TYPE_JOURNAL_REUNION,
      destinataires: gens.filter((u) => destinataireRetenu(prefs, "reunion", "push", u)),
      cle: (u) => args.cle("push", u.id),
      charge: () => args.push,
    });
  }
  return bilan;
}

/** Sur les salons : seulement une réunion ouverte à tout le club, et seulement les canaux cochés. */
async function surLesSalons(r: ReunionLue, cleBase: string, embed: DiscordEmbed, now: Date): Promise<{ discord: boolean; telegram: boolean }> {
  const res = { discord: false, telegram: false };
  if (r.cible !== "TOUS") return res;
  if (coche(r, "discord") && (await envoiPossible("reunion", "discord"))) {
    res.discord = await publierSurSalon({ type: TYPE_JOURNAL_REUNION, notification: "reunion", dedupKey: `${cleBase}_discord`, embed, now });
  }
  if (coche(r, "telegram") && (await envoiPossible("reunion", "telegram"))) {
    res.telegram = await publierSurTelegram({ type: TYPE_JOURNAL_REUNION, notification: "reunion", dedupKey: `${cleBase}_telegram`, embed, now });
  }
  return res;
}

/* ───────────────────────────── Convocation ───────────────────────────── */

export function emailConvocation(args: { prenom: string; r: Pick<ReunionLue, "id" | "titre" | "description" | "date" | "heureDebut" | "heureFin" | "lieu" | "procurationsPermises">; deplacee: boolean; nomApp: string }): {
  sujet: string;
  contenu: EmailContenu;
} {
  const { r } = args;
  return {
    sujet: `${args.deplacee ? "📅 Réunion déplacée" : "📅 Convocation"} : ${r.titre} — ${formatDateLongue(r.date)}`,
    contenu: {
      titre: `Bonjour ${args.prenom},`,
      paragraphes: [
        args.deplacee ? `La réunion « ${r.titre} » change de date ou d'heure :` : `Tu es convoqué(e) à la réunion « ${r.titre} » :`,
        lignesReunion(r).join("\n"),
        ...(r.description.trim() ? [r.description.trim()] : []),
        `Dis-nous si tu viens : Présent, Absent ou Peut-être.${r.procurationsPermises ? " Si tu ne viens pas, tu peux donner procuration à quelqu'un d'autre." : ""}`,
      ],
      boutons: [{ label: "Répondre", url: urlReunion(r.id) }],
      piedDePage: [`Message envoyé par ${args.nomApp}.`, `Tu choisis les messages que tu reçois dans « Mon profil » : ${baseUrl()}/profil`],
    },
  };
}

export function embedReunion(r: Pick<ReunionLue, "id" | "titre" | "date" | "heureDebut" | "heureFin" | "lieu" | "motifAnnulation">, quoi: "convocation" | "annulation", nomClub: string): DiscordEmbed {
  return {
    title: quoi === "annulation" ? `❌ Réunion annulée : ${r.titre}` : `📅 ${r.titre}`,
    url: urlReunion(r.id),
    description: [
      ...lignesReunion(r),
      ...(quoi === "annulation" && r.motifAnnulation ? ["", `Motif : ${r.motifAnnulation}`] : []),
      "",
      `👉 Répondre dans l'app : ${urlReunion(r.id)}`,
    ].join("\n"),
    color: quoi === "annulation" ? COULEUR_ROUGE : COULEUR_BLEU,
    footer: { text: nomClub },
  };
}

/**
 * **Convoquer** : à la création de la réunion, et quand elle change de date ou d'heure (`deplacee`).
 * Tous les convoqués sauf la personne qui la crée, sur les canaux cochés à la création.
 */
export async function notifierConvocation(reunionId: string, options: { deplacee?: boolean; acteurId?: string } = {}, now = new Date()): Promise<BilanReunion> {
  const bilan: BilanReunion = { emails: 0, push: 0, discord: false, telegram: false };
  try {
    const r = await lire(reunionId);
    if (!r || r.annulee) return bilan;
    const sauf = options.acteurId ?? r.creeParId;
    const gens = await convoquesJoignables(r.id, now, (id) => id !== sauf);
    const club = await identite();
    const base = `reunion_conv_${r.id}_${empreinteReunion(r)}`;
    const envoi = await envoyerA(gens, {
      cle: (canal, uid) => `${base}_${canal}_${uid}`,
      email: (prenom) => emailConvocation({ prenom, r, deplacee: Boolean(options.deplacee), nomApp: club.nomCourt }),
      push: { titre: `${options.deplacee ? "Réunion déplacée" : "Réunion"} — ${r.titre}`, corps: `${formatDateLongue(r.date)}, ${formatHoraire(r.heureDebut, r.heureFin)} · ${r.lieu}`, url: `/reunions/${r.id}`, tag: `reunion-${r.id}` },
      canaux: { email: coche(r, "email"), push: coche(r, "push") },
    });
    const salons = await surLesSalons(r, base, embedReunion(r, "convocation", club.nomClub), now);
    return { ...envoi, ...salons };
  } catch (e) {
    console.error("[notifications] convocation à une réunion : échec non bloquant", e);
    return bilan;
  }
}

/* ───────────────────────────── Rappel la veille ───────────────────────────── */

/**
 * **La veille, avec les envois du soir** : un rappel à qui vient ou hésite (Présent, Peut-être), comme
 * le récap d'un cours. Une clé par personne, canal et créneau : jamais deux fois. Ne lève jamais.
 */
export async function rappelerReunionsDeDemain(now = new Date()): Promise<number> {
  let n = 0;
  try {
    const demain = addDays(todayIso(now), 1);
    const reunions = await db.reunion.findMany({ where: { date: demain, annulee: false }, select: { id: true } });
    const club = await identite();
    for (const { id } of reunions) {
      const r = await lire(id);
      if (!r) continue;
      const reponses = await db.reunionReponse.findMany({ where: { reunionId: r.id, statut: { in: ["PRESENT", "PEUT_ETRE"] } }, select: { userId: true, statut: true } });
      const statutDe = new Map(reponses.map((x) => [x.userId, x.statut]));
      const gens = await convoquesJoignables(r.id, now, (uid) => statutDe.has(uid));
      const base = `reunion_rappel_${r.id}_${empreinteReunion(r)}`;
      const envoi = await envoyerA(gens, {
        cle: (canal, uid) => `${base}_${canal}_${uid}`,
        email: (prenom) => ({
          sujet: `📅 Rappel : réunion demain à ${r.heureDebut.replace(":", "h")} — ${r.titre}`,
          contenu: {
            titre: `Bonjour ${prenom},`,
            paragraphes: [`Petit rappel : la réunion « ${r.titre} » a lieu demain.`, lignesReunion(r).join("\n")],
            boutons: [{ label: "Voir la réunion", url: urlReunion(r.id) }],
            piedDePage: [`Message envoyé par ${club.nomCourt}.`, `Tu choisis les messages que tu reçois dans « Mon profil » : ${baseUrl()}/profil`],
          },
        }),
        push: { titre: `Réunion demain — ${r.titre}`, corps: `${formatHoraire(r.heureDebut, r.heureFin)} · ${r.lieu}`, url: `/reunions/${r.id}`, tag: `reunion-${r.id}` },
      });
      n += envoi.emails;
    }
    return n;
  } catch (e) {
    console.error("[notifications] rappel des réunions de demain : échec non bloquant", e);
    return n;
  }
}

/* ───────────────────────────── Annulation ───────────────────────────── */

/** **Annulée** : tous les convoqués (sauf qui annule), et les salons pour une réunion ouverte à tous. */
export async function notifierAnnulationReunion(reunionId: string, acteurId: string | null, now = new Date()): Promise<BilanReunion> {
  const bilan: BilanReunion = { emails: 0, push: 0, discord: false, telegram: false };
  try {
    const r = await lire(reunionId);
    if (!r || !r.annulee) return bilan;
    const gens = await convoquesJoignables(r.id, now, (id) => id !== acteurId);
    const club = await identite();
    const base = `reunion_annul_${r.id}_${empreinteReunion(r)}`;
    const envoi = await envoyerA(gens, {
      cle: (canal, uid) => `${base}_${canal}_${uid}`,
      email: (prenom) => ({
        sujet: `❌ Réunion annulée : ${r.titre} — ${formatDateLongue(r.date)}`,
        contenu: {
          titre: `Bonjour ${prenom},`,
          paragraphes: [`La réunion « ${r.titre} » est annulée.`, lignesReunion(r).join("\n"), ...(r.motifAnnulation ? [`Motif : ${r.motifAnnulation}`] : [])],
          boutons: [{ label: "Voir la réunion", url: urlReunion(r.id) }],
          piedDePage: [`Message envoyé par ${club.nomCourt}.`],
        },
      }),
      push: { titre: `Réunion annulée — ${r.titre}`, corps: `${formatDateLongue(r.date)}${r.motifAnnulation ? ` · ${r.motifAnnulation}` : ""}`, url: `/reunions/${r.id}`, tag: `reunion-${r.id}` },
      canaux: { email: coche(r, "email"), push: coche(r, "push") },
    });
    const salons = await surLesSalons(r, base, embedReunion(r, "annulation", club.nomClub), now);
    return { ...envoi, ...salons };
  } catch (e) {
    console.error("[notifications] annulation d'une réunion : échec non bloquant", e);
    return bilan;
  }
}

/* ───────────────────────────── Procuration reçue ───────────────────────────── */

/** **Une procuration reçue** : la personne qui la porte est prévenue (email + téléphone). Ne lève jamais. */
export async function notifierProcuration(reunionId: string, donneur: { id: string; prenom: string; nom: string }, mandataireId: string, now = new Date()): Promise<void> {
  try {
    const r = await lire(reunionId);
    if (!r || r.annulee) return;
    const gens = await convoquesJoignables(r.id, now, (id) => id === mandataireId);
    const club = await identite();
    const qui = `${donneur.prenom} ${donneur.nom}`.trim();
    await envoyerA(gens, {
      cle: (canal, uid) => `reunion_proc_${r.id}_${donneur.id}_${canal}_${uid}`,
      email: (prenom) => ({
        sujet: `🤝 ${qui} te donne procuration : ${r.titre}`,
        contenu: {
          titre: `Bonjour ${prenom},`,
          paragraphes: [`${qui} ne pourra pas venir à la réunion « ${r.titre} » et te confie sa voix (procuration).`, lignesReunion(r).join("\n")],
          boutons: [{ label: "Voir la réunion", url: urlReunion(r.id) }],
          piedDePage: [`Message envoyé par ${club.nomCourt}.`],
        },
      }),
      push: { titre: `Procuration de ${qui}`, corps: `${r.titre} — ${formatDateLongue(r.date)}`, url: `/reunions/${r.id}`, tag: `reunion-proc-${r.id}` },
    });
  } catch (e) {
    console.error("[notifications] procuration de réunion : échec non bloquant", e);
  }
}

/* ───────────────────────────── Désistement ───────────────────────────── */

/**
 * **Un convoqué se désiste** (Présent → Absent ou Peut-être, Peut-être → Absent) dans le délai réglé
 * pour les cours : le groupe Bureau est prévenu, sauf la personne elle-même. Email et téléphone : le
 * message nomme quelqu'un. Ne lève jamais.
 */
export async function signalerDesistementReunion(args: { reunionId: string; user: { id: string; prenom: string; nom: string }; avant: string | null; apres: string }, now = new Date()): Promise<void> {
  try {
    const vise = estDesistement(args.avant, args.apres);
    if (!vise) return;
    const r = await lire(args.reunionId);
    if (!r || r.annulee) return;
    const fenetre = fenetreDesistement(r.date, r.heureDebut, now, await getDelaisDesistement());
    if (!fenetre) return;
    const groupe = await db.user.findMany({ where: { actif: true, estBureau: true }, select: SELECT_PERSONNE });
    const gens = await filtrerAccesActif(
      personnesDuClub(groupe).filter((u) => u.id !== args.user.id),
      now,
    );
    const club = await identite();
    const qui = `${args.user.prenom} ${args.user.nom}`.trim();
    const mot = vise === "ABSENT" ? "ne viendra pas" : "n'est plus sûr(e) de venir";
    const urgent = fenetre === "derniere_minute";
    await envoyerA(gens, {
      cle: (canal, uid) => `reunion_desist_${r.id}_${empreinteReunion(r)}_${args.user.id}_${vise}_${canal}_${uid}`,
      email: (prenom) => ({
        sujet: `${urgent ? "🚨" : "⚠️"} ${qui} ${mot} : ${r.titre}`,
        contenu: {
          titre: `Bonjour ${prenom},`,
          paragraphes: [`${qui} ${mot} à la réunion « ${r.titre} »${urgent ? ", au dernier moment" : ""}.`, lignesReunion(r).join("\n")],
          boutons: [{ label: "Voir la réunion", url: urlReunion(r.id) }],
          piedDePage: [`Message envoyé par ${club.nomCourt}.`],
        },
      }),
      push: { titre: `${qui} ${mot}`, corps: `${r.titre} — ${formatDateLongue(r.date)}`, url: `/reunions/${r.id}`, tag: `reunion-desist-${r.id}` },
    });
  } catch (e) {
    console.error("[notifications] désistement de réunion : échec non bloquant", e);
  }
}
