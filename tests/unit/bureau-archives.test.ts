import { describe, expect, it } from "vitest";
import {
  refusEspace,
  palierEspace,
  lireLimiteMo,
  libelleLimite,
  LIMITE_MO_DEFAUT,
  effacementDe,
  etatDocument,
  etatMessage,
  aEffacer,
  CONSERVATIONS_MOIS,
  dateArchivage,
  dateEffacement,
  estArchive,
  grouperArchives,
  grouperArchivesParAnnee,
  jalonSuppression,
  lireConservation,
  periodeDuJour,
} from "@/lib/bureau-archives";

/**
 * **Archivage des messages du Bureau** : en cours pendant la période, archivés à sa fin (menus
 * dépliants « Anciens messages »), effacés avec leurs documents après la conservation réglée.
 */

const T4 = { id: "t4", nom: "T4 2026", dateDebut: "2026-10-01", dateFin: "2026-12-31", statut: "ACTIVE" };
const T3 = { id: "t3", nom: "T3 2026", dateDebut: "2026-07-01", dateFin: "2026-09-30", statut: "CLOSE" };

describe("la période d'un envoi", () => {
  it("est celle qui couvre le jour, l'active d'abord", () => {
    const brouillon = { ...T4, id: "b", statut: "BROUILLON", dateDebut: "2026-11-01" };
    expect(periodeDuJour([brouillon, T4, T3], "2026-11-15")?.id).toBe("t4");
    expect(periodeDuJour([T3], "2026-08-01")?.id).toBe("t3");
    expect(periodeDuJour([T3, T4], "2027-02-01")).toBeNull();
  });
});

describe("archivage", () => {
  it("un message reste en cours tant que sa période n'est pas finie", () => {
    expect(estArchive("2026-11-02", T4, "2026-12-31")).toBe(false);
    expect(estArchive("2026-11-02", T4, "2027-01-01")).toBe(true);
  });

  it("une période close archive ses messages tout de suite", () => {
    expect(estArchive("2026-09-01", { ...T3, dateFin: "2026-12-31" }, "2026-09-15")).toBe(true);
  });

  it("hors période, le message est archivé un trimestre après son envoi", () => {
    expect(dateArchivage("2026-01-10", null)).toBe("2026-05-10");
    expect(estArchive("2026-01-10", null, "2026-05-09")).toBe(false);
    expect(estArchive("2026-01-10", null, "2026-05-10")).toBe(true);
  });
});

describe("effacement", () => {
  it("se compte en mois depuis la fin de la période", () => {
    expect(dateEffacement("2026-11-02", T4, 12)).toBe("2028-01-01");
    expect(aEffacer("2026-11-02", T4, 12, "2027-12-31")).toBe(false);
    expect(aEffacer("2026-11-02", T4, 12, "2028-01-01")).toBe(true);
    expect(aEffacer("2026-11-02", T4, 6, "2027-07-01")).toBe(true);
  });

  it("ne garde que les durées proposées, deux ans sinon", () => {
    expect(lireConservation("24")).toBe(24);
    expect(lireConservation("36")).toBe(24); // deux ans au plus
    expect(Math.max(...CONSERVATIONS_MOIS)).toBe(24);
    expect(lireConservation("5")).toBe(24);
    expect(lireConservation(null)).toBe(24); // deux ans tant que rien n'est réglé
  });
});

describe("les menus des anciens messages", () => {
  it("une période par menu, la plus récente en haut, « Hors période » en dernier", () => {
    const groupes = grouperArchives([
      { id: "a", periode: T3 },
      { id: "b", periode: null },
      { id: "c", periode: T4 },
      { id: "d", periode: T3 },
    ]);
    expect(groupes.map((g) => g.titre)).toEqual(["T4 2026", "T3 2026", "Hors période"]);
    expect(groupes[1].messages.map((m) => m.id)).toEqual(["a", "d"]);
  });
});

describe("les rappels avant effacement", () => {
  it("un mois, deux semaines, une semaine puis la veille, rattrapés le lendemain si l'entretien a sauté un jour", () => {
    expect(jalonSuppression("2027-02-01", "2026-12-31")).toBeNull();
    expect(jalonSuppression("2027-02-01", "2027-01-02")).toBe(30);
    expect(jalonSuppression("2027-02-01", "2027-01-17")).toBe(30);
    expect(jalonSuppression("2027-02-01", "2027-01-18")).toBe(14);
    expect(jalonSuppression("2027-02-01", "2027-01-24")).toBe(14);
    expect(jalonSuppression("2027-02-01", "2027-01-25")).toBe(7);
    expect(jalonSuppression("2027-02-01", "2027-01-30")).toBe(7);
    expect(jalonSuppression("2027-02-01", "2027-01-31")).toBe(1);
    expect(jalonSuppression("2027-02-01", "2027-02-01")).toBeNull();
  });

});

