import { cheminParDefaut, serviceDuLien, type ServiceDrive } from "../drive-regles";
import { identite } from "../identite";
import { CLES, getSetting, setSetting } from "../settings";
import type { Fournisseur } from "./commun";
import { fournisseurGoogle } from "./google";
import { fournisseurKdrive, getConfigKdrive } from "./kdrive";
import { getConfigOAuth } from "./oauth";
import { fournisseurOnedrive } from "./onedrive";

export { ErreurDrive, type Fournisseur } from "./commun";

/**
 * **Le Drive du club, quel qu'il soit** : le lien du Drive du club (réglages du Bureau) dit le service —
 * kDrive, Google Drive, OneDrive —, et le stockage choisi dit si les documents y vont. Un seul lien pour
 * le bouton et le stockage ; un service non connecté laisse les documents sur le serveur.
 */

export type Stockage = "serveur" | "drive";

export async function getStockage(): Promise<Stockage> {
  const v = await getSetting(CLES.bureauStockage);
  return v === "drive" || v === "kdrive" ? "drive" : "serveur";
}

export async function setStockage(s: Stockage): Promise<void> {
  await setSetting(CLES.bureauStockage, s === "drive" ? "drive" : null);
}

/** Le service du lien du Drive du club enregistré, ou `null`. */
export async function serviceDuClub(): Promise<ServiceDrive | null> {
  return serviceDuLien((await getSetting(CLES.lienDrive)) ?? "");
}

/** Ce service est-il connecté (jeton, ou autorisation accordée) ? */
export async function estConnecte(service: ServiceDrive): Promise<boolean> {
  if (service === "kdrive") return (await getConfigKdrive()) !== null;
  return Boolean((await getConfigOAuth(service))?.refreshToken);
}

/** Les gestes d'un service, s'il est connecté. */
export async function fournisseurDe(service: ServiceDrive): Promise<Fournisseur | null> {
  if (service === "kdrive") {
    const c = await getConfigKdrive();
    return c ? fournisseurKdrive(c) : null;
  }
  if (!(await estConnecte(service))) return null;
  const racine = cheminParDefaut((await identite()).nomCourt);
  return service === "google" ? fournisseurGoogle(racine) : fournisseurOnedrive(racine);
}

/** Le Drive où vont les documents maintenant : stockage « Drive » choisi, lien reconnu, service connecté. */
export async function fournisseurActif(): Promise<Fournisseur | null> {
  if ((await getStockage()) !== "drive") return null;
  const service = await serviceDuClub();
  return service ? fournisseurDe(service) : null;
}
