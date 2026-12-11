import { appelDrive, ErreurDrive, etages, type Fournisseur } from "./commun";
import { jetonAcces } from "./oauth";

/**
 * **OneDrive** (Microsoft Graph), portée `Files.ReadWrite` : le dossier de l'application
 * (`HEMA_Organizer/Documents_Association`) est créé à la racine du OneDrive du compte connecté. Pour
 * que le club y accède, on **partage** ce dossier dans OneDrive.
 *
 * - dossiers : `GET /me/drive/items/{parent}/children?$filter=name eq '…'`, `POST …/children` ;
 * - envoi : `POST /me/drive/items/{dossier}:/{nom}:/createUploadSession` puis `PUT` du contenu en un
 *   morceau (l'envoi direct est limité à 4 Mo) ;
 * - lecture : `GET /me/drive/items/{id}/content` ; déplacement : `PATCH /me/drive/items/{id}` (parentReference).
 */

const API = "https://graph.microsoft.com/v1.0/me/drive";
const NOM = "OneDrive";

const echapper = (s: string) => s.replace(/'/g, "''");

export function fournisseurOnedrive(racine: readonly string[]): Fournisseur {
  const memo = new Map<string, string>();

  async function sousDossier(jeton: string, parent: string, nom: string): Promise<string> {
    const base = parent === "root" ? `${API}/root` : `${API}/items/${encodeURIComponent(parent)}`;
    const trouve = (await (await appelDrive(NOM, `${base}/children?${new URLSearchParams({ $filter: `name eq '${echapper(nom)}'`, $select: "id,folder" })}`, { jeton })).json()) as {
      value?: { id: string; folder?: unknown }[];
    };
    const deja = trouve.value?.find((x) => x.folder);
    if (deja) return deja.id;
    const cree = (await (
      await appelDrive(NOM, `${base}/children`, {
        methode: "POST",
        jeton,
        corps: JSON.stringify({ name: nom, folder: {}, "@microsoft.graph.conflictBehavior": "rename" }),
        type: "application/json",
      })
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
    service: "onedrive",
    async televerser(chemin, nom, octets) {
      const jeton = await jetonAcces("onedrive");
      const parent = await dossier(jeton, chemin);
      const session = (await (
        await appelDrive(NOM, `${API}/items/${encodeURIComponent(parent)}:/${encodeURIComponent(nom)}:/createUploadSession`, {
          methode: "POST",
          jeton,
          corps: JSON.stringify({ item: { "@microsoft.graph.conflictBehavior": "rename" } }),
          type: "application/json",
        })
      ).json()) as { uploadUrl?: string };
      if (!session.uploadUrl?.startsWith("https://")) throw new ErreurDrive(`${NOM} : envoi refusé.`, null);
      const n = octets.byteLength;
      // L'adresse d'envoi porte sa propre autorisation : on n'y joint pas le jeton.
      const f = (await (
        await appelDrive(NOM, session.uploadUrl, { methode: "PUT", corps: new Blob([octets as Uint8Array<ArrayBuffer>]), entetes: { "Content-Range": `bytes 0-${n - 1}/${n}` } })
      ).json()) as { id?: string };
      if (!f.id) throw new ErreurDrive(`${NOM} : envoi sans identifiant.`, null);
      return f.id;
    },
    async telecharger(id) {
      const jeton = await jetonAcces("onedrive");
      return new Uint8Array(await (await appelDrive(NOM, `${API}/items/${encodeURIComponent(id)}/content`, { jeton })).arrayBuffer());
    },
    async deplacer(id, chemin) {
      const jeton = await jetonAcces("onedrive");
      const parent = await dossier(jeton, chemin);
      await appelDrive(NOM, `${API}/items/${encodeURIComponent(id)}?@microsoft.graph.conflictBehavior=rename`, {
        methode: "PATCH",
        jeton,
        corps: JSON.stringify({ parentReference: { id: parent } }),
        type: "application/json",
      });
    },
  };
}
