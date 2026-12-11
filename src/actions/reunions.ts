"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { audit } from "@/lib/audit";
import { AccesRefuse, assertPermission, getCurrentUser, type CurrentUser } from "@/lib/auth/current-user";
import { touchSession } from "@/lib/auth/session";
import { ATTENDANCE_STATUTS, ecritureFermee } from "@/lib/constants";
import { seanceCommencee } from "@/lib/dates";
import { db } from "@/lib/db";
import { champ, type FormState } from "@/lib/form";
import { can } from "@/lib/permissions";
import { lireReglagesReunion, refusProcuration } from "@/lib/reunions-regles";
import { notifierAnnulationReunion, notifierConvocation, notifierProcuration, signalerDesistementReunion } from "@/lib/notifications/reunions";

/**
 * **Les réunions du Bureau** : répondre (Présent, Absent, Peut-être), donner procuration, et — pour le
 * groupe Bureau (`bureau.envoyer`) — modifier, annuler, rétablir, placer dans un cours, effacer.
 *
 * Répondre suit les verrous d'un cours : il faut être **convoqué**, la réunion ne doit être ni annulée
 * ni commencée. La création, elle, passe par « Écrire » (`envoyerMessageBureau`).
 */

export type ResultatReunion = { ok: true } | { ok: false; erreur: string };

function refus(e: unknown): FormState {
  if (e instanceof AccesRefuse) return { erreur: "Tu n'as pas le droit de faire ça." };
  throw e;
}

function revalider(id?: string) {
  revalidatePath("/");
  revalidatePath("/seances");
  revalidatePath("/planning");
  if (id) revalidatePath(`/reunions/${id}`);
}

/** La réunion à laquelle la personne répond, si elle y est convoquée et qu'elle est ouverte. */
async function reunionOuverte(user: CurrentUser, reunionId: string) {
  const r = await db.reunion.findFirst({
    where: { id: reunionId, convoques: { some: { userId: user.id } } },
    select: { id: true, titre: true, date: true, heureDebut: true, annulee: true, procurationsPermises: true, procurationsMax: true },
  });
  if (!r) return { erreur: "Cette réunion n'est pas disponible." } as const;
  if (r.annulee) return { erreur: "Cette réunion est annulée." } as const;
  if (seanceCommencee(r.date, r.heureDebut)) return { erreur: "La réunion a commencé : la réponse n'est plus modifiable." } as const;
  return { r } as const;
}

const reponseSchema = z.object({ reunionId: z.string().min(1).max(64), statut: z.enum(ATTENDANCE_STATUTS) });

/**
 * **Répondre à une réunion**, pour soi. Repasser « Présent » retire la procuration qu'on avait donnée ;
 * passer « Absent » rend les procurations qu'on portait (leurs auteurs les voient revenir à vide).
 */
export async function repondreReunion(input: { reunionId: string; statut: string }): Promise<ResultatReunion> {
  const user = await getCurrentUser();
  if (!user || !can(user, "attendances.own")) return { ok: false, erreur: "Ta session a expiré. Reconnecte-toi." };
  const lu = reponseSchema.safeParse(input);
  if (!lu.success) return { ok: false, erreur: "Réponse non reconnue." };
  const o = await reunionOuverte(user, lu.data.reunionId);
  if ("erreur" in o) return { ok: false, erreur: o.erreur as string };
  const { statut } = lu.data;
  const avant = (await db.reunionReponse.findUnique({ where: { reunionId_userId: { reunionId: o.r.id, userId: user.id } }, select: { statut: true } }))?.statut ?? null;
  await db.$transaction([
    db.reunionReponse.upsert({
      where: { reunionId_userId: { reunionId: o.r.id, userId: user.id } },
      create: { reunionId: o.r.id, userId: user.id, statut },
      update: { statut, ...(statut === "PRESENT" ? { mandataireId: null } : {}) },
    }),
    // Qui ne vient pas ne peut porter la voix de personne : ses procurations reçues sont rendues.
    ...(statut === "ABSENT" ? [db.reunionReponse.updateMany({ where: { reunionId: o.r.id, mandataireId: user.id }, data: { mandataireId: null } })] : []),
  ]);
  if (avant !== statut) {
    await audit(user, "reunion.reponse", o.r.id, { titre: o.r.titre, avant, apres: statut });
    await signalerDesistementReunion({ reunionId: o.r.id, user, avant, apres: statut });
  }
  await touchSession();
  revalider(o.r.id);
  return { ok: true };
}

const procurationSchema = z.object({ reunionId: z.string().min(1).max(64), mandataireId: z.string().max(64) });

