/**
 * **Le kDrive du club, sans réseau ni base** : lire le lien d'un dossier, ranger un document. Partagé
 * par l'écran de réglage et le client (`kdrive.ts`).
 */

/** Combien de temps une copie de passage reste sur le serveur après sa dernière consultation. */
export const CACHE_KDRIVE_JOURS = 30;
/** Un envoi en échec se retente après ce délai (minutes). */
export const REPRISE_KDRIVE_MINUTES = 15;

/**
 * Les dossiers créés dans les documents communs du kDrive quand aucun dossier n'est désigné :
 * `HEMA_Organizer/Documents_Association` — le nom court de l'application (« HEMA Organizer », « HEMA
 * Organizer » sans sigle de club), espaces remplacés, puis le dossier des documents.
 */
export function cheminParDefaut(nomCourt: string): string[] {
  const appli = nomDossierSur(nomCourt).replace(/\s+/g, "_") || "HEMA_Organizer";
  return [appli, "Documents_Association"];
}

/**
 * Une adresse du kDrive, telle que le navigateur l'affiche : celle du kDrive lui-même
 * (`https://ksuite.infomaniak.com/kdrive/app/drive/2246647/…`) → `{ driveId: 2246647, dossierId: null }`
 * (l'application range alors dans « Documents du Bureau », créé dans les documents communs), ou celle
 * d'un dossier (`…/drive/2246647/files/1234`) → `{ driveId: 2246647, dossierId: 1234 }`.
 */
export function lireLienDossier(lien: string): { driveId: number; dossierId: number | null } | null {
  let url: URL;
  try {
    url = new URL(lien.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || !/(^|\.)infomaniak\.com$/.test(url.hostname)) return null;
  const m = /\/drive\/(\d{1,12})(?:\/files\/(\d{1,15}))?(?:[/?#]|$)/.exec(url.pathname + url.hash.replace(/^#/, ""));
  if (!m) return null;
  const driveId = Number(m[1]);
  const dossierId = m[2] ? Number(m[2]) : null;
  if (!Number.isSafeInteger(driveId) || driveId <= 0) return null;
  if (dossierId !== null && (!Number.isSafeInteger(dossierId) || dossierId <= 0)) return null;
  return { driveId, dossierId };
}

/** Un nom de dossier sûr pour le kDrive : sans barre oblique ni caractère de contrôle, borné. */
export function nomDossierSur(texte: string, max = 80): string {
  const propre = texte
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/[\\/:*?"<>|]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max)
    .replace(/[. ]+$/, "");
  return propre || "Sans titre";
}

/**
 * Où ranger les documents d'un message sur le kDrive, sous le dossier choisi : l'année, puis
 * « AAAA-MM-JJ Titre du message » (les documents déposés sans message : « Documents déposés »).
 */
export function cheminDocuments(m: { titre: string; jour: string; documentsSeuls: boolean }): string {
  const annee = m.jour.slice(0, 4);
  return m.documentsSeuls ? `${annee}/Documents déposés` : `${annee}/${m.jour} ${nomDossierSur(m.titre)}`;
}
