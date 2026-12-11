import { appelDrive, ErreurDrive, etages, type Fournisseur } from "./commun";
import { jetonAcces } from "./oauth";

/**
 * **Google Drive** (API Drive v3), portée `drive.file` : l'application ne voit **que** ce qu'elle a
 * créé — son dossier (`HEMA_Organizer/Documents_Association`, à la racine de « Mon Drive » du compte
 * connecté) et ce qu'il contient. Pour que le club y accède, on **partage** ce dossier dans Google Drive.
 *
 * - dossiers : `GET /drive/v3/files?q=…` (nom, type dossier, parent, pas à la corbeille), `POST /drive/v3/files` ;
 * - envoi : `POST /upload/drive/v3/files?uploadType=resumable` puis `PUT` du contenu (au-delà de 5 Mo, l'envoi
 *   « multipart » n'est plus permis) ;
 * - lecture : `GET /drive/v3/files/{id}?alt=media` ; déplacement : `PATCH /drive/v3/files/{id}?addParents&removeParents`.
 */

const API = "https://www.googleapis.com/drive/v3";
const ENVOI = "https://www.googleapis.com/upload/drive/v3";
const DOSSIER = "application/vnd.google-apps.folder";
const NOM = "Google Drive";

const echapper = (s: string) => s.replace(/\\/g, "\\\\").replace(/'/g, "\\'");

export function fournisseurGoogle(racine: readonly string[]): Fournisseur {
  const memo = new Map<string, string>();

  async function sousDossier(jeton: string, parent: string, nom: string): Promise<string> {
    const q = `name = '${echapper(nom)}' and mimeType = '${DOSSIER}' and '${echapper(parent)}' in parents and trashed = false`;
    const trouve = (await (await appelDrive(NOM, `${API}/files?${new URLSearchParams({ q, fields: "files(id)", pageSize: "1" })}`, { jeton })).json()) as { files?: { id: string }[] };
    if (trouve.files?.[0]?.id) return trouve.files[0].id;
    const cree = (await (
      await appelDrive(NOM, `${API}/files?fields=id`, { methode: "POST", jeton, corps: JSON.stringify({ name: nom, mimeType: DOSSIER, parents: [parent] }), type: "application/json" })
    ).json()) as { id?: string };
    if (!cree.id) throw new ErreurDrive(`${NOM} : dossier non créé.`, null);
    return cree.id;
  }

  async function dossier(jeton: string, chemin: string): Promise<string> {
    let parent = "root";
    let cle = "";
    for (const nom of [...racine, ...etages(chemin)]) {
      cle = `${cle}/${nom}`;
      parent = memo.get(cle) ?? (await sousDossier(jeton, parent, nom));
      memo.set(cle, parent);
    }
    return parent;
  }

  return {
    service: "google",
    async televerser(chemin, nom, octets) {
      const jeton = await jetonAcces("google");
      const parent = await dossier(jeton, chemin);
      const session = await appelDrive(NOM, `${ENVOI}/files?uploadType=resumable&fields=id`, {
        methode: "POST",
        jeton,
        corps: JSON.stringify({ name: nom, parents: [parent] }),
        type: "application/json; charset=UTF-8",
        entetes: { "X-Upload-Content-Length": String(octets.byteLength) },
      });
      const adresse = session.headers.get("location");
      if (!adresse || !adresse.startsWith("https://www.googleapis.com/")) throw new ErreurDrive(`${NOM} : envoi refusé.`, null);
      const f = (await (await appelDrive(NOM, adresse, { methode: "PUT", jeton, corps: new Blob([octets as Uint8Array<ArrayBuffer>]) })).json()) as { id?: string };
      if (!f.id) throw new ErreurDrive(`${NOM} : envoi sans identifiant.`, null);
      return f.id;
    },
    async telecharger(id) {
      const jeton = await jetonAcces("google");
      return new Uint8Array(await (await appelDrive(NOM, `${API}/files/${encodeURIComponent(id)}?alt=media`, { jeton })).arrayBuffer());
    },
    async deplacer(id, chemin) {
      const jeton = await jetonAcces("google");
      const parent = await dossier(jeton, chemin);
      const actuel = (await (await appelDrive(NOM, `${API}/files/${encodeURIComponent(id)}?fields=parents`, { jeton })).json()) as { parents?: string[] };
      const q = new URLSearchParams({ addParents: parent, removeParents: (actuel.parents ?? []).filter((p) => p !== parent).join(","), fields: "id" });
      await appelDrive(NOM, `${API}/files/${encodeURIComponent(id)}?${q}`, { methode: "PATCH", jeton, corps: "{}", type: "application/json" });
    },
  };
}
