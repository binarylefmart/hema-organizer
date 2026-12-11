import type { ServiceDrive } from "../drive-regles";

/**
 * **Ce que les trois Drive savent faire** pour le Bureau — kDrive, Google Drive, OneDrive —, sous la
 * même forme : ranger un document dans un chemin (catégorie / année / période / message, sous le dossier
 * de l'application), le rapatrier, le déplacer quand son rangement change. **Aucun ne sait effacer** :
 * rien n'est jamais effacé du Drive du club (décision du bureau).
 */
export type Fournisseur = {
  service: ServiceDrive;
  /** Envoie un document dans `chemin` (créé au besoin) ; rend son identifiant sur le Drive. */
  televerser(chemin: string, nom: string, octets: Uint8Array): Promise<string>;
  telecharger(id: string): Promise<Uint8Array>;
  /** Déplace un document rangé vers `chemin` (créé au besoin). */
  deplacer(id: string, chemin: string): Promise<void>;
};

export class ErreurDrive extends Error {
  constructor(
    message: string,
    readonly statut: number | null,
  ) {
    super(message);
  }
}

const DELAI_MS = 60_000;

/**
 * Un appel HTTP vers un Drive : délai borné, jeton en en-tête, et une erreur **sans jamais le jeton**
 * dans son message (le statut suffit à dire ce qui ne va pas).
 */
export async function appelDrive(
  service: string,
  url: string,
  init: { methode?: string; jeton?: string; corps?: BodyInit; type?: string; entetes?: Record<string, string> } = {},
): Promise<Response> {
  let rep: Response;
  try {
    rep = await fetch(url, {
      method: init.methode ?? "GET",
      headers: {
        ...(init.jeton ? { Authorization: `Bearer ${init.jeton}` } : {}),
        ...(init.type ? { "Content-Type": init.type } : {}),
        ...(init.entetes ?? {}),
      },
      body: init.corps,
      redirect: "follow",
      signal: AbortSignal.timeout(DELAI_MS),
    });
  } catch {
    throw new ErreurDrive(`${service} ne répond pas (réseau).`, null);
  }
  if (!rep.ok) {
    const raison =
      rep.status === 401 ? "accès refusé (jeton ou autorisation expirés ?)" : rep.status === 403 ? "accès refusé à ce dossier" : rep.status === 404 ? "introuvable" : `erreur ${rep.status}`;
    throw new ErreurDrive(`${service} : ${raison}.`, rep.status);
  }
  return rep;
}

/** Le chemin découpé en étages (« a/b/c » → ["a", "b", "c"]). */
export const etages = (chemin: string) => chemin.split("/").filter(Boolean);
