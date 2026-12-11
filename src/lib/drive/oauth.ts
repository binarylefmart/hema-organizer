import { signPayload, verifySignedPayload } from "../auth/tokens";
import { chiffrer, dechiffrer } from "../crypto";
import { baseUrl, env } from "../env";
import { CLES, getSetting, setSetting } from "../settings";
import { appelDrive, ErreurDrive } from "./commun";

/**
 * **La connexion par autorisation** de Google Drive et de OneDrive (OAuth 2.0, code d'autorisation).
 *
 * Chaque club déclare **sa** propre application chez Google (Google Cloud Console) ou chez Microsoft
 * (inscription d'application) — gratuit — et colle ici son identifiant et son secret ; puis « Connecter »
 * ouvre la page d'autorisation du service, qui revient sur `/admin/bureau/drive/<service>` avec un code.
 * Ce retour **montre** ce qui va être enregistré et attend un appui (POST) : aucune écriture sur un GET.
 *
 * Portées minimales : `drive.file` chez Google (l'application ne voit **que** les fichiers qu'elle crée),
 * `Files.ReadWrite` chez Microsoft. Tout est rangé **chiffré** ; les jetons d'accès se renouvellent seuls.
 */

export type ServiceOAuth = "google" | "onedrive";

export type ConfigOAuth = {
  clientId: string;
  clientSecret: string;
  /** Vide tant que la connexion n'a pas été faite */
  refreshToken: string;
  accessToken: string;
  /** Échéance du jeton d'accès (ms) */
  expireLe: number;
};

const CLE: Record<ServiceOAuth, string> = { google: CLES.bureauGoogle, onedrive: CLES.bureauOnedrive };

const FOURNISSEUR = {
  google: {
    autorisation: "https://accounts.google.com/o/oauth2/v2/auth",
    jeton: "https://oauth2.googleapis.com/token",
    portee: "https://www.googleapis.com/auth/drive.file",
    extra: { access_type: "offline", prompt: "consent" } as Record<string, string>,
  },
  onedrive: {
    autorisation: "https://login.microsoftonline.com/common/oauth2/v2.0/authorize",
    jeton: "https://login.microsoftonline.com/common/oauth2/v2.0/token",
    portee: "offline_access Files.ReadWrite",
    extra: { response_mode: "query" } as Record<string, string>,
  },
} as const;

export const NOM_OAUTH: Record<ServiceOAuth, string> = { google: "Google Drive", onedrive: "OneDrive" };

/** L'adresse de retour à déclarer chez le service (affichée dans l'écran, à recopier telle quelle). */
export function adresseRetour(service: ServiceOAuth): string {
  return `${baseUrl()}/admin/bureau/drive/${service}`;
}

export async function getConfigOAuth(service: ServiceOAuth): Promise<ConfigOAuth | null> {
  const brut = await getSetting(CLE[service]);
  if (!brut) return null;
  const clair = dechiffrer(brut);
  if (!clair) return null;
  try {
    const v = JSON.parse(clair) as Partial<ConfigOAuth>;
    if (typeof v.clientId !== "string" || !v.clientId || typeof v.clientSecret !== "string") return null;
    return {
      clientId: v.clientId,
      clientSecret: v.clientSecret,
      refreshToken: typeof v.refreshToken === "string" ? v.refreshToken : "",
      accessToken: typeof v.accessToken === "string" ? v.accessToken : "",
      expireLe: typeof v.expireLe === "number" ? v.expireLe : 0,
    };
  } catch {
    return null;
  }
}

export async function setConfigOAuth(service: ServiceOAuth, c: ConfigOAuth | null): Promise<void> {
  await setSetting(CLE[service], c ? chiffrer(JSON.stringify(c)) : null);
}

/* ───────────────────────────── Le parcours d'autorisation ───────────────────────────── */

const ETAT_MS = 15 * 60_000;

/** Le `state` : signé, lié au compte qui connecte et au service, valable quinze minutes. */
export function etatOAuth(service: ServiceOAuth, userId: string, now = Date.now()): string {
  return signPayload({ s: service, uid: userId, exp: now + ETAT_MS }, env().SESSION_SECRET, "oauth-drive");
}

export function lireEtatOAuth(etat: string, service: ServiceOAuth, userId: string, now = Date.now()): boolean {
  const v = verifySignedPayload<{ s: string; uid: string; exp: number }>(etat, env().SESSION_SECRET, "oauth-drive");
  return Boolean(v && v.s === service && v.uid === userId && typeof v.exp === "number" && v.exp > now);
}

/** L'adresse de la page d'autorisation du service. */
export function urlAutorisation(service: ServiceOAuth, clientId: string, etat: string): string {
  const f = FOURNISSEUR[service];
  const q = new URLSearchParams({ client_id: clientId, redirect_uri: adresseRetour(service), response_type: "code", scope: f.portee, state: etat, ...f.extra });
  return `${f.autorisation}?${q}`;
}

type ReponseJeton = { access_token?: string; refresh_token?: string; expires_in?: number };

async function demanderJeton(service: ServiceOAuth, corps: Record<string, string>): Promise<ReponseJeton> {
  const rep = await appelDrive(NOM_OAUTH[service], FOURNISSEUR[service].jeton, {
    methode: "POST",
    corps: new URLSearchParams(corps).toString(),
    type: "application/x-www-form-urlencoded",
  });
  return (await rep.json()) as ReponseJeton;
}

/** **Échanger le code** reçu au retour contre les jetons, et les enregistrer. */
export async function terminerConnexion(service: ServiceOAuth, code: string): Promise<void> {
  const c = await getConfigOAuth(service);
  if (!c) throw new ErreurDrive(`${NOM_OAUTH[service]} : identifiants absents.`, null);
  const r = await demanderJeton(service, {
    grant_type: "authorization_code",
    code,
    client_id: c.clientId,
    client_secret: c.clientSecret,
    redirect_uri: adresseRetour(service),
    ...(service === "onedrive" ? { scope: FOURNISSEUR.onedrive.portee } : {}),
  });
  if (!r.access_token || !r.refresh_token) throw new ErreurDrive(`${NOM_OAUTH[service]} : autorisation incomplète (pas de jeton de renouvellement).`, null);
  await setConfigOAuth(service, { ...c, refreshToken: r.refresh_token, accessToken: r.access_token, expireLe: Date.now() + (r.expires_in ?? 3600) * 1000 });
}

/** **Un jeton d'accès valable**, renouvelé s'il expire dans la minute (Microsoft change aussi le jeton de renouvellement). */
export async function jetonAcces(service: ServiceOAuth): Promise<string> {
  const c = await getConfigOAuth(service);
  if (!c?.refreshToken) throw new ErreurDrive(`${NOM_OAUTH[service]} n'est pas connecté.`, null);
  if (c.accessToken && c.expireLe > Date.now() + 60_000) return c.accessToken;
  const r = await demanderJeton(service, {
    grant_type: "refresh_token",
    refresh_token: c.refreshToken,
    client_id: c.clientId,
    client_secret: c.clientSecret,
    ...(service === "onedrive" ? { scope: FOURNISSEUR.onedrive.portee } : {}),
  });
  if (!r.access_token) throw new ErreurDrive(`${NOM_OAUTH[service]} : renouvellement refusé — reconnecte-le.`, null);
  await setConfigOAuth(service, { ...c, accessToken: r.access_token, refreshToken: r.refresh_token || c.refreshToken, expireLe: Date.now() + (r.expires_in ?? 3600) * 1000 });
  return r.access_token;
}
