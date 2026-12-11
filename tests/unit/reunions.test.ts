import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { compteursReunion, lireReglagesBrouillon, lireReglagesReunion, mandatairesPossibles, refusProcuration, type EtatProcuration } from "@/lib/reunions-regles";
import { entreesAjout, lireAjout } from "@/components/planning/parties-carte";
import { empreinteReunion } from "@/lib/notifications/reunions";

const convoques = new Set(["a", "b", "c", "d"]);

describe("compteurs d'une réunion", () => {
  it("compte sur les convoqués, présents et représentés à part", () => {
    const c = compteursReunion(convoques, [
      { userId: "a", statut: "PRESENT", mandataireId: null },
      { userId: "b", statut: "ABSENT", mandataireId: "a" },
      { userId: "c", statut: "PEUT_ETRE", mandataireId: null },
    ]);
    expect(c).toEqual({ convoques: 4, presents: 1, absents: 1, peutEtre: 1, sansReponse: 1, representes: 1, taux: 25 });
  });

  it("ignore la réponse de quelqu'un qui n'est pas (ou plus) convoqué", () => {
    const c = compteursReunion(convoques, [{ userId: "z", statut: "PRESENT", mandataireId: null }]);
    expect(c.presents).toBe(0);
    expect(c.sansReponse).toBe(4);
  });

  it("une procuration vers quelqu'un hors des convoqués ne représente personne", () => {
    expect(compteursReunion(convoques, [{ userId: "b", statut: "ABSENT", mandataireId: "z" }]).representes).toBe(0);
  });
});

