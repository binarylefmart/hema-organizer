import { NextResponse, type NextRequest } from "next/server";
import { audit } from "@/lib/audit";
import { getCurrentUser } from "@/lib/auth/current-user";
import { checkRateLimit } from "@/lib/auth/rate-limit";
import { lireDocumentBureau, messageExportable } from "@/lib/bureau";
import { LIBELLES_CATEGORIE, dispositionDocument, libelleTaille } from "@/lib/bureau-documents";
import { messageEnHtml, messageEnTexte, nomExport, type MessageExporte } from "@/lib/bureau-export";
import { formatHorodatage, todayIso } from "@/lib/dates";
import { identite } from "@/lib/identite";
import { creerZip } from "@/lib/zip";
import { can } from "@/lib/permissions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

const quand = (d: Date) => formatHorodatage(d).replace(/:\d{2}$/, "");

/**
 * **Exporter un message du Bureau, ou télécharger ses pièces jointes** :
 * - `?format=pj` — les pièces jointes seules, en zip : **tout destinataire** (comme chaque document) ;
 * - `?format=html` (la page seule) et `?format=zip` (la page, sa version texte et ses documents) —
 *   l'**export du message**, réservé au **groupe Bureau** — de quoi le copier sur le Drive
 * du club avant l'effacement des archives.
 *
 * Mêmes droits que la lecture (`messageExportable`) ; tout refus rend le même 404. Un GET, mais qui
 * n'écrit que le journal d'audit : il ne change rien à ce que voit qui que ce soit. Limité par
 * personne (l'archive se recompose en mémoire à chaque appel).
 */
export async function GET(req: NextRequest, { params }: Props) {
  const introuvable = () => new NextResponse("Message introuvable.", { status: 404, headers: { "Cache-Control": "no-store" } });
  const user = await getCurrentUser();
  if (!user || user.actif === false) return introuvable();
  const { id } = await params;
  if (typeof id !== "string" || id.length > 64) return introuvable();
  if (!(await checkRateLimit("bureau_export_user", user.id))) {
    return new NextResponse("Trop d'exports d'un coup : réessaie dans quelques minutes.", { status: 429, headers: { "Cache-Control": "no-store" } });
  }
  const trouve = await messageExportable(user, id);
  if (!trouve) return introuvable();
  const { message: m, fichiers } = trouve;
  const club = await identite();
  const contenu: MessageExporte = {
    titre: m.titre,
    corps: m.corps,
    auteur: m.auteur ? `${m.auteur.prenom} ${m.auteur.nom}`.trim() : "Compte effacé",
    destinataires: m.phraseCible,
    categorie: LIBELLES_CATEGORIE[m.categorie],
    publieLe: quand(m.publieLe ?? m.createdAt),
    modifieLe: m.modifieLe ? quand(m.modifieLe) : null,
    documents: m.documents.map((d) => ({ nom: d.nom, taille: libelleTaille(d.taille) })),
    reponses: m.reponses.map((r) => ({ auteur: r.auteur, date: quand(r.createdAt), texte: r.texte })),
  };
  const base = nomExport(m.titre, todayIso(m.publieLe ?? m.createdAt));
  const demande = req.nextUrl.searchParams.get("format");
  const format = demande === "zip" ? "zip" : demande === "pj" ? "pj" : "html";
  // L'export du message (son texte, ses destinataires, ses réponses) est un geste du groupe Bureau ;
  // les autres ne téléchargent que les pièces jointes.
  if (format !== "pj" && !can(user, "bureau.envoyer")) return introuvable();
  if (format === "pj" && fichiers.length === 0) return introuvable();
  const html = messageEnHtml(contenu, club.nomClub);
  await audit(user, format === "pj" ? "bureau.pieces_jointes" : "bureau.export", m.id, { titre: m.titre, format, documents: format === "html" ? 0 : fichiers.length });

  if (format === "html") {
    return new NextResponse(html, {
      status: 200,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Disposition": dispositionDocument(`${base}.html`, false),
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  }
  const pieces =
    format === "pj"
      ? []
      : [
          { nom: `${base}.html`, octets: new TextEncoder().encode(html) },
          { nom: `${base}.txt`, octets: new TextEncoder().encode(messageEnTexte(contenu, club.nomClub)) },
        ];
  for (const f of fichiers) {
    const octets = await lireDocumentBureau(f);
    if (octets) pieces.push({ nom: format === "pj" ? f.nom : `documents/${f.nom}`, octets: new Uint8Array(octets) });
  }
  const zip = creerZip(pieces);
  return new NextResponse(zip.buffer.slice(zip.byteOffset, zip.byteOffset + zip.byteLength) as ArrayBuffer, {
    status: 200,
    headers: {
      "Content-Type": "application/zip",
      "Content-Length": String(zip.byteLength),
      "Content-Disposition": dispositionDocument(format === "pj" ? `${base} - pièces jointes.zip` : `${base}.zip`, false),
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
