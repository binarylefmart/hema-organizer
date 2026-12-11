import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  blocsVoisins,
  pasVoisins,
  confirmationRetrait,
  entreesAjout,
  grouperParPartie,
  lireAjout,
  nombreDeParties,
} from "@/components/planning/parties-carte";

/**
 * **La carte d'une séance, partie par partie** — ce que `ListeParties` fait de la liste rangée : la
 * découper, dire où mènent ↑ et ↓, et ce que propose le menu « Ajouter dans la partie N… ».
 */

const el = (id: string, bloc: number) => ({ id, bloc });

describe("le découpage en parties", () => {
  it("garde l'ordre reçu et ne retrie rien", () => {
    const g = grouperParPartie([el("a", 1), el("b", 1), el("c", 2), el("d", 3)]);
    expect(g.map((x) => [x.bloc, x.elements.map((e) => e.id)])).toEqual([
      [1, ["a", "b"]],
      [2, ["c"]],
      [3, ["d"]],
    ]);
    expect(nombreDeParties([el("a", 1), el("d", 3)])).toBe(3);
    expect(nombreDeParties([])).toBe(0);
  });
});

describe("↑ et ↓", () => {
  const seance = [el("a", 1), el("b", 1), el("c", 2)];

  it("↑ passe dans la partie précédente, et n'existe pas sur la première", () => {
    expect(blocsVoisins(seance[0], seance).haut).toBeNull();
    expect(blocsVoisins(seance[2], seance).haut).toBe(1);
  });

  it("↓ passe dans la suivante, ou ouvre une nouvelle partie après la dernière", () => {
    expect(blocsVoisins(seance[0], seance)).toMatchObject({ bas: 2, nouvelle: false });
    const avecVoisin = [...seance, el("d", 2)];
    expect(blocsVoisins(avecVoisin[2], avecVoisin)).toMatchObject({ bas: 3, nouvelle: true });
  });

  it("↓ ne s'offre pas à l'élément seul dans la dernière partie : rien ne changerait", () => {
    expect(blocsVoisins(seance[2], seance)).toMatchObject({ bas: null, nouvelle: false });
  });
});

describe("le menu d'ajout", () => {
  const ateliers = [
    { id: "at1", titre: "Lutte au sol", proposePar: "Chloé D.", sessionId: "s1" },
    { id: "at2", titre: "Rapière", proposePar: "Noé P.", sessionId: null },
  ];

  it("propose échauffement, cours, option, puis chaque atelier en attente avec son proposeur", () => {
    expect(entreesAjout(2, ateliers, "s1").map((e) => e.libelle)).toEqual([
      "Ajouter dans la partie 2…",
      "Échauffement",
      "Cours",
      "Option",
      "Atelier — Lutte au sol (Chloé D.) · souhaité ici",
      "Atelier — Rapière (Noé P.)",
    ]);
    expect(entreesAjout(1, [], "s1").map((e) => e.valeur)).toEqual(["", "ECHAUFFEMENT", "COURS", "OPTION"]);
  });

  it("traduit le choix en demande au serveur, et l'entrée de tête en rien", () => {
    expect(lireAjout("")).toBeNull();
    expect(lireAjout("OPTION")).toEqual({ nature: "OPTION" });
    expect(lireAjout("ATELIER")).toBeNull();
    expect(lireAjout("atelier:at2")).toEqual({ nature: "ATELIER", atelierId: "at2" });
    expect(lireAjout("atelier:")).toBeNull();
  });
});

describe("le retrait", () => {
  it("dit qu'un atelier repart dans les propositions en attente", () => {
    expect(confirmationRetrait("Partie 2 · Atelier", { titre: "Rapière" })).toMatch(/« Rapière ».*repart dans les propositions en attente/);
    expect(confirmationRetrait("Partie 1 · Cours", null)).toMatch(/seront perdus/);
  });
});

