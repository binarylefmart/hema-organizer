import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/current-user";
import { documentLisible, lireDocumentBureau } from "@/lib/bureau";
import { dispositionDocument } from "@/lib/bureau-documents";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

/**
 * Télécharge un document du Bureau : `/api/bureau/document/<id>`.
 *
 * **Jamais public** : connecté, et soit de l'encadrement, soit destinataire du message
 * (`documentLisible`). Tout refus — pas connecté, pas destinataire, document inconnu — rend le même
 * 404 : la route ne dit pas qu'un document existe à qui ne peut pas le lire.
 *
 * PDF et images s'ouvrent dans le navigateur (`inline`), le reste se télécharge. Le type a été jugé
 * sur les octets au dépôt, et `nosniff` interdit au navigateur de le redeviner. Rien en cache
 * partagé : ce sont des documents internes.
 */
export async function GET(req: Request, { params }: Props) {
  const introuvable = () => new NextResponse("Document introuvable.", { status: 404, headers: { "Cache-Control": "no-store" } });
  const user = await getCurrentUser();
  if (!user || user.actif === false) return introuvable();
  const { id } = await params;
  if (typeof id !== "string" || id.length > 64) return introuvable();
  const doc = await documentLisible(user, id);
  if (!doc) return introuvable();
  const octets = await lireDocumentBureau(doc);
  if (!octets) return introuvable();
  // `?telecharger=1` (la flèche à côté du fichier) : toujours en pièce jointe, même un PDF.
  const forcer = new URL(req.url).searchParams.get("telecharger") === "1";
  const affichable = !forcer && (doc.type === "application/pdf" || doc.type.startsWith("image/"));
  const corps = octets.buffer.slice(octets.byteOffset, octets.byteOffset + octets.byteLength) as ArrayBuffer;
  return new NextResponse(corps, {
    status: 200,
    headers: {
      "Content-Type": doc.type,
      "Content-Length": String(octets.byteLength),
      "Content-Disposition": dispositionDocument(doc.nom, affichable),
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
