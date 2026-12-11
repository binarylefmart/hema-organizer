import { chiffrer, dechiffrer } from "../crypto";
import { CLES, getSetting, setSetting } from "../settings";
import { lireLienDossier } from "../drive-regles";
import { ErreurDrive, type Fournisseur } from "./commun";

/**
 * **Le kDrive du club** (Infomaniak), où le Bureau peut ranger ses documents au lieu du disque du
 * serveur. Appels écrits d'après la spécification officielle (OpenAPI de developer.infomaniak.com) :
 *
 * - `GET  /2/drive/{drive_id}` — le drive existe et le jeton y a accès ;
 * - `GET  /3/drive/{drive_id}/files/{file_id}` — le dossier choisi existe ;
 * - `POST /3/drive/{drive_id}/upload?total_size&file_name&directory_id&directory_path&conflict=rename`
 *   — envoi en une requête (moins de 1 Go), les sous-dossiers de `directory_path` se créent seuls ;
 * - `GET  /2/drive/{drive_id}/files/{file_id}/download` — le contenu (peut répondre par une redirection) ;
 * - `GET  /3/drive/{drive_id}/files/1/files` — la racine : le dossier des documents communs y est celui
 *   dont la visibilité vaut `is_team_space` ;
 * - `GET  /3/drive/{drive_id}/files/{file_id}/name?name=…`, `POST …/files/{file_id}/directory` — trouver
 *   ou créer « Documents du Bureau ».
 *
 * **Rien n'est jamais effacé du kDrive** (décision du bureau) : c'est l'archive du club. Effacer un
 * message ou un document dans l'application n'y touche pas.
 *
 * Le jeton est un **jeton d'API Infomaniak dédié** (portée `drive`), rangé **chiffré** en base comme le
 * webhook Discord, jamais réaffiché. Aucune fonction ici ne lève avec le jeton dans son message.
 */

const API = "https://api.infomaniak.com";
const DELAI_MS = 60_000;

export type ConfigKdrive = { jeton: string; driveId: number; dossierId: number; nomDossier: string };

/** L'erreur commune aux trois Drive (l'ancien nom reste pour la lisibilité de ce fichier). */
export const ErreurKdrive = ErreurDrive;

/* ───────────────────────────── Réglages ───────────────────────────── */

/** L'accès enregistré, ou `null` (rien d'enregistré, ou illisible : un autre `SESSION_SECRET`). */
export async function getConfigKdrive(): Promise<ConfigKdrive | null> {
  const brut = await getSetting(CLES.bureauKdrive);
  if (!brut) return null;
  const clair = dechiffrer(brut);
  if (!clair) return null;
  try {
    const v = JSON.parse(clair) as Partial<ConfigKdrive>;
    if (typeof v.jeton !== "string" || !v.jeton || !Number.isSafeInteger(v.driveId) || !Number.isSafeInteger(v.dossierId)) return null;
    return { jeton: v.jeton, driveId: v.driveId as number, dossierId: v.dossierId as number, nomDossier: typeof v.nomDossier === "string" ? v.nomDossier : "" };
  } catch {
    return null;
  }
}

export async function setConfigKdrive(c: ConfigKdrive | null): Promise<void> {
  await setSetting(CLES.bureauKdrive, c ? chiffrer(JSON.stringify(c)) : null);
}

/* ───────────────────────────── Appels ───────────────────────────── */

async function appel(c: Pick<ConfigKdrive, "jeton">, methode: string, chemin: string, init: { body?: BodyInit; type?: string } = {}): Promise<Response> {
  let rep: Response;
  try {
    rep = await fetch(`${API}${chemin}`, {
      method: methode,
      headers: { Authorization: `Bearer ${c.jeton}`, ...(init.type ? { "Content-Type": init.type } : {}) },
      body: init.body,
      redirect: "follow",
      signal: AbortSignal.timeout(DELAI_MS),
    });
  } catch {
    throw new ErreurKdrive("Le kDrive ne répond pas (réseau).", null);
  }
  if (!rep.ok) {
    const raison =
      rep.status === 401 ? "jeton refusé" : rep.status === 403 ? "accès refusé à ce drive ou à ce dossier" : rep.status === 404 ? "introuvable" : `erreur ${rep.status}`;
    throw new ErreurKdrive(`kDrive : ${raison}.`, rep.status);
  }
  return rep;
}