describe("l'écran", () => {
  const code = readFileSync(path.join(process.cwd(), "src/components/planning/ListeParties.tsx"), "utf8");

  it("n'a aucune liste native : le menu et la nature passent par ListeDeroulante", () => {
    expect(code).not.toMatch(/<select/);
    expect(code).toContain("<ListeDeroulante");
  });

  it("appelle les gestes du contrat : ajout par partie, changement de partie, retrait — jamais de changement de nature", () => {
    expect(code).toContain("ajouterPartie({ sessionId, bloc, ...ajout })");
    // « Ajouter une partie… » est le menu d'ajout : il ne pose plus d'office un cours.
    expect(code).not.toContain('ajouterPartie({ sessionId, bloc, nature: "COURS" })');
    expect(code).toContain("<AjouterDansPartie sessionId={sessionId} bloc={bloc} nouvelle />");
    expect(code).not.toContain("changerNaturePartie");
    // Les flèches déplacent d'une place dans l'ordre de lecture (`pasVoisins`), partie comprise.
    expect(code).toContain("deplacerElement({ partieId: partie.id, versBloc: pas.versBloc, avantId: pas.avantId })");
    expect(code).toContain("retirerPartie({ partieId: partie.id })");
  });

  it("en lecture, saute l'élément sans rien à lire, et la partie qui n'en a plus", () => {
    expect(code).toContain("if (!modifiable && !partie.atelier && champsLus(partie).length === 0) return false;");
    expect(code).toContain(".filter((groupe) => groupe.elements.length > 0)");
  });

  it("ne dit « Partie N » que s'il y en a plusieurs : réelles en modification, affichées en lecture", () => {
    expect(code).toContain("partiesNommees(modifiable ? nbParties : groupes.length)");
    expect(code).toMatch(/\{intitules && \(\s*<h3/);
  });

  it("montre la structure dès le mode modification, sans second bouton « Modifier » par carte", () => {
    expect(code).not.toContain("setStructure");
    expect(code).not.toContain("aria-pressed");
    expect(code).toContain("const gestes = modifiable;");
    expect(code).toContain("{gestes && <AjouterDansPartie");
    expect(code).toContain("{gestes && <BoutonsElement");
    expect(code).toMatch(/\{modifiable && <PiedCarte /);
  });
});

describe("pasVoisins — les flèches de l'ordinateur, une place à la fois", () => {
  const seance = [
    { id: "e1", bloc: 1 },
    { id: "c1", bloc: 1 },
    { id: "o1", bloc: 1 },
    { id: "c2", bloc: 2 },
  ];
  it("monte devant le voisin du dessus, dans la partie", () => {
    expect(pasVoisins(seance[2], seance).haut).toMatchObject({ versBloc: 1, avantId: "c1" });
  });
  it("descend derrière le voisin du dessous : devant celui d'après, ou en fin de partie", () => {
    expect(pasVoisins(seance[0], seance).bas).toMatchObject({ versBloc: 1, avantId: "o1" });
    expect(pasVoisins(seance[1], seance).bas).toMatchObject({ versBloc: 1, avantId: null });
  });
  it("en fin de partie, descend au début de la suivante ; en tête, monte à la fin de la précédente", () => {
    expect(pasVoisins(seance[2], seance).bas).toMatchObject({ versBloc: 2, avantId: "c2" });
    expect(pasVoisins(seance[3], seance).haut).toMatchObject({ versBloc: 1, avantId: null });
  });
  it("rien au-dessus du premier élément, rien sous le seul élément de la dernière partie", () => {
    expect(pasVoisins(seance[0], seance).haut).toBeNull();
    expect(pasVoisins(seance[3], seance).bas).toBeNull();
  });
  it("le dernier de la dernière partie, s'il n'y est pas seul, ouvre une partie nouvelle", () => {
    const une = [
      { id: "a", bloc: 1 },
      { id: "b", bloc: 1 },
    ];
    expect(pasVoisins(une[1], une).bas).toMatchObject({ versBloc: 2, avantId: null, titre: "Passer dans une nouvelle partie" });
    expect(pasVoisins(une[1], une).haut?.titre).toBe("Monter d'une place");
  });
});
