import { describe, expect, it } from "vitest";
import { lienOnglet, lireOnglet, ongletsPour } from "@/lib/bureau-onglets";

describe("les onglets de la page Bureau", () => {
  it("un onglet par outil pour le groupe Bureau, la lecture seule pour les autres", () => {
    expect(ongletsPour(true)).toEqual(["messages", "ecrire", "programmes", "archives", "documents"]);
    expect(ongletsPour(false)).toEqual(["messages", "archives", "documents"]);
  });

  it("un onglet réservé ne s'ouvre pas en tapant l'adresse, on retombe sur Messages", () => {
    expect(lireOnglet("ecrire", false)).toBe("messages");
    expect(lireOnglet("brouillons", false)).toBe("messages");
    expect(lireOnglet("programmes", false)).toBe("messages");
    expect(lireOnglet("brouillons", true)).toBe("ecrire"); // l'ancienne adresse mène à « Écrire »
    expect(lireOnglet("ecrire", true)).toBe("ecrire");
    expect(lireOnglet("n'importe quoi", true)).toBe("messages");
    expect(lireOnglet(undefined, false)).toBe("messages");
  });

  it("Messages est l'adresse nue", () => {
    expect(lienOnglet("messages")).toBe("/bureau");
    expect(lienOnglet("archives")).toBe("/bureau?vue=archives");
    expect(lireOnglet("anciens", false)).toBe("archives"); // l'ancienne adresse
  });
});
