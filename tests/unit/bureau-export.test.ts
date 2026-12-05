import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { crc32, creerZip } from "@/lib/zip";
import { messageEnHtml, messageEnTexte, nomExport, type MessageExporte } from "@/lib/bureau-export";

const MESSAGE: MessageExporte = {
  titre: "Compte rendu <AG>",
  corps: "Ligne 1\nLigne 2 <script>alert(1)</script>",
  auteur: "Ada Lovelace",
  destinataires: "à tout le monde (12)",
  categorie: "Assemblée générale",
  publieLe: "03/12/2026 à 09:27",
  modifieLe: null,
  documents: [{ nom: "CR été.pdf", taille: "1 ko" }],
  reponses: [{ auteur: "Charlie", date: "04/12/2026 à 10:00", texte: "Merci !" }],
};

describe("l'archive ZIP", () => {
  it("calcule le CRC-32 de référence", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
  });

  it("produit une archive que Python relit, noms accentués et doublons compris", () => {
    const zip = creerZip([
      { nom: "message.html", octets: new TextEncoder().encode("<p>été</p>") },
      { nom: "documents/CR été.pdf", octets: new Uint8Array([37, 80, 68, 70]) },
      { nom: "documents/CR été.pdf", octets: new Uint8Array([1, 2, 3]) },
    ]);
    const dossier = mkdtempSync(path.join(tmpdir(), "zip-"));
    const fichier = path.join(dossier, "a.zip");
    writeFileSync(fichier, zip);
    const sortie = execFileSync(
      "python3",
      [
        "-I",
        "-c",
        "import zipfile,sys,json; z=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; print(json.dumps([[i.filename, i.file_size] for i in z.infolist()]))",
        fichier,
      ],
      { encoding: "utf8" },
    );
    expect(JSON.parse(sortie)).toEqual([
      ["message.html", 12],
      ["documents/CR été.pdf", 4],
      ["documents/CR été (2).pdf", 3],
    ]);
  });
});

describe("l'export d'un message", () => {
  it("échappe tout ce qui vient d'une saisie", () => {
    const html = messageEnHtml(MESSAGE, "Club <test>");
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("<title>Compte rendu &lt;AG&gt;</title>");
    expect(html).toContain("Ligne 1<br>Ligne 2");
    expect(html).toContain("CR été.pdf");
    expect(html).toContain("Club &lt;test&gt;");
  });

  it("existe aussi en texte brut, réponses comprises", () => {
    const texte = messageEnTexte(MESSAGE, "Club");
    expect(texte).toContain("Ada Lovelace · 03/12/2026 à 09:27");
    expect(texte).toContain("- CR été.pdf (1 ko)");
    expect(texte).toContain("- Charlie · 04/12/2026 à 10:00");
  });

  it("nomme les fichiers par la date et le titre, sans caractère interdit", () => {
    expect(nomExport('Compte "rendu" / AG', "2026-12-03")).toBe("2026-12-03 Compte rendu AG");
    expect(nomExport("", "2026-12-03")).toBe("2026-12-03 message");
  });
});
