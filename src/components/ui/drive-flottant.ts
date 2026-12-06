/**
 * **Où flotte le rond « Drive du club »** — les pages de base, pour tout le monde : accueil,
 * Programme, Séances, Atelier, les deux fils (événements, communication associative) et le tableau
 * de bord, et l'espace Bureau (où il remplace le bouton du Drive). Jamais sur les pages de configuration (espace admin, profil,
 * fiches, formulaires) : elles ont leurs propres gestes en bas d'écran.
 */
const PAGES_EXACTES = new Set(["/", "/planning", "/seances", "/ateliers", "/evenements", "/bureau/fil", "/bureau"]);
const PREFIXES = ["/gestion/tableau-de-bord"];

export function driveVisibleSur(chemin: string | null): boolean {
  if (!chemin) return false;
  const c = chemin.length > 1 ? chemin.replace(/\/+$/, "") : chemin;
  return PAGES_EXACTES.has(c) || PREFIXES.some((p) => c === p || c.startsWith(`${p}/`));
}
