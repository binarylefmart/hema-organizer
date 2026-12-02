import { describe, expect, it } from "vitest";
import {
  adressesMembres,
  COLONNES_MEMBRES,
  csvMembres,
  cumulerStats,
  demandePresences,
  desistementsParPersonne,
  lireColonnes,
  plusRecente,
  STATS_VIDES,
  type MembreExporte,
} from "@/lib/export-membres";

const base = (m: Partial<MembreExporte> & Pick<MembreExporte, "prenom" | "nom">): MembreExporte => ({
  email: `${m.prenom.toLowerCase()}@exemple.fr`,
  role: "MEMBRE",
  estAdmin: false,
  actif: true,
  createdAt: new Date("2026-09-22T10:00:00Z"),
  periodes: [],
  derniereConnexion: null,
  stats: null,
  ...m,
});

const gens = [
  base({ prenom: "Zoé", nom: "Tartempion" }),
  base({
    prenom: "Élodie",
    nom: "Écuyer",
    role: "INSTRUCTEUR",
    estAdmin: true,
    periodes: ["T3 2026", "T4 2026"],
    derniereConnexion: new Date("2026-11-30T17:05:00Z"),
    stats: { ...STATS_VIDES, cours: 8, presents: 6, absents: 1, peutEtre: 1, desistements: 2, signales: 2, derniereMinute: 1 },
  }),
  base({ prenom: "Alain", nom: "Tartempion", actif: false }),
  base({ prenom: "Sans", nom: "Adresse", email: null, stats: { ...STATS_VIDES } }),
  base({ prenom: "Piège", nom: "=CMD()", email: "ZOE@exemple.fr" }),
];

const lignesDe = (csv: string) => csv.trimEnd().split("\r\n");

describe("lireColonnes", () => {
  it("garde l'ordre du catalogue, ajoute prénom et nom, ignore l'inconnu", () => {
    expect(lireColonnes(["tauxPresence", "email", "pirate"])).toEqual(["prenom", "nom", "email", "tauxPresence"]);
  });

  it("rien de reconnu → les colonnes par défaut", () => {
    const defaut = COLONNES_MEMBRES.filter((c) => c.parDefaut).map((c) => c.cle);
    expect(lireColonnes([])).toEqual(defaut);
    expect(lireColonnes(["prenom"])).toEqual(defaut);
  });

  it("ne calcule les présences que si une de leurs colonnes est demandée", () => {
    expect(demandePresences(lireColonnes(["email", "role"]))).toBe(false);
    expect(demandePresences(lireColonnes(["derniereMinute"]))).toBe(true);
  });
});

describe("csvMembres", () => {
  const toutes = COLONNES_MEMBRES.map((c) => c.cle);
  const lignes = lignesDe(csvMembres(gens, toutes, "Europe/Paris"));

  it("porte l'en-tête des colonnes choisies, une ligne par personne", () => {
    expect(lignes[0].split(";")).toEqual(COLONNES_MEMBRES.map((c) => c.libelle));
    expect(lignes).toHaveLength(gens.length + 1);
    expect(lignesDe(csvMembres(gens, ["prenom", "nom", "role"], "Europe/Paris"))[0]).toBe("Prénom;Nom;Rôle");
  });

  it("range par nom puis prénom, accents ignorés, et neutralise une formule", () => {
    expect(lignes.slice(1).map((l) => l.split(";")[1])).toEqual(["'=CMD()", "Adresse", "Écuyer", "Tartempion", "Tartempion"]);
    expect(lignes[4].startsWith("Alain;")).toBe(true);
  });

  it("écrit en clair identité, connexion et chiffres, taux arrondis", () => {
    const e = lignes[3].split(";");
    const v = (cle: string) => e[COLONNES_MEMBRES.findIndex((c) => c.cle === cle)];
    expect(v("role")).toBe("Instructeur");
    expect(v("admin")).toBe("Oui");
    expect(v("inscrit")).toBe("22/09/2026");
    expect(v("periodes")).toBe("T3 2026, T4 2026");
    expect(v("derniereConnexion")).toBe("30/11/2026 18:05");
    expect(v("cours")).toBe("8");
    expect(v("tauxPresence")).toBe("75");
    expect(v("tauxAbsence")).toBe("13");
    expect(v("tauxDesistement")).toBe("25");
    expect(v("tauxDerniereMinute")).toBe("13");
  });

  it("laisse les chiffres vides hors période, et les taux vides sans cours donné", () => {
    const zoe = lignes[5].split(";");
    const i = COLONNES_MEMBRES.findIndex((c) => c.cle === "presents");
    expect(zoe[i]).toBe("");
    expect(zoe[COLONNES_MEMBRES.findIndex((c) => c.cle === "derniereConnexion")]).toBe("Jamais");
    const sans = lignes[2].split(";");
    expect(sans[i]).toBe("0");
    expect(sans[COLONNES_MEMBRES.findIndex((c) => c.cle === "tauxPresence")]).toBe("");
  });
});

describe("desistementsParPersonne", () => {
  const seances = new Map([["u1", new Set(["s1", "s2", "s3", "s4"])]]);
  const de = (id: string) => seances.get(id);

  it("compte un couple une fois, classe signalé / dernière minute, ignore l'anticipé et le hors-borne", () => {
    const r = desistementsParPersonne(
      [
        { userId: "u1", sessionId: "s1", tardif: true, derniereMinute: false },
        { userId: "u1", sessionId: "s1", tardif: true, derniereMinute: false },
        { userId: "u1", sessionId: "s2", tardif: true, derniereMinute: true },
        { userId: "u1", sessionId: "s3", tardif: false, derniereMinute: false },
        { userId: "u1", sessionId: "s9", tardif: true, derniereMinute: true },
      ],
      [],
      de,
    );
    expect(r.get("u1")).toEqual({ desistements: 2, signales: 2, derniereMinute: 1, nonSignales: 0 });
  });

  it("un « pas venu » l'emporte sur un retrait de la même séance", () => {
    const r = desistementsParPersonne([{ userId: "u1", sessionId: "s2", tardif: true, derniereMinute: true }], [{ userId: "u1", sessionId: "s2" }, { userId: "u1", sessionId: "s4" }], de);
    expect(r.get("u1")).toEqual({ desistements: 2, signales: 0, derniereMinute: 0, nonSignales: 2 });
  });
});

describe("outils", () => {
  it("cumule deux périodes", () => {
    expect(cumulerStats({ ...STATS_VIDES, cours: 3, presents: 2 }, { ...STATS_VIDES, cours: 5, presents: 4 })).toMatchObject({ cours: 8, presents: 6 });
  });

  it("prend la date la plus récente, null sans aucune", () => {
    expect(plusRecente(null, new Date("2026-01-02"), undefined, new Date("2026-01-01"))).toEqual(new Date("2026-01-02"));
    expect(plusRecente(null, undefined)).toBeNull();
  });
});

describe("adressesMembres", () => {
  it("ne garde que les comptes actifs avec une adresse, dans l'ordre de l'annuaire", () => {
    expect(adressesMembres(gens)).toEqual(["ZOE@exemple.fr", "élodie@exemple.fr", "zoé@exemple.fr"]);
  });

  it("retire les doublons sans tenir compte de la casse", () => {
    const doublons = [base({ prenom: "A", nom: "A", email: "a@exemple.fr" }), base({ prenom: "B", nom: "B", email: " A@EXEMPLE.FR " })];
    expect(adressesMembres(doublons)).toEqual(["a@exemple.fr"]);
  });
});