/** **Donner procuration** à un autre convoqué (ou la reprendre, `mandataireId` vide). */
export async function procurationReunion(input: { reunionId: string; mandataireId: string }): Promise<ResultatReunion> {
  const user = await getCurrentUser();
  if (!user || !can(user, "attendances.own")) return { ok: false, erreur: "Ta session a expiré. Reconnecte-toi." };
  const lu = procurationSchema.safeParse(input);
  if (!lu.success) return { ok: false, erreur: "Choix non reconnu." };
  const o = await reunionOuverte(user, lu.data.reunionId);
  if ("erreur" in o) return { ok: false, erreur: o.erreur as string };
  const moi = await db.reunionReponse.findUnique({ where: { reunionId_userId: { reunionId: o.r.id, userId: user.id } }, select: { statut: true, mandataireId: true } });
  const mandataireId = lu.data.mandataireId;
  if (!mandataireId) {
    if (moi?.mandataireId) {
      await db.reunionReponse.update({ where: { reunionId_userId: { reunionId: o.r.id, userId: user.id } }, data: { mandataireId: null } });
      await audit(user, "reunion.procuration_retiree", o.r.id, { titre: o.r.titre });
    }
    revalider(o.r.id);
    return { ok: true };
  }
  if (moi?.mandataireId === mandataireId) return { ok: true };
  const [convoques, reponses] = await Promise.all([
    db.reunionConvoque.findMany({ where: { reunionId: o.r.id }, select: { userId: true } }),
    db.reunionReponse.findMany({ where: { reunionId: o.r.id }, select: { userId: true, statut: true, mandataireId: true } }),
  ]);
  const duMandataire = reponses.find((x) => x.userId === mandataireId);
  const raison = refusProcuration({
    permises: o.r.procurationsPermises,
    max: o.r.procurationsMax,
    donneurId: user.id,
    statutDonneur: moi?.statut ?? null,
    mandataireId,
    convoques: new Set(convoques.map((c) => c.userId)),
    dejaPortees: reponses.filter((x) => x.mandataireId === mandataireId && x.userId !== user.id && x.statut !== "PRESENT").length,
    mandataireADonne: Boolean(duMandataire?.mandataireId) && duMandataire?.statut !== "PRESENT",
    statutMandataire: duMandataire?.statut ?? null,
  });
  if (raison) return { ok: false, erreur: raison };
  await db.reunionReponse.update({ where: { reunionId_userId: { reunionId: o.r.id, userId: user.id } }, data: { mandataireId } });
  await audit(user, "reunion.procuration_donnee", o.r.id, { titre: o.r.titre, mandataireId });
  await notifierProcuration(o.r.id, user, mandataireId);
  revalider(o.r.id);
  return { ok: true };
}

/* ───────────────────────────── Groupe Bureau ───────────────────────────── */

async function reunionGeree(reunionId: unknown) {
  let user: CurrentUser;
  try {
    user = await assertPermission("bureau.envoyer");
  } catch (e) {
    return refus(e);
  }
  if (typeof reunionId !== "string" || !reunionId || reunionId.length > 64) return { erreur: "Réunion introuvable." };
  const r = await db.reunion.findUnique({
    where: { id: reunionId },
    select: { id: true, titre: true, date: true, heureDebut: true, heureFin: true, lieu: true, annulee: true, procurationsPermises: true, sessionId: true },
  });
  if (!r) return { erreur: "Réunion introuvable." };
  return { user, r };
}

/** **Modifier** le jour, l'heure, le lieu et les procurations. Un changement de jour ou d'heure reconvoque. */
export async function modifierReunion(_prev: FormState, fd: FormData): Promise<FormState> {
  const g = await reunionGeree(champ(fd, "reunionId"));
  if (!("user" in g)) return g;
  if (seanceCommencee(g.r.date, g.r.heureDebut)) return { erreur: "La réunion a commencé : elle ne se modifie plus." };
  const lu = lireReglagesReunion(fd);
  if ("erreurs" in lu) return { erreur: "Vérifie les champs en rouge.", erreurs: lu.erreurs };
  const x = lu.reglages;
  const deplacee = x.jour !== g.r.date || x.debut !== g.r.heureDebut;
  await db.$transaction([
    db.reunion.update({
      where: { id: g.r.id },
      data: {
        date: x.jour,
        heureDebut: x.debut,
        heureFin: x.fin,
        lieu: x.lieu,
        adresse: x.adresse,
        procurationsPermises: x.procurationsPermises,
        procurationsMax: x.procurationsMax,
        placerDansProgramme: x.placer,
      },
    }),
    // Procurations fermées : celles qui existaient tombent (personne ne doit croire porter une voix).
    ...(x.procurationsPermises ? [] : [db.reunionReponse.updateMany({ where: { reunionId: g.r.id, mandataireId: { not: null } }, data: { mandataireId: null } })]),
  ]);
  await audit(g.user, "reunion.modifiee", g.r.id, { titre: g.r.titre, avant: { date: g.r.date, heureDebut: g.r.heureDebut, lieu: g.r.lieu }, apres: { date: x.jour, heureDebut: x.debut, lieu: x.lieu } });
  if (deplacee && !g.r.annulee) await notifierConvocation(g.r.id, { deplacee: true, acteurId: g.user.id });
  revalider(g.r.id);
  return { succes: deplacee ? "Réunion modifiée : les convoqués sont prévenus du nouveau créneau." : "Réunion modifiée." };
}