async function json<T>(rep: Response): Promise<T> {
  const v = (await rep.json()) as { result?: string; data?: T };
  if (v.result !== "success" || v.data === undefined) throw new ErreurKdrive("kDrive : réponse inattendue.", rep.status);
  return v.data;
}

/**
 * **Vérifier un accès avant de l'enregistrer** : le drive répond, le dossier existe et en est un.
 * Rend le nom du dossier (affiché dans les réglages), ou la raison du refus.
 */
export async function verifierKdrive(c: Omit<ConfigKdrive, "nomDossier">): Promise<{ ok: true; nomDossier: string; nomDrive: string } | { ok: false; raison: string }> {
  try {
    const drive = await json<{ name?: string }>(await appel(c, "GET", `/2/drive/${c.driveId}`));
    const dossier = await json<{ name?: string; type?: string }>(await appel(c, "GET", `/3/drive/${c.driveId}/files/${c.dossierId}`));
    if (dossier.type && dossier.type !== "dir") return { ok: false, raison: "Le lien mène à un fichier : colle le lien d'un dossier." };
    return { ok: true, nomDossier: dossier.name ?? "", nomDrive: drive.name ?? "" };
  } catch (e) {
    return { ok: false, raison: e instanceof ErreurKdrive ? e.message : "kDrive injoignable." };
  }
}

/** **Envoyer** un document dans `chemin` (relatif au dossier choisi) ; rend son identifiant sur le kDrive. */
export async function televerser(c: ConfigKdrive, chemin: string, nom: string, octets: Uint8Array): Promise<number> {
  const q = new URLSearchParams({
    total_size: String(octets.byteLength),
    file_name: nom.slice(0, 255),
    directory_id: String(c.dossierId),
    directory_path: chemin,
    conflict: "rename",
  });
  const corps = new Blob([octets as Uint8Array<ArrayBuffer>]);
  const f = await json<{ id?: number }>(await appel(c, "POST", `/3/drive/${c.driveId}/upload?${q}`, { body: corps, type: "application/octet-stream" }));
  if (!Number.isSafeInteger(f.id)) throw new ErreurKdrive("kDrive : envoi sans identifiant.", null);
  return f.id as number;
}

/**
 * **Le dossier d'un chemin** (« 2026/T4 2026/… ») sous le dossier choisi, chaque étage trouvé ou créé.
 * `memo` garde les identifiants déjà trouvés pendant une même synchronisation.
 */
export async function dossierDuChemin(c: ConfigKdrive, chemin: string, memo: Map<string, number> = new Map()): Promise<number> {
  let parent = c.dossierId;
  let cle = "";
  for (const nom of chemin.split("/").filter(Boolean)) {
    cle = `${cle}/${nom}`;
    const connu = memo.get(cle);
    if (connu) {
      parent = connu;
      continue;
    }
    parent = await sousDossier(c, parent, nom);
    memo.set(cle, parent);
  }
  return parent;
}

/** **Déplacer** un document rangé vers un autre dossier (un nom déjà pris est renommé). */
export async function deplacer(c: ConfigKdrive, fileId: number, dossierId: number): Promise<void> {
  await appel(c, "POST", `/3/drive/${c.driveId}/files/${fileId}/move/${dossierId}`, { body: JSON.stringify({ conflict: "rename" }), type: "application/json" });
}