describe("procuration", () => {
  const base: EtatProcuration = {
    permises: true,
    max: 2,
    donneurId: "b",
    statutDonneur: "ABSENT",
    mandataireId: "a",
    convoques,
    dejaPortees: 0,
    mandataireADonne: false,
    statutMandataire: "PRESENT",
  };
  it("valable dans le cas ordinaire", () => expect(refusProcuration(base)).toBeNull());
  it("refusée si la réunion ne les accepte pas", () => expect(refusProcuration({ ...base, permises: false })).toMatch(/n'accepte pas/));
  it("refusée tant qu'on n'a pas répondu Absent ou Peut-être", () => {
    expect(refusProcuration({ ...base, statutDonneur: "PRESENT" })).toMatch(/Absent/);
    expect(refusProcuration({ ...base, statutDonneur: null })).toMatch(/Absent/);
    expect(refusProcuration({ ...base, statutDonneur: "PEUT_ETRE" })).toBeNull();
  });
  it("refusée à soi-même", () => expect(refusProcuration({ ...base, mandataireId: "b" })).toMatch(/toi-même/));
  it("refusée à un non-convoqué", () => expect(refusProcuration({ ...base, mandataireId: "z" })).toMatch(/pas convoquée/));
  it("refusée à qui ne vient pas", () => expect(refusProcuration({ ...base, statutMandataire: "ABSENT" })).toMatch(/ne viendra pas/));
  it("pas de chaîne de procurations", () => expect(refusProcuration({ ...base, mandataireADonne: true })).toMatch(/elle-même donné/));
  it("pas au-delà du maximum réglé", () => {
    expect(refusProcuration({ ...base, dejaPortees: 1 })).toBeNull();
    expect(refusProcuration({ ...base, dejaPortees: 2 })).toMatch(/maximum/);
  });

  it("la liste ne propose que des personnes qui passeraient la règle", () => {
    const possibles = mandatairesPossibles({
      donneurId: "b",
      convoques: [...convoques].map((id) => ({ id, nom: id.toUpperCase() })),
      reponses: [
        { userId: "b", statut: "ABSENT", mandataireId: null },
        { userId: "c", statut: "ABSENT", mandataireId: null }, // ne vient pas
        { userId: "d", statut: "PEUT_ETRE", mandataireId: "a" }, // a déjà donné sa voix… à a
      ],
      max: 1,
    });
    // a porte déjà 1 voix (celle de d), le maximum : personne d'autre que… personne.
    expect(possibles.map((p) => p.id)).toEqual([]);
    const avecMax2 = mandatairesPossibles({ donneurId: "b", convoques: [...convoques].map((id) => ({ id, nom: id })), reponses: [{ userId: "d", statut: "PEUT_ETRE", mandataireId: "a" }], max: 2 });
    expect(avecMax2).toEqual([{ id: "a", nom: "a", portees: 1 }, { id: "c", nom: "c", portees: 0 }]);
  });
});

describe("réglages saisis", () => {
  const fd = (champs: Record<string, string>) => {
    const f = new FormData();
    for (const [k, v] of Object.entries(champs)) f.set(k, v);
    return f;
  };
  it("lit une réunion complète", () => {
    const r = lireReglagesReunion(
      fd({ reunionJour: "2026-12-12", reunionDebut: "14:00", reunionFin: "17:00", reunionLieu: "Salle des fêtes", reunionAdresse: "", reunionProcurations: "on", reunionProcurationsMax: "3", reunionPlacer: "on" }),
    );
    expect(r).toEqual({ reglages: { jour: "2026-12-12", debut: "14:00", fin: "17:00", lieu: "Salle des fêtes", adresse: "", procurationsPermises: true, procurationsMax: 3, placer: true } });
  });
  it("refuse une fin avant le début, et un lieu vide, en nommant les champs", () => {
    const r = lireReglagesReunion(fd({ reunionJour: "2026-12-12", reunionDebut: "17:00", reunionFin: "14:00", reunionLieu: " " }));
    expect("erreurs" in r && r.erreurs).toMatchObject({ reunionLieu: expect.any(String), reunionFin: expect.any(String) });
  });
  it("relit un brouillon sans jamais lever", () => {
    expect(lireReglagesBrouillon("")).toBeNull();
    expect(lireReglagesBrouillon("{pas du json")).toBeNull();
    expect(lireReglagesBrouillon(JSON.stringify({ jour: "2026-12-12", procurationsMax: 99 }))).toEqual({ jour: "2026-12-12", procurationsMax: 5 });
  });
});

describe("le menu « Ajouter dans la partie… »", () => {
  const reunion = { id: "r1", titre: "AG", date: "2026-12-15", heureDebut: "21:30", sessionsMemeJour: ["s1"] };
  it("propose les réunions à placer dans leur propre groupe, celle du même jour signalée", () => {
    const entrees = entreesAjout(1, [], "s1", [reunion]);
    const e = entrees.find((x) => x.valeur === "reunion:r1");
    expect(e?.groupe).toBe("Réunions du Bureau à placer");
    expect(e?.libelle).toMatch(/même jour/);
    expect(entreesAjout(1, [], "s2", [reunion]).find((x) => x.valeur === "reunion:r1")?.libelle).not.toMatch(/même jour/);
  });
  it("une réunion se lit comme un placement, jamais comme un élément", () => {
    expect(lireAjout("reunion:r1")).toEqual({ nature: "REUNION", reunionId: "r1" });
    expect(lireAjout("reunion:")).toBeNull();
  });
});

describe("une réunion n'est pas une séance", () => {
  it("l'empreinte ne porte que le créneau", () => {
    expect(empreinteReunion({ date: "2026-12-12", heureDebut: "14:00" })).toBe("202612121400");
  });
  it("aucun module des cours publics ni du récap ne lit les réunions", () => {
    for (const f of ["src/lib/notifications/recap.ts", "src/lib/notifications/rappels.ts", "src/lib/notifications/seances.ts", "src/app/api/public/prochaines-seances/route.ts", "src/lib/seances.ts"]) {
      const code = readFileSync(join(process.cwd(), f), "utf8");
      expect(code, f).not.toMatch(/reunion/i);
    }
  });
});
