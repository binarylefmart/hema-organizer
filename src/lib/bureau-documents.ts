/**
 * **Documents du Bureau : ce qu'on accepte, et comment on le nomme.** Module pur (ni base ni disque),
 * testable seul.
 *
 * Même doctrine que les affiches (`src/lib/affiches.ts`) : **on ne croit jamais le navigateur**. Le
 * format se juge sur les octets de tête ; l'extension du nom ne sert qu'à départager les formats qui
 * partagent une même enveloppe (un `.docx`, un `.xlsx` et un `.odt` sont tous des archives ZIP). Un
 * fichier dont les octets ne correspondent pas à l'extension annoncée est refusé — un exécutable
 * renommé `.pdf` ne passe pas, un ZIP renommé `.docx` non plus s'il n'est pas un ZIP.
 *
 * Le SVG et le HTML sont refusés : ce sont des documents qui portent du script, et ils seraient
 * servis depuis notre propre origine.
 */

export type FormatDocument = {
  /** Type MIME rendu au téléchargement */
  type: string;
  /** Extension du fichier rangé sur le disque */
  extension: string;
  /** Le navigateur peut l'afficher sans danger (PDF, images) : servi `inline`, sinon en pièce jointe */
  affichable: boolean;
};

const PDF: FormatDocument = { type: "application/pdf", extension: "pdf", affichable: true };