/** **Annuler** : les convoqués sont prévenus, avec le motif. */
export async function annulerReunion(reunionId: string, motif: string): Promise<FormState> {
  const g = await reunionGeree(reunionId);
  if (!("user" in g)) return g;
  if (g.r.annulee) return { erreur: "Cette réunion est déjà annulée." };
  if (seanceCommencee(g.r.date, g.r.heureDebut)) return { erreur: "La réunion a commencé : elle ne s'annule plus." };
  const raison = (typeof motif === "string" ? motif : "").trim().slice(0, 300);
  await db.reunion.update({ where: { id: g.r.id }, data: { annulee: true, motifAnnulation: raison || null } });
  await audit(g.user, "reunion.annulee", g.r.id, { titre: g.r.titre, motif: raison });
  await notifierAnnulationReunion(g.r.id, g.user.id);
  revalider(g.r.id);
  return { succes: "Réunion annulée : les convoqués sont prévenus." };
}

/** **Rétablir** une réunion annulée (sans notification : on reconvoque en la modifiant si besoin). */
export async function retablirReunion(reunionId: string): Promise<FormState> {
  const g = await reunionGeree(reunionId);
  if (!("user" in g)) return g;
  if (!g.r.annulee) return { erreur: "Cette réunion n'est pas annulée." };
  await db.reunion.update({ where: { id: g.r.id }, data: { annulee: false, motifAnnulation: null } });
  await audit(g.user, "reunion.retablie", g.r.id, { titre: g.r.titre });
  revalider(g.r.id);
  return { succes: "Réunion rétablie." };
}

/** **Effacer** la réunion, ses réponses et ses procurations (le message qui la convoquait reste). */
export async function supprimerReunion(reunionId: string): Promise<FormState> {
  const g = await reunionGeree(reunionId);
  if (!("user" in g)) return g;
  const reponses = await db.reunionReponse.count({ where: { reunionId: g.r.id } });
  await db.reunion.delete({ where: { id: g.r.id } });
  await audit(g.user, "reunion.supprimee", g.r.id, { titre: g.r.titre, date: g.r.date, reponsesPerdues: reponses });
  revalider();
  return { succes: "Réunion effacée." };
}

const placementSchema = z.object({ reunionId: z.string().min(1).max(64), sessionId: z.string().min(1).max(64), bloc: z.number().int().min(1).max(50) });

/**
 * **Placer la réunion dans un cours** (et une partie) : elle s'y lit comme un élément du programme. Le
 * cours doit être ouvert à l'écriture — ni annulé, ni commencé, ni d'un trimestre clos —, la même
 * serrure que le programme.
 */
export async function placerReunion(input: { reunionId: string; sessionId: string; bloc: number }): Promise<FormState> {
  const lu = placementSchema.safeParse(input);
  if (!lu.success) return { erreur: "Choix non reconnu." };
  const g = await reunionGeree(lu.data.reunionId);
  if (!("user" in g)) return g;
  if (g.r.annulee) return { erreur: "Cette réunion est annulée." };
  const s = await db.session.findUnique({
    where: { id: lu.data.sessionId },
    select: { id: true, date: true, heureDebut: true, annulee: true, period: { select: { statut: true } }, parties: { select: { bloc: true } } },
  });
  if (!s) return { erreur: "Ce cours n'existe plus." };
  if (s.annulee || ecritureFermee(s.period.statut) || seanceCommencee(s.date, s.heureDebut)) return { erreur: "Ce cours n'accepte plus de modification." };
  const derniere = Math.max(1, ...s.parties.map((p) => p.bloc));
  const bloc = Math.min(lu.data.bloc, derniere);
  await db.reunion.update({ where: { id: g.r.id }, data: { sessionId: s.id, bloc } });
  await audit(g.user, "reunion.placee", g.r.id, { titre: g.r.titre, sessionId: s.id, date: s.date, bloc });
  revalider(g.r.id);
  return { succes: "Réunion placée dans le cours." };
}

/** **Retirer du cours** : la réunion retrouve sa propre ligne, et revient dans le menu « Ajouter… ». */
export async function retirerReunionDuProgramme(reunionId: string): Promise<FormState> {
  const g = await reunionGeree(reunionId);
  if (!("user" in g)) return g;
  if (!g.r.sessionId) return { erreur: "Cette réunion n'est placée dans aucun cours." };
  await db.reunion.update({ where: { id: g.r.id }, data: { sessionId: null, bloc: null, placerDansProgramme: true } });
  await audit(g.user, "reunion.retiree_du_programme", g.r.id, { titre: g.r.titre, sessionId: g.r.sessionId });
  revalider(g.r.id);
  return { succes: "Réunion retirée du cours." };
}
