import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * **Envoi d'un message du Bureau** : à qui il part, sur quels canaux, et ce que les salons en voient.
 * La base, les canaux, le journal, les emails et les salons sont simulés ; `notifications/bureau.ts`
 * et `lib/bureau.ts` (`resoudreDestinataires`) tournent pour de vrai.
 */

const faux = vi.hoisted(() => ({
  message: null as Record<string, unknown> | null,
  canaux: new Set<string>(),
  emails: [] as Array<{ to: string; sujet: string; ref?: string }>,
  push: [] as string[],
  salons: [] as Array<{ canal: string; titre: string; description: string }>,
  cles: new Set<string>(),
  coupes: new Set<string>(),
  reponse: null as Record<string, unknown> | null,
  gens: [] as Array<Record<string, unknown> & { id: string }>,
}));

vi.mock("@/lib/db", () => ({
  db: {
    messageBureau: { findUnique: vi.fn(async () => faux.message) },
    reponseBureau: { findUnique: vi.fn(async () => faux.reponse) },
    user: {
      findMany: vi.fn(async ({ where }: { where: { id?: { in: string[] } } }) => (where.id ? faux.gens.filter((g) => where.id!.in.includes(g.id)) : faux.gens)),
    },
  },
}));
vi.mock("@/lib/acces-actif", () => ({ filtrerAccesActif: vi.fn(async <T extends { id: string }>(gens: T[]) => gens.filter((g) => !faux.coupes.has(g.id))) }));
vi.mock("@/lib/identite", () => ({ identite: vi.fn(async () => ({ nomClub: "Club d'essai", nomCourt: "Essai Organizer" })) }));
vi.mock("@/lib/env", () => ({ baseUrl: () => "https://exemple.test" }));
vi.mock("@/lib/email/mailer", () => ({ enqueueEmail: vi.fn((m: { to: string; sujet: string; ref?: string }) => faux.emails.push(m)) }));
vi.mock("@/lib/notifications/canaux", () => ({ envoiPossible: vi.fn(async (_t: string, canal: string) => faux.canaux.has(canal)) }));
vi.mock("@/lib/notifications/journal", () => ({
  clesDejaEnvoyees: vi.fn(async (cles: string[]) => new Set(cles.filter((c) => faux.cles.has(c)))),
  journaliser: vi.fn(async ({ dedupKey }: { dedupKey: string }) => {
    if (faux.cles.has(dedupKey)) return false;
    faux.cles.add(dedupKey);
    return true;
  }),
  marquerEchec: vi.fn(async () => undefined),
  pushPossible: vi.fn(async () => faux.canaux.has("push")),
  notifierParPush: vi.fn(async ({ destinataires }: { destinataires: { id: string }[] }) => {
    for (const d of destinataires) faux.push.push(d.id);
    return destinataires.length;
  }),
}));
vi.mock("@/lib/notifications/salon", () => ({
  publierSurSalon: vi.fn(async ({ embed }: { embed: { title: string; description: string } }) => {
    faux.salons.push({ canal: "discord", titre: embed.title, description: embed.description });
    return true;
  }),
  publierSurTelegram: vi.fn(async ({ embed }: { embed: { title: string; description: string } }) => {
    faux.salons.push({ canal: "telegram", titre: embed.title, description: embed.description });
    return true;
  }),
}));

import { notifierMessageBureau, notifierReponseBureau, prevenirSuppressionBureau, relancerConfirmations } from "@/lib/notifications/bureau";
import { resoudreDestinataires } from "@/lib/bureau";
import { preferencesPersonnellesDefaut, serialiserPreferencesPersonnelles } from "@/lib/notifications/preferences";

vi.mock("@/lib/settings", async (orig) => ({ ...(await orig<typeof import("@/lib/settings")>()), getSetting: vi.fn(async () => null) }));

function personne(id: string, extra: Record<string, unknown> = {}) {
  return { id, prenom: id, email: `${id}@exemple.test`, actif: true, rappelEmail: true, preferencesNotifications: null, service: false, ...extra };
}

function message(cible: string, gens: ReturnType<typeof personne>[], documents: string[] = []) {
  faux.message = {
    id: "m1",
    titre: "Compte rendu de l'AG",
    corps: "Voici le compte rendu.\nBonne lecture.",
    cible,
    auteurId: "auteur",
    auteur: { prenom: "Ada", nom: "Lovelace" },
    documents: documents.map((nom) => ({ nom })),
    destinataires: gens.map((user) => ({ user })),
  };
}

