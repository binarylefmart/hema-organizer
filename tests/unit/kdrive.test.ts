import { describe, expect, it } from "vitest";
import { cheminDocuments, cheminParDefaut, lireLienDossier, nomDossierSur } from "@/lib/kdrive-regles";

describe("le lien d'un dossier kDrive", () => {
  it("lit le drive et le dossier de l'adresse affichée par le kDrive", () => {
    expect(lireLienDossier("https://ksuite.infomaniak.com/kdrive/app/drive/2246647/files/1234")).toEqual({ driveId: 2246647, dossierId: 1234 });
    expect(lireLienDossier("https://kdrive.infomaniak.com/app/drive/2246647/files/99/")).toEqual({ driveId: 2246647, dossierId: 99 });
  });
  it("refuse ce qui n'est pas un dossier Infomaniak en https", () => {
    expect(lireLienDossier("http://ksuite.infomaniak.com/kdrive/app/drive/1/files/2")).toBeNull();
    expect(lireLienDossier("https://evil.example/kdrive/app/drive/1/files/2")).toBeNull();
    expect(lireLienDossier("https://infomaniak.com.evil.example/drive/1/files/2")).toBeNull();
    expect(lireLienDossier("https://ksuite.infomaniak.com/kdrive/app/files")).toBeNull();
    expect(lireLienDossier("pas une adresse")).toBeNull();
  });
});

describe("l'adresse du kDrive seul suffit", () => {
  it("le dossier par défaut porte le nom de l'application", () => {
    expect(cheminParDefaut("HEMA Organizer")).toEqual(["HEMA_Organizer", "Documents_Association"]);
    expect(cheminParDefaut("HEMA Organizer")).toEqual(["HEMA_Organizer", "Documents_Association"]);
  });
  it("sans dossier, l'application range dans son dossier par défaut", () => {
    expect(lireLienDossier("https://ksuite.infomaniak.com/kdrive/app/drive/2246647/recents")).toEqual({ driveId: 2246647, dossierId: null });
    expect(lireLienDossier("https://ksuite.infomaniak.com/kdrive/app/drive/2246647")).toEqual({ driveId: 2246647, dossierId: null });
  });
});

describe("rien n'est jamais effacé du kDrive", () => {
  it("le client n'a aucun appel de suppression", async () => {
    const { readFileSync } = await import("node:fs");
    const code = readFileSync(`${process.cwd()}/src/lib/kdrive.ts`, "utf8");
    expect(code).not.toMatch(/appel\(c, "DELETE"/);
    expect(code).not.toMatch(/corbeille\(/i);
  });
});

describe("où se rangent les documents", () => {
  it("par année puis par message, avec un nom sûr", () => {
    expect(cheminDocuments({ titre: "AG 2026 : compte rendu / annexes", jour: "2026-12-12", documentsSeuls: false })).toBe("2026/2026-12-12 AG 2026 - compte rendu - annexes");
    expect(cheminDocuments({ titre: "x", jour: "2027-01-03", documentsSeuls: true })).toBe("2027/Documents déposés");
  });
  it("un nom vide ou piégé reste un nom", () => {
    expect(nomDossierSur("  ..  ")).toBe("Sans titre");
    expect(nomDossierSur("a\u0000b")).toBe("a b");
    expect(nomDossierSur("x".repeat(200)).length).toBe(80);
  });
});