describe("archivage lié, dissociable à la main", () => {
  const base = { envoyeLe: "2026-11-02", periode: T4, epingle: false, archiveManuel: null, archiveManuelLe: null };

  it("un message suit sa période, sauf choix à la main ; un épinglé ne s'archive jamais", () => {
    expect(etatMessage(base, "2026-12-01")).toEqual({ archive: false, depuis: null });
    expect(etatMessage(base, "2027-01-02")).toEqual({ archive: true, depuis: "2027-01-01" });
    expect(etatMessage({ ...base, archiveManuel: true, archiveManuelLe: "2026-11-20" }, "2026-12-01")).toEqual({ archive: true, depuis: "2026-11-20" });
    expect(etatMessage({ ...base, archiveManuel: false }, "2027-03-01")).toEqual({ archive: false, depuis: null });
    expect(etatMessage({ ...base, epingle: true, archiveManuel: true }, "2027-03-01")).toEqual({ archive: false, depuis: null });
  });

  it("un document suit son message, sauf s'il en a été dissocié", () => {
    const archive = { archive: true, depuis: "2027-01-01" };
    const enCours = { archive: false, depuis: null };
    expect(etatDocument(archive, { archiveManuel: null, archiveLe: null }, "2027-02-01")).toEqual(archive);
    expect(etatDocument(archive, { archiveManuel: false, archiveLe: null }, "2027-02-01")).toEqual(enCours);
    expect(etatDocument(enCours, { archiveManuel: true, archiveLe: "2026-12-10" }, "2027-02-01")).toEqual({ archive: true, depuis: "2026-12-10" });
  });

  it("l'effacement se compte depuis l'archivage", () => {
    expect(effacementDe({ archive: true, depuis: "2027-01-01" }, 24)).toBe("2029-01-01");
    expect(effacementDe({ archive: false, depuis: null }, 24)).toBeNull();
  });
});

describe("les anciens messages par année, puis par période", () => {
  it("l'année d'une période est celle de son début ; hors période, celle de l'envoi", () => {
    const annees = grouperArchivesParAnnee([
      { id: "a", periode: T3, envoyeLe: "2026-08-01" },
      { id: "b", periode: null, envoyeLe: "2025-03-01" },
      { id: "c", periode: T4, envoyeLe: "2026-11-01" },
    ]);
    expect(annees.map((a) => [a.annee, a.periodes.map((p) => p.titre), a.nombre])).toEqual([
      ["2026", ["T4 2026", "T3 2026"], 2],
      ["2025", ["Hors période"], 1],
    ]);
  });
});

describe("garde-fou d'espace des documents", () => {
  const MO = 1024 * 1024;
  it("limite par défaut 1 Go, valeur inconnue ramenée au défaut", () => {
    expect(LIMITE_MO_DEFAUT).toBe(1024);
    expect(lireLimiteMo("500")).toBe(500);
    expect(lireLimiteMo("777")).toBe(1024);
    expect(lireLimiteMo(null)).toBe(1024);
    expect(libelleLimite(1024)).toBe("1 Go");
    expect(libelleLimite(250)).toBe("250 Mo");
  });
  it("refuse au-delà de la limite, accepte en dessous", () => {
    expect(refusEspace({ utilise: 1000 * MO, ajout: 30 * MO, limiteMo: 1024, libreDisque: null })).toMatch(/plein/);
    expect(refusEspace({ utilise: 1000 * MO, ajout: 20 * MO, limiteMo: 1024, libreDisque: null })).toBeNull();
  });
  it("refuse quand le disque n'aurait plus sa marge", () => {
    expect(refusEspace({ utilise: 0, ajout: 5 * MO, limiteMo: 1024, libreDisque: 202 * MO })).toMatch(/serveur/);
    expect(refusEspace({ utilise: 0, ajout: 5 * MO, limiteMo: 1024, libreDisque: 10_000 * MO })).toBeNull();
  });
  it("un envoi sans document passe toujours", () => {
    expect(refusEspace({ utilise: 5000 * MO, ajout: 0, limiteMo: 250, libreDisque: 0 })).toBeNull();
  });
  it("paliers d'alerte 80 % et 95 %", () => {
    expect(palierEspace(700 * MO, 1000)).toBeNull();
    expect(palierEspace(800 * MO, 1000)).toBe(80);
    expect(palierEspace(960 * MO, 1000)).toBe(95);
  });
});
