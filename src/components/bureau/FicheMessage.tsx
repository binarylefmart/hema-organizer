import { formatDateLongue, formatHorodatage } from "@/lib/dates";
import { LIBELLES_CANAL_BUREAU, LIBELLES_CATEGORIE } from "@/lib/bureau-documents";
import type { MessageLu } from "@/lib/bureau";
import { Icone, type NomIcone } from "@/components/ui/Icone";
import { BoutonEffacerReponse, BoutonJaiLu } from "./GestesMessage";
import { GestesFicheMessage } from "./GestesFicheMessage";
import { RepondreMessage } from "./FormulairesMessage";
import { LigneDocument } from "./LigneDocument";

const quand = (d: Date) => formatHorodatage(d).replace(/:\d{2}$/, "");

/** Une ligne de faits, avec son icône — la même que sur la page d'un événement. */
function Ligne({ icone, children }: { icone: NomIcone; children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-2">
      <Icone nom={icone} taille={20} className="mt-0.5 shrink-0 text-texte-secondaire" />
      <span className="min-w-0">{children}</span>
    </li>
  );
}

/**
 * **La fiche d'un message du Bureau** — construite comme celle d'un événement : un titre, des lignes de
 * faits à icônes (qui, quand, catégorie, à qui), le texte en largeur de lecture, les pièces jointes,
 * la lecture, les réponses, et « Que veux-tu faire ? » pour le groupe Bureau.
 */
export function FicheMessage({
  message: m,
  equipe,
  lienDrive,
  enEdition = false,
  moi,
}: {
  message: MessageLu;
  equipe: boolean;
  lienDrive: string;
  /** Mode modification (groupe Bureau) : gestes, modération des réponses */
  enEdition?: boolean;
  /** La personne connectée (en lecture, elle n'efface que sa propre réponse) */
  moi: string;
}) {
  const auteur = m.auteur ? `${m.auteur.prenom} ${m.auteur.nom}`.trim() : "Compte effacé";
  const aRelancer = m.lectures && m.accuseDemande ? m.lectures.nonConfirmes.length : 0;
  return (
    // Pas d'`overflow-hidden` : il rognait la liste « Que veux-tu faire ? », qui déborde vers le bas.
    <article className="@container rounded-2xl border border-bordure/60 bg-surface shadow-carte">
      <div className="flex min-w-0 flex-col gap-4 p-4 sm:p-6">
        <div className="flex flex-wrap items-center gap-1.5">
          {m.epingle && <Etiquette icone="etiquette">Épinglé</Etiquette>}
          {m.statut === "BROUILLON" && <Etiquette>Brouillon</Etiquette>}
          {m.archive && <Etiquette icone="calendrier">Archivé</Etiquette>}
        </div>
        <h1 className="text-3xl">{m.titre}</h1>

        <ul className="grid gap-2 @3xl:grid-cols-2">
          <Ligne icone="personne">{auteur}</Ligne>
          <Ligne icone="calendrier">
            {m.statut === "PROGRAMME" && m.programmeLe ? (
              <span className="font-semibold">Part le {quand(m.programmeLe)}</span>
            ) : (
              <span className="font-semibold">{m.statut === "PUBLIE" ? quand(m.publieLe ?? m.createdAt) : `Créé le ${quand(m.createdAt)}`}</span>
            )}
            {m.modifieLe && <span className="block text-texte-secondaire">modifié le {quand(m.modifieLe)}</span>}
          </Ligne>
          <Ligne icone="etiquette">{LIBELLES_CATEGORIE[m.categorie]}</Ligne>
          {equipe && m.phraseCible && <Ligne icone="groupe">{m.phraseCible.replace(/^à /, "À ")}</Ligne>}
          {equipe && m.statut !== "PUBLIE" && (
            <Ligne icone="partage">{m.canaux.length > 0 ? m.canaux.map((c) => LIBELLES_CANAL_BUREAU[c]).join(", ") : "Aucune notification"}</Ligne>
          )}
          {equipe && m.archive && m.effaceLe && <Ligne icone="alerte">Effacé à partir du {formatDateLongue(m.effaceLe).toLowerCase()} : copie sur le Drive ce qui doit être gardé.</Ligne>}
        </ul>

        {/* **Un texte courant ne s'étire pas** : 65 caractères de large au plus, comme sur un événement. */}
        {m.corps && <p className="max-w-prose whitespace-pre-line break-words">{m.corps}</p>}

        {m.documents.length > 0 && (
          <ul className="flex max-w-prose flex-col gap-2" aria-label="Pièces jointes">
            {m.documents.map((d) => (
              <li key={d.id}>
                <LigneDocument id={d.id} nom={d.nom} taille={d.taille} />
              </li>
            ))}
          </ul>
        )}

        {m.lectures && (
          <div className="flex max-w-prose flex-col gap-1 rounded-xl bg-surface-douce px-3 py-2 text-sm">
            <span>
              <Icone nom="check" taille={16} className="mr-1 inline" />
              Lu par {m.lectures.lus}/{m.nombreDestinataires}
              {m.accuseDemande && ` · lecture confirmée par ${m.lectures.confirmes}/${m.nombreDestinataires}`}
            </span>
            {m.accuseDemande && m.lectures.nonConfirmes.length > 0 && (
              <details>
                <summary className="cursor-pointer text-primaire">Pas encore confirmé ({m.lectures.nonConfirmes.length})</summary>
                <p className="mt-1">{m.lectures.nonConfirmes.join(", ")}</p>
              </details>
            )}
          </div>
        )}
        {m.accuseDemande && m.moi && m.statut === "PUBLIE" && (
          <div className="flex flex-wrap items-center gap-3">
            {m.moi.accuseLe ? (
              <p className="text-sm font-semibold">✓ Lecture confirmée le {quand(m.moi.accuseLe)}</p>
            ) : (
              <>
                <p>L&apos;auteur demande de confirmer ta lecture.</p>
                <BoutonJaiLu id={m.id} />
              </>
            )}
          </div>
        )}

        {(m.reponses.length > 0 || m.peutRepondre) && (
          <section className="flex max-w-prose flex-col gap-2 border-t border-bordure/60 pt-4" aria-labelledby={`reponses-${m.id}`}>
            <h2 id={`reponses-${m.id}`} className="text-xl">
              Réponses{m.reponses.length > 0 ? ` (${m.reponses.length})` : ""}
            </h2>
            {m.reponses.map((r) => (
              <div key={r.id} className="flex flex-col gap-1 rounded-xl bg-surface-douce px-3 py-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm text-texte-secondaire">
                    <strong className="text-texte">{r.auteur}</strong> · le {quand(r.createdAt)}
                  </span>
                  {r.peutSupprimer && (enEdition || r.auteurId === moi) && <BoutonEffacerReponse id={r.id} />}
                </div>
                <p className="whitespace-pre-line break-words">{r.texte}</p>
              </div>
            ))}
            {m.peutRepondre && <RepondreMessage id={m.id} />}
          </section>
        )}

        {m.peutGerer && enEdition && (
          <div className="border-t border-bordure/60 pt-4">
            <GestesFicheMessage
              id={m.id}
              formulaireSurPlace
              etat={{ titre: m.titre, statut: m.statut, epingle: m.epingle, archive: m.archive, documents: m.documents.length, aRelancer, lienDrive }}
            />
          </div>
        )}
      </div>
    </article>
  );
}

function Etiquette({ children, icone }: { children: React.ReactNode; icone?: NomIcone }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-surface-douce px-2.5 py-0.5 text-sm font-semibold">
      {icone && <Icone nom={icone} taille={14} />}
      {children}
    </span>
  );
}
