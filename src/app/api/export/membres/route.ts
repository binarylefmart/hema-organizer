import { headers } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { assertPermission, type CurrentUser } from "@/lib/auth/current-user";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { baseUrl } from "@/lib/env";
import { fuseauCourant } from "@/lib/fuseau";
import { statsPeriode } from "@/lib/tableau-de-bord";
import {
  adressesMembres,
  csvMembres,
  cumulerStats,
  demandePresences,
  desistementsParPersonne,
  lireColonnes,
  plusRecente,
  STATS_VIDES,
  type MembreExporte,
  type StatsPersonne,
} from "@/lib/export-membres";

export const dynamic = "force-dynamic";

/**
 * Export de l'annuaire (ADMIN, session forte — `members.view`, la permission de l'écran qui le propose).
 * - `?format=adresses` : les adresses des comptes actifs, une par ligne ;
 * - sinon le CSV : `c=<colonne>` (répété, voir `COLONNES_MEMBRES`), `periode=<id>|toutes` pour les
 *   chiffres de présence, `inactifs=1` pour garder les comptes désactivés.
 * Le compte du portail n'est jamais exporté : ce n'est pas une personne du club.
 *
 * Même garde d'origine que les deux autres exports : la route écrit au journal d'audit, et un GET
 * lancé depuis un site tiers emporterait la session (voir `/api/export/audit`).
 */
function memeSite(entetes: Headers): boolean {
  const site = entetes.get("sec-fetch-site");
  const origine = entetes.get("origin");
  return site ? site === "same-origin" : origine === baseUrl();
}

/** Ce qui compte comme une connexion au journal : mot de passe, ouverture du lien, premier accès. */
const ACTIONS_CONNEXION = ["connexion.succes", "invitation.connexion", "invitation.premier_acces"];

const parametres = z.object({
  c: z.array(z.string().max(40)).max(50),
  periode: z.string().max(64).optional(),
  inactifs: z.literal("1").optional(),
});

function assainir(nom: string): string {
  // Accents retirés d'abord (« Rentrée » → « Rentree »), puis tout le reste en tirets : le nom part dans un en-tête HTTP.
  return nom.normalize("NFD").replace(/\p{Diacritic}/gu, "").replace(/[^a-z0-9]+/gi, "-").replace(/^-+|-+$/g, "");
}

/**
 * Les chiffres de chacun sur une période : `statsPeriode` (la fonction du tableau de bord), plus ses
 * désistements sur **ses** séances — passées, non annulées, depuis son arrivée.
 */
async function statsDeLaPeriode(periodId: string): Promise<Map<string, StatsPersonne>> {
  const stats = await statsPeriode(periodId);
  const resultat = new Map<string, StatsPersonne>();
  if (!stats) return resultat;
  const comptees = stats.seances.filter((s) => s.passee && !s.annulee);
  const seancesDe = new Map(stats.membres.map((m) => [m.id, new Set(comptees.filter((s) => s.date >= m.arrivee).map((s) => s.id))]));
  const ids = comptees.map((s) => s.id);
  const [retraits, pasVenus] = await Promise.all([
    db.attendanceChange.findMany({ where: { sessionId: { in: ids }, desistement: true }, select: { userId: true, sessionId: true, tardif: true, derniereMinute: true } }),
    db.desistementNonSignale.findMany({ where: { sessionId: { in: ids } }, select: { userId: true, sessionId: true } }),
  ]);
  const desistements = desistementsParPersonne(retraits, pasVenus, (id) => seancesDe.get(id));
  for (const m of stats.membres) {
    resultat.set(m.id, {
      ...STATS_VIDES,
      cours: m.seances,
      presents: m.presents,
      absents: m.absents,
      peutEtre: m.peutEtre,
      sansReponse: m.sansReponse,
      ...desistements.get(m.id),
    });
  }
  return resultat;
}