/** Formats bureautiques dans une archive ZIP, départagés par l'extension. */
const FORMATS_ZIP: Record<string, FormatDocument> = {
  docx: { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", extension: "docx", affichable: false },
  xlsx: { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", extension: "xlsx", affichable: false },
  pptx: { type: "application/vnd.openxmlformats-officedocument.presentationml.presentation", extension: "pptx", affichable: false },
  odt: { type: "application/vnd.oasis.opendocument.text", extension: "odt", affichable: false },
  ods: { type: "application/vnd.oasis.opendocument.spreadsheet", extension: "ods", affichable: false },
  odp: { type: "application/vnd.oasis.opendocument.presentation", extension: "odp", affichable: false },
};

/** Anciens formats Office (enveloppe OLE). */
const FORMATS_OLE: Record<string, FormatDocument> = {
  doc: { type: "application/msword", extension: "doc", affichable: false },
  xls: { type: "application/vnd.ms-excel", extension: "xls", affichable: false },
  ppt: { type: "application/vnd.ms-powerpoint", extension: "ppt", affichable: false },
};

const FORMATS_TEXTE: Record<string, FormatDocument> = {
  txt: { type: "text/plain; charset=utf-8", extension: "txt", affichable: false },
  csv: { type: "text/csv; charset=utf-8", extension: "csv", affichable: false },
};

function commencePar(octets: Uint8Array, attendus: number[], decalage = 0): boolean {
  if (octets.length < decalage + attendus.length) return false;
  return attendus.every((v, i) => octets[decalage + i] === v);
}

/** Extension du nom donné, en minuscules, sans le point ("" s'il n'y en a pas). */
export function extensionDuNom(nom: string): string {
  const point = nom.lastIndexOf(".");
  return point > 0 ? nom.slice(point + 1).toLowerCase() : "";
}

/** Du texte lisible : UTF-8 valide et aucun octet nul (un binaire renommé `.txt` n'en est pas). */
function estTexte(octets: Uint8Array): boolean {
  if (octets.includes(0)) return false;
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(octets);
    return true;
  } catch {
    return false;
  }
}

/**
 * Le format d'un document, d'après ses octets **et** son extension, ou `null` s'il est refusé.
 */
export function formatDocument(octets: Uint8Array, nom: string): FormatDocument | null {
  const ext = extensionDuNom(nom);
  if (commencePar(octets, [0x25, 0x50, 0x44, 0x46, 0x2d])) return ext === "pdf" ? PDF : null; // %PDF-
  if (commencePar(octets, [0xff, 0xd8, 0xff])) return ext === "jpg" || ext === "jpeg" ? { type: "image/jpeg", extension: "jpg", affichable: true } : null;
  if (commencePar(octets, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    return ext === "png" ? { type: "image/png", extension: "png", affichable: true } : null;
  if (commencePar(octets, [0x52, 0x49, 0x46, 0x46]) && commencePar(octets, [0x57, 0x45, 0x42, 0x50], 8)) {
    return ext === "webp" ? { type: "image/webp", extension: "webp", affichable: true } : null;
  }
  if (commencePar(octets, [0x50, 0x4b, 0x03, 0x04])) return FORMATS_ZIP[ext] ?? null; // PK..
  if (commencePar(octets, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) return FORMATS_OLE[ext] ?? null;
  if (FORMATS_TEXTE[ext] && octets.length > 0 && estTexte(octets)) return FORMATS_TEXTE[ext];
  return null;
}

/** Longueur maximale d'un nom de document rendu à l'écran et au téléchargement. */
export const NOM_DOCUMENT_MAX = 120;

/**
 * Le nom d'origine, rendu présentable et inoffensif : sans dossier, sans caractère de contrôle ni
 * séparateur de chemin, borné en longueur **en gardant l'extension**. Un nom vide devient
 * « document.<ext> ».
 */
export function nettoyerNomDocument(nom: string, extension: string): string {
  const base = (nom.split(/[\\/]/).pop() ?? "")
    .replace(/[\u0000-\u001f\u007f"<>|:*?]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const sansExt = base.toLowerCase().endsWith(`.${extension}`) ? base.slice(0, -(extension.length + 1)) : base.replace(/\.[^.]*$/, "");
  const coupe = sansExt.slice(0, NOM_DOCUMENT_MAX - extension.length - 1).trim() || "document";
  return `${coupe}.${extension}`;
}

/** Nom rangé sur le disque : l'empreinte SHA-256 du contenu et une extension connue, rien d'autre. */
export const NOM_FICHIER_DOCUMENT = /^[a-f0-9]{64}\.(pdf|jpg|png|webp|docx|xlsx|pptx|odt|ods|odp|doc|xls|ppt|txt|csv)$/;

/**
 * En-tête `Content-Disposition` : un repli ASCII pour les vieux navigateurs, et le vrai nom en
 * UTF-8 (`filename*`, RFC 6266) — « Compte-rendu AG été.pdf » garde ses accents.
 */
export function dispositionDocument(nom: string, affichable: boolean): string {
  const ascii = nom
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[^\x20-\x7e]/g, "_")
    .replace(/["\\]/g, "_");
  return `${affichable ? "inline" : "attachment"}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(nom)}`;
}

/** « 1,2 Mo », « 340 ko » : la taille telle qu'on la lit. */
export function libelleTaille(octets: number): string {
  if (octets >= 1024 * 1024) return `${(octets / (1024 * 1024)).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} Mo`;
  return `${Math.max(1, Math.round(octets / 1024))} ko`;
}

/** Les façons de choisir à qui part un message. */
export const CIBLES_MESSAGE = ["TOUS", "BUREAU", "INSTRUCTEURS", "PERIODE", "ABSENTS", "CHOIX"] as const;
export type CibleMessage = (typeof CIBLES_MESSAGE)[number];

export const LIBELLES_CIBLE: Record<CibleMessage, string> = {
  TOUS: "Tout le monde",
  BUREAU: "Le bureau de l'association",
  INSTRUCTEURS: "Les instructeurs",
  PERIODE: "Les inscrits d'une période",
  ABSENTS: "Ceux qui ne sont pas venus depuis un moment",
  CHOIX: "Des personnes choisies",
};

export function estCibleMessage(v: unknown): v is CibleMessage {
  return typeof v === "string" && (CIBLES_MESSAGE as readonly string[]).includes(v);
}

/** « Pas venus depuis… » : aucun « Présent » sur les cours donnés pendant ces jours-là. */
export const ABSENCE_JOURS = [14, 30, 60] as const;
export function lireAbsenceJours(v: unknown): number {
  const n = Number(v);
  return (ABSENCE_JOURS as readonly number[]).includes(n) ? n : 30;
}

/** La cible en une phrase, pour l'écran de le groupe Bureau (« à tout le monde (12) »). */
export function phraseCible(cible: CibleMessage, param: string, nomPeriode: string | null, nombre: number): string {
  if (cible === "TOUS") return `à tout le monde (${nombre})`;
  if (cible === "BUREAU") return `au bureau (${nombre})`;
  if (cible === "INSTRUCTEURS") return `aux instructeurs (${nombre})`;
  if (cible === "PERIODE") return `aux inscrits de ${nomPeriode ?? "la période"} (${nombre})`;
  if (cible === "ABSENTS") return `à ceux qui ne sont pas venus depuis ${lireAbsenceJours(param)} jours (${nombre})`;
  return `à ${nombre} personne${nombre > 1 ? "s" : ""}`;
}

/* ───────────────────────────── Catégories ───────────────────────────── */

export const CATEGORIES_MESSAGE = ["GENERAL", "AG", "COMPTES", "REGLEMENT", "STAGES", "AUTRE"] as const;
export type CategorieMessage = (typeof CATEGORIES_MESSAGE)[number];

export const LIBELLES_CATEGORIE: Record<CategorieMessage, string> = {
  GENERAL: "Vie du club",
  AG: "Assemblée générale",
  COMPTES: "Comptes et cotisations",
  REGLEMENT: "Statuts et règlement",
  STAGES: "Stages et événements",
  AUTRE: "Autre",
};

export function lireCategorie(v: unknown): CategorieMessage {
  return typeof v === "string" && (CATEGORIES_MESSAGE as readonly string[]).includes(v) ? (v as CategorieMessage) : "GENERAL";
}

/* ───────────────────────────── Statuts ───────────────────────────── */

export const STATUTS_MESSAGE = ["BROUILLON", "PROGRAMME", "PUBLIE"] as const;
export type StatutMessage = (typeof STATUTS_MESSAGE)[number];

/** Longueur maximale d'une réponse de membre. */
export const REPONSE_BUREAU_MAX = 1000;
/** Délai minimal entre deux relances d'une même personne pour sa confirmation de lecture. */
export const RELANCE_DELAI_MS = 24 * 60 * 60 * 1000;

/** Les canaux gardés en base ("email,push") relus sans jamais lever. */
export function lireCanaux(v: string | null | undefined): CanalBureau[] {
  const liste = (v ?? "").split(",").map((c) => c.trim());
  return CANAUX_BUREAU.filter((c) => liste.includes(c));
}

/* ───────────────────────────── Canaux de notification ───────────────────────────── */

/** Les canaux qu'on peut cocher à l'envoi d'un message du Bureau (ceux de `message_bureau`). */
export const CANAUX_BUREAU = ["email", "push", "discord", "telegram"] as const;
export type CanalBureau = (typeof CANAUX_BUREAU)[number];

export const LIBELLES_CANAL_BUREAU: Record<CanalBureau, string> = {
  email: "Email",
  push: "Notification sur le téléphone",
  discord: "Salon Discord",
  telegram: "Groupe Telegram",
};

/** Les salons sont lus par tout le club : ils ne portent qu'un message adressé à tout le monde. */
export const CANAUX_SALON: readonly CanalBureau[] = ["discord", "telegram"];

/**
 * Les canaux réellement retenus pour un envoi : ceux que l'auteur a cochés, connus, et — pour les
 * salons — seulement si le message s'adresse à tout le monde. La matrice du club et l'état des
 * canaux se jugent ensuite, au moment d'envoyer (`envoiPossible`).
 */
export function canauxRetenus(coches: readonly unknown[], cible: CibleMessage): CanalBureau[] {
  return CANAUX_BUREAU.filter((c) => coches.includes(c) && (cible === "TOUS" || !CANAUX_SALON.includes(c)));
}

/** Recherche dans une liste de personnes : sans accents ni majuscules, sur chaque mot tapé. */
export function correspond(nom: string, recherche: string): boolean {
  const simple = (t: string) =>
    t
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .toLowerCase();
  const n = simple(nom);
  return simple(recherche)
    .split(/\s+/)
    .filter(Boolean)
    .every((mot) => n.includes(mot));
}
