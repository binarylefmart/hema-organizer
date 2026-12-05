import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  canauxRetenus,
  correspond,
  dispositionDocument,
  formatDocument,
  lireAbsenceJours,
  lireCanaux,
  lireCategorie,
  libelleTaille,
  nettoyerNomDocument,
  phraseCible,
} from "@/lib/bureau-documents";
import { DOCUMENTS_BUREAU_TAILLE_MAX } from "@/lib/constants";
import { can } from "@/lib/permissions";
import { CANAUX_PAR_NOTIFICATION, estRoutable, TYPES_NOTIFICATION } from "@/lib/notifications/preferences";
import { typesVisiblesPour } from "@/lib/notifications/membre";

/**
 * **Le Bureau** (`/bureau`) : ce qui se joint à un message, qui peut écrire, et ce que la matrice
 * des notifications en dit. Les parties qui touchent la base sont dans `bureau-envoi.test.ts`.
 */

const octets = (...valeurs: number[]) => new Uint8Array([...valeurs, ...new Array(16).fill(0x20)]);
const PDF = octets(0x25, 0x50, 0x44, 0x46, 0x2d, 0x31);
const PNG = octets(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
const ZIP = octets(0x50, 0x4b, 0x03, 0x04);
const OLE = octets(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1);
const EXE = octets(0x4d, 0x5a, 0x90, 0x00);

describe("les formats acceptés se jugent sur les octets", () => {
  it("accepte un PDF, une image, un document bureautique et du texte", () => {
    expect(formatDocument(PDF, "Compte rendu.pdf")?.type).toBe("application/pdf");
    expect(formatDocument(PNG, "plan.png")?.affichable).toBe(true);
    expect(formatDocument(ZIP, "Statuts.docx")?.extension).toBe("docx");
    expect(formatDocument(ZIP, "budget.ODS")?.extension).toBe("ods");
    expect(formatDocument(OLE, "vieux.xls")?.extension).toBe("xls");
    expect(formatDocument(new TextEncoder().encode("prénom;nom\nAda;Lovelace"), "liste.csv")?.extension).toBe("csv");
  });

  it("refuse un fichier dont les octets ne correspondent pas à l'extension", () => {
    expect(formatDocument(EXE, "facture.pdf")).toBeNull();
    expect(formatDocument(PDF, "facture.exe")).toBeNull();
    expect(formatDocument(ZIP, "archive.zip")).toBeNull();
    expect(formatDocument(ZIP, "photo.jpg")).toBeNull();
    expect(formatDocument(EXE, "notes.txt")).toBeNull(); // un octet nul : pas du texte
  });

  it("refuse le SVG et le HTML, qui portent du script", () => {
    const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    expect(formatDocument(svg, "logo.svg")).toBeNull();
    expect(formatDocument(new TextEncoder().encode("<html><script></script></html>"), "page.html")).toBeNull();
  });

  it("ne sert en ligne que ce que le navigateur affiche sans danger", () => {
    expect(formatDocument(PDF, "a.pdf")?.affichable).toBe(true);
    expect(formatDocument(ZIP, "a.docx")?.affichable).toBe(false);
    expect(formatDocument(new TextEncoder().encode("bonjour"), "a.txt")?.affichable).toBe(false);
  });
});

describe("le nom d'un document", () => {
  it("perd ses dossiers et ses caractères dangereux, garde ses accents et son extension", () => {
    expect(nettoyerNomDocument("C:\\Users\\moi\\Compte rendu AG été.PDF", "pdf")).toBe("Compte rendu AG été.pdf");
    expect(nettoyerNomDocument("../../etc/passwd", "txt")).toBe("passwd.txt");
    expect(nettoyerNomDocument('a"b<c>|d.docx', "docx")).toBe("abcd.docx");
    expect(nettoyerNomDocument("", "pdf")).toBe("document.pdf");
  });

  it("est borné en longueur sans perdre l'extension", () => {
    const nom = nettoyerNomDocument(`${"x".repeat(300)}.pdf`, "pdf");
    expect(nom.length).toBeLessThanOrEqual(120);
    expect(nom.endsWith(".pdf")).toBe(true);
  });

  it("part dans l'en-tête de téléchargement avec un repli ASCII et le vrai nom en UTF-8", () => {
    const d = dispositionDocument("Été 2026.pdf", true);
    expect(d.startsWith("inline;")).toBe(true);
    expect(d).toContain('filename="Ete 2026.pdf"');
    expect(d).toContain("filename*=UTF-8''%C3%89t%C3%A9%202026.pdf");
    expect(dispositionDocument("a.docx", false).startsWith("attachment;")).toBe(true);
  });

  it("dit sa taille comme on la lit", () => {
    expect(libelleTaille(340 * 1024)).toBe("340 ko");
    expect(libelleTaille(1.5 * 1024 * 1024)).toBe("1,5 Mo");
  });
});

describe("le plafond annoncé et le plafond technique sont reliés", () => {
  it("laisse le corps d'une server action porter tous les documents d'un message", () => {
    const config = readFileSync(path.join(process.cwd(), "next.config.ts"), "utf8");
    const limite = config.match(/bodySizeLimit:\s*"(\d+)mb"/);
    expect(limite).not.toBeNull();
    expect(Number(limite![1]) * 1024 * 1024).toBeGreaterThan(DOCUMENTS_BUREAU_TAILLE_MAX);
    // … sans dépasser ce que le middleware recopie d'un corps de requête (10 Mo).
    expect(Number(limite![1])).toBeLessThanOrEqual(10);
    expect(config).toContain("DOCUMENTS_BUREAU_TAILLE_MAX");
  });
});

describe("qui écrit depuis le Bureau", () => {
  it("le seul groupe Bureau de l'association : ni l'administration, ni l'encadrement, ni un membre", () => {
    expect(can({ role: "MEMBRE", estBureau: true }, "bureau.envoyer")).toBe(true);
    expect(can({ role: "INSTRUCTEUR", estBureau: true }, "bureau.envoyer")).toBe(true);
    expect(can({ role: "INSTRUCTEUR" }, "bureau.envoyer")).toBe(false);
    expect(can({ role: "MEMBRE", estAdmin: true }, "bureau.envoyer")).toBe(false);
    expect(can({ role: "MEMBRE" }, "bureau.envoyer")).toBe(false);
    expect(can({ role: "MEMBRE", estBureau: true, actif: false }, "bureau.envoyer")).toBe(false);
  });

  it("le groupe Bureau n'ouvre rien d'autre que la page Bureau", () => {
    const bureau = { role: "MEMBRE", estBureau: true };
    expect(can(bureau, "settings.technical")).toBe(false);
    expect(can(bureau, "members.manage")).toBe(false);
    expect(can(bureau, "sessions.manage")).toBe(false);
    expect(can(bureau, "attendances.own")).toBe(true);
  });
});

describe("le message du Bureau dans la matrice des notifications", () => {
  it("existe, part par email, téléphone et salons, jamais sur le site du club", () => {
    expect(TYPES_NOTIFICATION).toContain("message_bureau");
    expect(CANAUX_PAR_NOTIFICATION.message_bureau).toEqual(["email", "push", "discord", "telegram"]);
  });

  it("ne passe jamais par la liste de distribution : il peut viser quelques personnes", () => {
    expect(estRoutable("message_bureau")).toBe(false);
  });

  it("se règle dans « Mon profil » pour tout le monde", () => {
    expect(typesVisiblesPour({ role: "MEMBRE" })).toContain("message_bureau");
  });
});

describe("les canaux cochés à l'envoi", () => {
  it("ne garde que les canaux connus, dans un ordre fixe", () => {
    expect(canauxRetenus(["push", "email", "api", "whatsapp", 3], "TOUS")).toEqual(["email", "push"]);
  });

  it("n'ouvre les salons qu'à un message pour tout le monde, même forcés par une requête", () => {
    expect(canauxRetenus(["email", "discord", "telegram"], "TOUS")).toEqual(["email", "discord", "telegram"]);
    expect(canauxRetenus(["email", "discord", "telegram"], "CHOIX")).toEqual(["email"]);
    expect(canauxRetenus(["discord"], "INSTRUCTEURS")).toEqual([]);
  });
});

describe("la recherche dans la liste des personnes", () => {
  it("ignore accents et majuscules, et demande chaque mot tapé", () => {
    expect(correspond("Chloé Marchand", "chloe")).toBe(true);
    expect(correspond("Chloé Marchand", "MARCH chlo")).toBe(true);
    expect(correspond("Chloé Marchand", "charlie")).toBe(false);
    expect(correspond("Chloé Marchand", "  ")).toBe(true);
  });
});

describe("ce qui voyage avec un message jusqu'à sa publication", () => {
  it("relit les canaux gardés, la catégorie et la durée d'absence sans jamais lever", () => {
    expect(lireCanaux("push,email,api")).toEqual(["email", "push"]);
    expect(lireCanaux(null)).toEqual([]);
    expect(lireCategorie("AG")).toBe("AG");
    expect(lireCategorie("<script>")).toBe("GENERAL");
    expect(lireAbsenceJours("60")).toBe(60);
    expect(lireAbsenceJours("999")).toBe(30);
  });

  it("dit la cible en une phrase", () => {
    expect(phraseCible("TOUS", "", null, 12)).toBe("à tout le monde (12)");
    expect(phraseCible("PERIODE", "p1", "T1 2027", 9)).toBe("aux inscrits de T1 2027 (9)");
    expect(phraseCible("ABSENTS", "14", null, 3)).toBe("à ceux qui ne sont pas venus depuis 14 jours (3)");
  });
});

describe("les réponses des membres dans la matrice", () => {
  it("une notification au groupe Bureau, par email et téléphone seulement", () => {
    expect(CANAUX_PAR_NOTIFICATION.reponse_bureau).toEqual(["email", "push"]);
    expect(typesVisiblesPour({ role: "MEMBRE" })).not.toContain("reponse_bureau");
    expect(typesVisiblesPour({ role: "INSTRUCTEUR" })).not.toContain("reponse_bureau");
    expect(typesVisiblesPour({ role: "INSTRUCTEUR", estAdmin: true })).not.toContain("bureau_suppression");
    expect(typesVisiblesPour({ role: "MEMBRE", estBureau: true })).toEqual(expect.arrayContaining(["reponse_bureau", "bureau_suppression"]));
  });
});