/**
 * **Régler l'accès depuis le lien du Drive du club** : le lien donne le kDrive (son numéro), le jeton
 * l'ouvre, et les documents vont dans `cheminParDefaut` des documents communs (trouvé ou créé). Rend la
 * configuration à enregistrer, ou la raison du refus — dont « ce n'est pas un kDrive ».
 */
export async function reglerDepuisLien(jeton: string, lienDrive: string, chemin: readonly string[]): Promise<{ ok: true; config: ConfigKdrive } | { ok: false; raison: string }> {
  const lu = lireLienDossier(lienDrive);
  if (!lu) return { ok: false, raison: "le lien du Drive du club n'est pas un kDrive Infomaniak" };
  const d = await dossierParDefaut({ jeton, driveId: lu.driveId }, chemin);
  if (!d.ok) return d;
  const v = await verifierKdrive({ jeton, driveId: lu.driveId, dossierId: d.dossierId });
  if (!v.ok) return v;
  return { ok: true, config: { jeton, driveId: lu.driveId, dossierId: d.dossierId, nomDossier: d.nomDossier } };
}

/** **Rapatrier** le contenu d'un document. */
export async function telecharger(c: ConfigKdrive, fileId: number): Promise<Uint8Array> {
  const rep = await appel(c, "GET", `/2/drive/${c.driveId}/files/${fileId}/download`);
  return new Uint8Array(await rep.arrayBuffer());
}

/**
 * **Le dossier par défaut** : `HEMA_Organizer/Documents_Association` dans les documents communs du
 * kDrive (`cheminParDefaut`), chaque étage trouvé s'il existe, créé sinon. Rend l'identifiant du
 * dernier et le chemin lisible, ou la raison de l'échec.
 */
/** Le sous-dossier `nom` de `parent`, trouvé ou créé. */
async function sousDossier(c: { jeton: string; driveId: number }, parent: number, nom: string): Promise<number> {
  try {
    const deja = await json<{ id: number; type?: string }>(await appel(c, "GET", `/3/drive/${c.driveId}/files/${parent}/name?name=${encodeURIComponent(nom)}`));
    if (deja.type === "dir") return deja.id;
  } catch (e) {
    if (!(e instanceof ErreurKdrive) || e.statut !== 404) throw e;
  }
  const cree = await json<{ id: number }>(await appel(c, "POST", `/3/drive/${c.driveId}/files/${parent}/directory`, { body: JSON.stringify({ name: nom }), type: "application/json" }));
  return cree.id;
}

export async function dossierParDefaut(c: { jeton: string; driveId: number }, chemin: readonly string[]): Promise<{ ok: true; dossierId: number; nomDossier: string } | { ok: false; raison: string }> {
  try {
    const racine = await json<{ id: number; type?: string; visibility?: string; name?: string }[]>(await appel(c, "GET", `/3/drive/${c.driveId}/files/1/files?limit=50`));
    const communs = racine.find((f) => f.visibility === "is_team_space" && f.type !== "file");
    if (!communs) return { ok: false, raison: "Les documents communs du kDrive sont introuvables : colle le lien d'un dossier." };
    let parent = communs.id;
    const noms = [communs.name ?? "Documents communs"];
    for (const nom of chemin) {
      parent = await sousDossier(c, parent, nom);
      noms.push(nom);
    }
    return { ok: true, dossierId: parent, nomDossier: noms.join("/") };
  } catch (e) {
    return { ok: false, raison: e instanceof ErreurKdrive ? e.message : "kDrive injoignable." };
  }
}

/** **Le kDrive vu comme un Drive** : les trois gestes communs, avec la mémoire des dossiers trouvés. */
export function fournisseurKdrive(c: ConfigKdrive): Fournisseur {
  const memo = new Map<string, number>();
  return {
    service: "kdrive",
    televerser: async (chemin, nom, octets) => String(await televerser(c, chemin, nom, octets)),
    telecharger: (id) => telecharger(c, Number(id)),
    deplacer: async (id, chemin) => deplacer(c, Number(id), await dossierDuChemin(c, chemin, memo)),
  };
}