beforeEach(() => {
  faux.message = null;
  faux.canaux = new Set(["email", "push", "discord", "telegram"]);
  faux.emails = [];
  faux.push = [];
  faux.salons = [];
  faux.cles = new Set();
  faux.coupes = new Set();
  faux.reponse = null;
  faux.gens = [];
});

describe("à qui part le message", () => {
  const joignables = [
    { id: "a", prenom: "A", nom: "A", role: "MEMBRE", estAdmin: false, estBureau: true },
    { id: "b", prenom: "B", nom: "B", role: "INSTRUCTEUR", estAdmin: false },
    { id: "c", prenom: "C", nom: "C", role: "MEMBRE", estAdmin: true },
  ];

  it("les inscrits d'une période, ou ceux qui ne sont pas venus, parmi celles qu'on peut joindre", () => {
    expect(resoudreDestinataires("PERIODE", joignables, [], { membresPeriode: new Set(["c", "a", "x"]) })).toEqual(["a", "c"]);
    expect(resoudreDestinataires("ABSENTS", joignables, [], { absents: new Set(["b"]) })).toEqual(["b"]);
    expect(resoudreDestinataires("ABSENTS", joignables, [])).toEqual([]);
  });

  it("tout le monde, l'encadrement, ou des personnes choisies parmi celles qu'on peut joindre", () => {
    expect(resoudreDestinataires("TOUS", joignables, [])).toEqual(["a", "b", "c"]);
    expect(resoudreDestinataires("INSTRUCTEURS", joignables, [])).toEqual(["b"]);
    expect(resoudreDestinataires("BUREAU", joignables, [])).toEqual(["a"]);
    expect(resoudreDestinataires("CHOIX", joignables, ["c", "inconnu", "a"])).toEqual(["a", "c"]);
  });
});

describe("les notifications d'un message", () => {
  it("par email et sur le téléphone à chaque destinataire, sauf à son auteur", async () => {
    message("CHOIX", [personne("chloe"), personne("charlie"), personne("auteur")], ["cr.pdf"]);
    const bilan = await notifierMessageBureau("m1");
    expect(faux.emails.map((e) => e.to).sort()).toEqual(["charlie@exemple.test", "chloe@exemple.test"]);
    expect(faux.emails[0].sujet).toBe("📣 Compte rendu de l'AG");
    expect(faux.push.sort()).toEqual(["charlie", "chloe"]);
    expect(bilan.emails).toBe(2);
  });

  it("jamais sur les salons quand il ne vise que des personnes choisies", async () => {
    message("CHOIX", [personne("chloe")]);
    await notifierMessageBureau("m1");
    expect(faux.salons).toEqual([]);
  });

  it("sur Discord et Telegram quand il s'adresse à tout le monde — titre, extrait, documents nommés, jamais leur adresse", async () => {
    message("TOUS", [personne("chloe")], ["cr.pdf"]);
    const bilan = await notifierMessageBureau("m1");
    expect(faux.salons.map((s) => s.canal)).toEqual(["discord", "telegram"]);
    expect(faux.salons[0].description).toContain("cr.pdf");
    expect(faux.salons[0].description).not.toContain("/api/bureau/document");
    expect(bilan).toMatchObject({ discord: true, telegram: true });
  });

  it("respecte la matrice du club : un canal coupé ou non configuré ne part pas", async () => {
    faux.canaux = new Set(["push"]);
    message("TOUS", [personne("chloe")]);
    await notifierMessageBureau("m1");
    expect(faux.emails).toEqual([]);
    expect(faux.salons).toEqual([]);
    expect(faux.push).toEqual(["chloe"]);
  });

  it("respecte le choix de chacun dans « Mon profil »", async () => {
    const refuse = serialiserPreferencesPersonnelles({ ...preferencesPersonnellesDefaut(), message_bureau: { email: false, push: true } });
    message("CHOIX", [personne("chloe", { preferencesNotifications: refuse }), personne("charlie")]);
    await notifierMessageBureau("m1");
    expect(faux.emails.map((e) => e.to)).toEqual(["charlie@exemple.test"]);
    expect(faux.push.sort()).toEqual(["charlie", "chloe"]);
  });

  it("ne prévient ni un compte coupé entre-temps, ni le compte du portail", async () => {
    faux.coupes.add("chloe");
    message("TOUS", [personne("chloe"), personne("portail", { service: true }), personne("charlie")]);
    await notifierMessageBureau("m1");
    expect(faux.emails.map((e) => e.to)).toEqual(["charlie@exemple.test"]);
  });

  it("ne part jamais deux fois", async () => {
    message("CHOIX", [personne("chloe")]);
    await notifierMessageBureau("m1");
    await notifierMessageBureau("m1");
    expect(faux.emails).toHaveLength(1);
  });

  it("ne part que sur les canaux cochés par l'auteur", async () => {
    message("TOUS", [personne("chloe")]);
    const bilan = await notifierMessageBureau("m1", ["push", "telegram"]);
    expect(faux.emails).toEqual([]);
    expect(faux.push).toEqual(["chloe"]);
    expect(faux.salons.map((s) => s.canal)).toEqual(["telegram"]);
    expect(bilan).toMatchObject({ emails: 0, discord: false, telegram: true });
  });

  it("ne lève jamais, même sans message", async () => {
    await expect(notifierMessageBureau("inconnu")).resolves.toMatchObject({ emails: 0 });
  });
});

