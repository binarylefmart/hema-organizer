import { describe, expect, it } from "vitest";
import { lienOnglet, lireOnglet, ongletsPour } from "@/lib/bureau-onglets";

describe("les onglets de la page Bureau", () => {
  it("un onglet par outil pour le groupe Bureau ; les archives sont une bascule de Messages, pas un onglet", () => {
    expect(ongletsPour(true)).toEqual(["messages", "documents", "brouillons", "programmes"]);
    expect(ongletsPour(false)).toEqual(["messages", "documents"]);
  });

  it("le formulaire n'est pas un onglet, mais l'adresse l'ouvre au groupe Bureau", () => {
    expect(ongletsPour(true)).not.toContain("ecrire");
    expect(lireOnglet("ecrire", true)).toBe("ecrire");
    expect(lireOnglet("ecrire", false)).toBe("messages");
  });

  it("un onglet réservé ne s'ouvre pas en tapant l'adresse, on retombe sur Messages", () => {
    expect(lireOnglet("brouillons", false)).toBe("messages");
    expect(lireOnglet("programmes", false)).toBe("messages");
    expect(lireOnglet("brouillons", true)).toBe("brouillons");
    expect(lireOnglet("n'importe quoi", true)).toBe("messages");
    expect(lireOnglet(undefined, false)).toBe("messages");
  });

  it("les anciennes adresses des archives mènent aux messages", () => {
    expect(lireOnglet("archives", true)).toBe("messages");
    expect(lireOnglet("anciens", false)).toBe("messages");
    expect(lienOnglet("messages")).toBe("/bureau");
    expect(lienOnglet("documents")).toBe("/bureau?vue=documents");
  });
});
