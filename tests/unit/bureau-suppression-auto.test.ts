import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { emailSuppressionBureau, etapesTransfertDrive } from "@/lib/notifications/bureau";

const lire = (f: string) => readFileSync(path.join(process.cwd(), f), "utf8");

describe("rappel avant effacement : la marche à suivre vers le Drive", () => {
  it("avec un Drive : télécharger puis déposer, lien compris", () => {
    const texte = etapesTransfertDrive("https://drive.example/club").join("\n");
    expect(texte).toMatch(/Tout télécharger \(\.zip\)/);
    expect(texte).toMatch(/Dépose le fichier/);
    expect(texte).toContain("https://drive.example/club");
  });
  it("sans Drive : garder ailleurs, et dire où régler le lien", () => {
    const texte = etapesTransfertDrive("").join("\n");
    expect(texte).toMatch(/Espace admin → Bureau/);
    expect(texte).not.toMatch(/Ouvre le Drive/);
  });
  it("l'email porte les étapes et le bouton du Drive", () => {
    const { contenu } = emailSuppressionBureau({
      prenom: "Alex",
      jalon: 14,
      messages: [{ id: "m1", titre: "AG", effaceLe: "2028-01-01", documents: 2 }],
      lienDrive: "https://drive.example/club",
      nomApp: "HEMA Organizer",
      dateLisible: (iso) => iso,
    });
    expect(contenu.paragraphes.join("\n")).toMatch(/1\. Ouvre chaque message/);
    expect(contenu.boutons?.map((b) => b.label)).toContain("Ouvrir le Drive du club");
  });
});

describe("effacement automatique : une option", () => {
  const src = lire("src/lib/bureau.ts");
  it("coupé, ni effacement ni rappel", () => {
    expect(src).toMatch(/purgerMessagesArchives[\s\S]{0,120}if \(!\(await getSuppressionAuto\(\)\)\) return 0;/);
    expect(src).toMatch(/alerterSuppressionsProchaines[\s\S]{0,120}if \(!\(await getSuppressionAuto\(\)\)\) return 0;/);
  });
  it("allumé tant que rien n'est enregistré", () => {
    expect(src).toMatch(/getSetting\(CLES\.bureauSuppressionAuto\)\) !== "0"/);
  });
  it("le réglage est dans Espace admin → Bureau", () => {
    expect(lire("src/app/(app)/admin/bureau/page.tsx")).toMatch(/name="suppressionAuto"/);
    expect(lire("src/actions/bureau.ts")).toMatch(/caseCochee\(fd, "suppressionAuto"\)/);
  });
});
