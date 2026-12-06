import { describe, expect, it } from "vitest";
import { driveVisibleSur } from "@/components/ui/drive-flottant";

describe("rond « Drive du club » : les pages de base seulement", () => {
  it("sur l'accueil, le programme, les séances, l'atelier, les fils et le tableau de bord", () => {
    for (const c of ["/", "/planning", "/seances", "/ateliers", "/evenements", "/bureau/fil", "/bureau", "/gestion/tableau-de-bord", "/gestion/tableau-de-bord/desistements", "/seances/"])
      expect(driveVisibleSur(c), c).toBe(true);
  });
  it("jamais sur les pages dédiées ou de configuration", () => {
    for (const c of ["/bureau/message/abc", "/admin", "/admin/bureau", "/profil", "/seances/abc", "/evenements/abc", "/gestion/ateliers", "/ateliers/nouveau", null])
      expect(driveVisibleSur(c), String(c)).toBe(false);
  });
});
