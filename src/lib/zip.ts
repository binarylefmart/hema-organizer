/**
 * **Une archive ZIP sans compression** (méthode « stockée »), pour « Tout télécharger » au Bureau.
 *
 * Pas de dépendance ajoutée pour ça : un ZIP stocké, c'est un en-tête local par fichier, ses octets,
 * puis un répertoire central — le tout lisible par Windows, macOS, Android et iOS. Ne pas compresser
 * ne coûte presque rien ici : les PDF, images et documents Office sont déjà compressés.
 *
 * Les noms sont en UTF-8 (drapeau 11 posé) : « Compte rendu été.pdf » garde ses accents. Limites
 * assumées (bien au-delà de ce qu'un message porte) : moins de 4 Go, moins de 65 535 fichiers.
 */

const TABLE_CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(octets: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < octets.length; i++) c = TABLE_CRC[(c ^ octets[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Date et heure au format DOS (celui des ZIP). */
function dateDos(d: Date): { heure: number; jour: number } {
  return {
    heure: (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2),
    jour: ((Math.max(1980, d.getFullYear()) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
  };
}

export type FichierZip = { nom: string; octets: Uint8Array };

/** Assemble l'archive. Les noms en double reçoivent « (2) », « (3) »… avant leur extension. */
export function creerZip(fichiers: readonly FichierZip[], quand = new Date()): Uint8Array {
  const { heure, jour } = dateDos(quand);
  const vus = new Set<string>();
  const morceaux: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let position = 0;
  for (const f of fichiers) {
    const nom = nomUnique(f.nom, vus);
    const nomOctets = new TextEncoder().encode(nom);
    const crc = crc32(f.octets);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true); // version nécessaire
    local.setUint16(6, 0x0800, true); // noms en UTF-8
    local.setUint16(8, 0, true); // stocké
    local.setUint16(10, heure, true);
    local.setUint16(12, jour, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, f.octets.length, true);
    local.setUint32(22, f.octets.length, true);
    local.setUint16(26, nomOctets.length, true);
    local.setUint16(28, 0, true);
    morceaux.push(new Uint8Array(local.buffer), nomOctets, f.octets);

    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true);
    c.setUint16(4, 20, true);
    c.setUint16(6, 20, true);
    c.setUint16(8, 0x0800, true);
    c.setUint16(10, 0, true);
    c.setUint16(12, heure, true);
    c.setUint16(14, jour, true);
    c.setUint32(16, crc, true);
    c.setUint32(20, f.octets.length, true);
    c.setUint32(24, f.octets.length, true);
    c.setUint16(28, nomOctets.length, true);
    c.setUint32(42, position, true);
    central.push(new Uint8Array(c.buffer), nomOctets);
    position += 30 + nomOctets.length + f.octets.length;
  }
  const tailleCentral = central.reduce((s, m) => s + m.length, 0);
  const fin = new DataView(new ArrayBuffer(22));
  fin.setUint32(0, 0x06054b50, true);
  fin.setUint16(8, fichiers.length, true);
  fin.setUint16(10, fichiers.length, true);
  fin.setUint32(12, tailleCentral, true);
  fin.setUint32(16, position, true);
  const tout = [...morceaux, ...central, new Uint8Array(fin.buffer)];
  const sortie = new Uint8Array(tout.reduce((s, m) => s + m.length, 0));
  let i = 0;
  for (const m of tout) {
    sortie.set(m, i);
    i += m.length;
  }
  return sortie;
}

function nomUnique(nom: string, vus: Set<string>): string {
  let candidat = nom;
  const point = nom.lastIndexOf("/") < nom.lastIndexOf(".") ? nom.lastIndexOf(".") : -1;
  for (let n = 2; vus.has(candidat.toLowerCase()); n++) {
    candidat = point > 0 ? `${nom.slice(0, point)} (${n})${nom.slice(point)}` : `${nom} (${n})`;
  }
  vus.add(candidat.toLowerCase());
  return candidat;
}