export async function GET(req: NextRequest) {
  if (!memeSite(await headers())) return new NextResponse(null, { status: 403 });
  let user: CurrentUser;
  try {
    user = await assertPermission("members.view");
  } catch {
    return new NextResponse("Accès refusé", { status: 403 });
  }
  const sp = req.nextUrl.searchParams;
  const jour = new Date().toISOString().slice(0, 10);

  if (sp.get("format") === "adresses") {
    const gens = await db.user.findMany({ where: { service: false, actif: true }, select: { prenom: true, nom: true, email: true, actif: true } });
    const adresses = adressesMembres(gens);
    await audit(user, "export.membres", null, { format: "adresses", lignes: adresses.length });
    return new NextResponse(adresses.join("\r\n") + "\r\n", {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Content-Disposition": `attachment; filename="adresses-membres-${jour}.txt"`,
        "Cache-Control": "no-store",
      },
    });
  }

  const lu = parametres.safeParse({ c: sp.getAll("c"), periode: sp.get("periode") ?? undefined, inactifs: sp.get("inactifs") ?? undefined });
  if (!lu.success) return new NextResponse("Demande d'export invalide", { status: 400 });
  const colonnes = lireColonnes(lu.data.c);
  const avecInactifs = lu.data.inactifs === "1";

  const lignes = await db.user.findMany({
    where: { service: false, ...(avecInactifs ? {} : { actif: true }) },
    select: {
      id: true,
      prenom: true,
      nom: true,
      email: true,
      role: true,
      estAdmin: true,
      estBureau: true,
      actif: true,
      createdAt: true,
      periodes: { select: { period: { select: { nom: true, dateDebut: true } } } },
    },
  });

  // Dernière connexion : la plus récente des traces qui restent (sessions encore ouvertes — purgées à
  // expiration —, ouverture d'un lien personnel, connexion inscrite au journal, dont la durée est réglée).
  const derniere = new Map<string, Date | null>();
  if (colonnes.includes("derniereConnexion")) {
    const [sessions, liens, journal] = await Promise.all([
      db.authSession.groupBy({ by: ["userId"], _max: { lastSeenAt: true } }),
      db.invitation.groupBy({ by: ["userId"], _max: { derniereOuverture: true } }),
      db.auditLog.groupBy({ by: ["acteurId"], where: { action: { in: ACTIONS_CONNEXION }, acteurId: { not: null } }, _max: { date: true } }),
    ]);
    for (const s of sessions) derniere.set(s.userId, plusRecente(derniere.get(s.userId), s._max.lastSeenAt));
    for (const l of liens) derniere.set(l.userId, plusRecente(derniere.get(l.userId), l._max.derniereOuverture));
    for (const j of journal) if (j.acteurId) derniere.set(j.acteurId, plusRecente(derniere.get(j.acteurId), j._max.date));
  }

  // Les chiffres de présence : une période, ou toutes cumulées (chacune avec sa propre borne d'arrivée).
  let stats: Map<string, StatsPersonne> | null = null;
  let nomPeriode = "";
  if (demandePresences(colonnes)) {
    const toutes = lu.data.periode === "toutes";
    const periodes = await db.period.findMany({
      where: toutes ? {} : { id: lu.data.periode ?? "" },
      select: { id: true, nom: true },
    });
    if (!toutes && periodes.length === 0) return new NextResponse("Période introuvable", { status: 400 });
    nomPeriode = toutes ? "toutes-periodes" : periodes[0].nom;
    stats = new Map();
    for (const p of periodes) {
      for (const [id, s] of await statsDeLaPeriode(p.id)) stats.set(id, cumulerStats(stats.get(id) ?? STATS_VIDES, s));
    }
  }

  const gens: MembreExporte[] = lignes.map(({ id, periodes, ...l }) => ({
    ...l,
    periodes: periodes
      .map((p) => p.period)
      .sort((a, b) => a.dateDebut.localeCompare(b.dateDebut))
      .map((p) => p.nom),
    derniereConnexion: derniere.get(id) ?? null,
    stats: stats?.get(id) ?? null,
  }));

  await audit(user, "export.membres", null, { format: "csv", colonnes, periode: lu.data.periode ?? null, inactifs: avecInactifs, lignes: gens.length });
  const suffixe = nomPeriode ? `-${assainir(nomPeriode)}` : "";
  return new NextResponse("﻿" + csvMembres(gens, colonnes, fuseauCourant()), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="membres${suffixe}-${jour}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
