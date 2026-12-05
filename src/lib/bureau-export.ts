/**
 * **Exporter un message du Bureau** — module pur : le message en page HTML autonome (lisible hors de
 * l'application, imprimable en PDF depuis le navigateur) et en texte brut, plus le nom des fichiers.
 *
 * C'est ce qu'on copie sur le Drive du club avant que l'archive soit effacée. Tout ce qui vient d'une
 * saisie est **échappé** : le fichier s'ouvre hors de l'application, sans sa CSP.
 */

export type MessageExporte = {
  titre: string;
  corps: string;
  auteur: string;
  /** « à tout le monde (12) »… (vide pour un membre : il ne voit pas la liste) */
  destinataires: string;
  categorie: string;
  publieLe: string;
  modifieLe: string | null;
  documents: { nom: string; taille: string }[];
  reponses: { auteur: string; date: string; texte: string }[];
};

function echapper(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

const paragraphes = (texte: string) => echapper(texte).replace(/\r?\n/g, "<br>");

/** Le nom de base des fichiers exportés : « 2026-12-03 Compte rendu de l'AG ». */
export function nomExport(titre: string, dateIso: string): string {
  const propre = titre
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
  return `${dateIso.slice(0, 10)} ${propre || "message"}`.trim();
}

export function messageEnHtml(m: MessageExporte, nomClub: string): string {
  const lignes = [
    `<p class="meta">${echapper(m.auteur)} · ${echapper(m.publieLe)}${m.modifieLe ? ` · modifié le ${echapper(m.modifieLe)}` : ""}</p>`,
    `<p class="meta">${echapper(m.categorie)}${m.destinataires ? ` · ${echapper(m.destinataires)}` : ""}</p>`,
    m.corps ? `<div class="corps">${paragraphes(m.corps)}</div>` : "",
    m.documents.length
      ? `<h2>Documents joints</h2><ul>${m.documents.map((d) => `<li>${echapper(d.nom)} <span class="meta">(${echapper(d.taille)})</span></li>`).join("")}</ul>`
      : "",
    m.reponses.length
      ? `<h2>Réponses</h2>${m.reponses.map((r) => `<div class="reponse"><p class="meta"><strong>${echapper(r.auteur)}</strong> · ${echapper(r.date)}</p><p>${paragraphes(r.texte)}</p></div>`).join("")}`
      : "",
  ];
  return `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${echapper(m.titre)}</title>
<style>body{font-family:system-ui,sans-serif;max-width:46rem;margin:2rem auto;padding:0 1rem;color:#222;line-height:1.5}
h1{font-size:1.6rem;margin-bottom:.25rem}h2{font-size:1.15rem;margin-top:1.5rem}.meta{color:#666;font-size:.9rem;margin:.2rem 0}
.corps{margin-top:1rem;font-size:1.05rem}.reponse{background:#f4f1ec;border-radius:.6rem;padding:.5rem .8rem;margin:.5rem 0}
footer{margin-top:2rem;color:#888;font-size:.8rem;border-top:1px solid #ddd;padding-top:.5rem}</style></head>
<body><h1>${echapper(m.titre)}</h1>
${lignes.filter(Boolean).join("\n")}
<footer>Message du Bureau — ${echapper(nomClub)}</footer>
</body></html>
`;
}

export function messageEnTexte(m: MessageExporte, nomClub: string): string {
  return [
    m.titre,
    "=".repeat(Math.min(60, Math.max(3, m.titre.length))),
    `${m.auteur} · ${m.publieLe}${m.modifieLe ? ` · modifié le ${m.modifieLe}` : ""}`,
    `${m.categorie}${m.destinataires ? ` · ${m.destinataires}` : ""}`,
    "",
    m.corps,
    ...(m.documents.length ? ["", "Documents joints :", ...m.documents.map((d) => `- ${d.nom} (${d.taille})`)] : []),
    ...(m.reponses.length ? ["", "Réponses :", ...m.reponses.flatMap((r) => [`- ${r.auteur} · ${r.date}`, `  ${r.texte.replace(/\n/g, "\n  ")}`])] : []),
    "",
    `Message du Bureau — ${nomClub}`,
    "",
  ].join("\n");
}
