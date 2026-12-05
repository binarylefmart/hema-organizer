import Link from "next/link";
import { formatDateLongue, formatHorodatage } from "@/lib/dates";
import { CATEGORIES_MESSAGE, estCibleMessage, LIBELLES_CATEGORIE, LIBELLES_CIBLE } from "@/lib/bureau-documents";
import type { MessageLu } from "@/lib/bureau";
import { Alerte } from "@/components/ui/Alerte";
import { BoutonArchiverDocument } from "./GestesMessage";
import { LigneDocument } from "./LigneDocument";

/**
 * **Tous les documents déposés**, rangés par catégorie — pour l'onglet « Documents » du fil (tout le
 * monde) et de l'espace Bureau (le groupe). Même principe que les messages : « En cours » ou
 * « Archivés » (`archives`) — un document s'archive avec son message à la fin de la période, ou à la
 * main par le groupe Bureau (`gerer` : « Archiver » / « Remettre en cours », et sa date d'effacement). Chaque ligne : le nom
 * (l'ouvrir), la flèche (le télécharger), et le message d'où il vient (un lien vers sa page).
 */
export function ListeDocuments({ messages, archives, gerer = false }: { messages: readonly MessageLu[]; archives: boolean; gerer?: boolean }) {
  // Un document est archivé avec son message, ou seul à la main (`archive`, calculé par `etatDocument`).
  const publies = messages.filter((m) => m.statut === "PUBLIE");
  const parCategorie = CATEGORIES_MESSAGE.map((c) => ({
    categorie: c,
    documents: publies
      .filter((m) => m.categorie === c)
      .flatMap((m) => m.documents.map((d) => ({ ...d, message: m })))
      .filter((d) => d.archive === archives),
  })).filter((g) => g.documents.length > 0);
  if (parCategorie.length === 0) {
    return <Alerte type="info">{archives ? "Aucun document archivé." : "Aucun document pour l'instant."}</Alerte>;
  }
  return (
    <>
      {parCategorie.map((g) => (
        <section key={g.categorie} className="flex flex-col gap-3" aria-labelledby={`categorie-${g.categorie}`}>
          <h2 id={`categorie-${g.categorie}`} className="text-2xl">
            {LIBELLES_CATEGORIE[g.categorie]}
          </h2>
          <ul className="flex flex-col gap-2">
            {g.documents.map((d) => (
              <li key={d.id} className="flex flex-col gap-1">
                <LigneDocument id={d.id} nom={d.nom} taille={d.taille} fond="bg-surface" />
                <div className="flex flex-wrap items-center justify-between gap-2 pl-3">
                  <span className="text-sm">
                    {/* Un document déposé seul n'a pas de message à ouvrir : sa date, et à qui il va. */}
                    {d.message.documentsSeuls ? (
                      <span className="text-texte-secondaire">
                        Déposé le {formatHorodatage(d.message.publieLe ?? d.message.createdAt).slice(0, 10)}
                        {gerer && ` · ${LIBELLES_CIBLE[estCibleMessage(d.message.cible) ? d.message.cible : "TOUS"].toLowerCase()}`}
                      </span>
                    ) : (
                      <Link href={`/bureau/message/${d.message.id}`}>
                        {d.message.titre} · {formatHorodatage(d.message.publieLe ?? d.message.createdAt).slice(0, 10)}
                      </Link>
                    )}
                    {gerer && d.archive && d.effaceLe && <span className="text-texte-secondaire"> · effacé à partir du {formatDateLongue(d.effaceLe).toLowerCase()}</span>}
                  </span>
                  {/* Archiver ou remettre en cours : son message suit (lien), et on dissocie ensuite à la main. */}
                  {gerer && <BoutonArchiverDocument id={d.id} archiver={!d.archive} />}
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}