describe("la relance des confirmations de lecture", () => {
  it("part par email et téléphone à ceux qui n'ont pas confirmé, avec une clé neuve à chaque relance", async () => {
    faux.gens = [personne("chloe"), personne("charlie")];
    const m = { id: "m1", titre: "Règlement", corps: "", cible: "TOUS", auteur: null, documents: [] };
    const r1 = await relancerConfirmations(m, ["chloe"], new Date("2026-12-05T10:00:00Z"));
    const r2 = await relancerConfirmations(m, ["chloe"], new Date("2026-12-06T10:00:00Z"));
    expect(r1).toEqual({ emails: 1, push: 1 });
    expect(r2.emails).toBe(1);
    expect(faux.emails.map((e) => e.to)).toEqual(["chloe@exemple.test", "chloe@exemple.test"]);
    expect(faux.emails[0].sujet).toContain("confirmer");
  });
});

describe("la réponse d'un membre", () => {
  it("prévient l'encadrement et l'auteur du message, jamais celui qui répond", async () => {
    faux.reponse = {
      id: "r1",
      texte: "Je viendrai !",
      auteurId: "chloe",
      auteur: { prenom: "Chloé", nom: "M" },
      message: { id: "m1", titre: "Repas", auteurId: "delta" },
    };
    faux.gens = [personne("delta"), personne("charlie"), personne("chloe")];
    const bilan = await notifierReponseBureau("r1");
    expect(faux.emails.map((e) => e.to).sort()).toEqual(["charlie@exemple.test", "delta@exemple.test"]);
    expect(faux.emails[0].sujet).toContain("Chloé M a répondu");
    expect(bilan.push).toBe(2);
  });

  it("ne part pas si le club a coupé la réponse sur ce canal", async () => {
    faux.canaux = new Set();
    faux.reponse = { id: "r2", texte: "Ok", auteurId: "chloe", auteur: null, message: { id: "m1", titre: "Repas", auteurId: null } };
    faux.gens = [personne("charlie")];
    await notifierReponseBureau("r2");
    expect(faux.emails).toEqual([]);
  });
});

describe("le rappel avant effacement des archives", () => {
  const A_EFFACER = [
    { id: "m1", titre: "CR AG 2025", effaceLe: "2027-01-15", documents: 2 },
    { id: "m2", titre: "Stage d'été", effaceLe: "2027-01-20", documents: 0 },
  ];

  it("un seul email par personne, qui liste les messages et donne le lien du Drive", async () => {
    faux.gens = [personne("charlie"), personne("delta")];
    const bilan = await prevenirSuppressionBureau(A_EFFACER, 30, "https://drive.exemple/club", (iso) => iso);
    expect(bilan.emails).toBe(2);
    expect(faux.emails[0].sujet).toBe("🗂️ 2 messages archivés du Bureau effacés dans un mois");
    expect(faux.push.sort()).toEqual(["charlie", "delta"]);
  });

  it("ne renvoie pas le même rappel le lendemain, mais envoie celui des deux semaines", async () => {
    faux.gens = [personne("charlie")];
    await prevenirSuppressionBureau(A_EFFACER, 30, "", (iso) => iso);
    await prevenirSuppressionBureau(A_EFFACER, 30, "", (iso) => iso);
    expect(faux.emails).toHaveLength(1);
    await prevenirSuppressionBureau(A_EFFACER, 14, "", (iso) => iso);
    expect(faux.emails).toHaveLength(2);
    expect(faux.emails[1].sujet).toContain("dans deux semaines");
  });
});
