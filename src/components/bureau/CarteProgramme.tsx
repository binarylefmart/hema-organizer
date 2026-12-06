import { formatHorodatage } from "@/lib/dates";
import { LIBELLES_CANAL_BUREAU, LIBELLES_CATEGORIE } from "@/lib/bureau-documents";
import type { MessageLu } from "@/lib/bureau";
import { Carte } from "@/components/ui/Carte";
import { Icone } from "@/components/ui/Icone";
import { GestesFicheMessage } from "./GestesFicheMessage";
import { LigneDocument } from "./LigneDocument";
import { TexteRepliable } from "./TexteRepliable";

const quand = (d: Date) => formatHorodatage(d).replace(/:\d{2}$/, "");

/** Une ligne « intitulé : valeur » de la fiche d'un envoi programmé. */
function Detail({ intitule, children }: { intitule: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 ordi:flex-row ordi:gap-3">
      <dt className="shrink-0 text-sm font-semibold text-texte-secondaire ordi:w-44">{intitule}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/**
 * **Un envoi programmé, en détail** (onglet « Programmés ») : quand il part, à qui, par quels canaux,
 * avec quelles options, et ce qu'il contient. Gestes : « Que veux-tu faire ? », comme sur un
 * événement (publier maintenant, modifier dans le formulaire, remettre en brouillon, effacer).
 */
export function CarteProgramme({ message: m }: { message: MessageLu }) {
  const auteur = m.auteur ? `${m.auteur.prenom} ${m.auteur.nom}`.trim() : "Compte effacé";
  return (
    <Carte id={`message-${m.id}`} titre={m.titre}>
      <div className="flex flex-col gap-4">
        <p className="flex items-center gap-2 rounded-xl bg-primaire-doux px-3 py-2 font-semibold">
          <Icone nom="horloge" taille={20} className="shrink-0 text-primaire" />
          Part le {m.programmeLe ? quand(m.programmeLe) : "—"}
        </p>
        <dl className="flex flex-col gap-2">
          <Detail intitule="À qui">{m.phraseCible.replace(/^à /, "") || "—"}</Detail>
          <Detail intitule="Prévenir par">{m.canaux.length > 0 ? m.canaux.map((c) => LIBELLES_CANAL_BUREAU[c]).join(", ") : "Aucune notification"}</Detail>
          <Detail intitule="Réponses des membres">{m.reponsesOuvertes ? "Autorisées" : "Non"}</Detail>
          <Detail intitule="Confirmation de lecture">{m.accuseDemande ? "Demandée" : "Non"}</Detail>
          <Detail intitule="Catégorie">{LIBELLES_CATEGORIE[m.categorie]}</Detail>
          <Detail intitule="Préparé par">
            {auteur}, le {quand(m.modifieLe ?? m.createdAt)}
          </Detail>
        </dl>
        {m.corps && <TexteRepliable texte={m.corps} />}
        {m.documents.length > 0 && (
          <ul className="flex flex-col gap-2" aria-label="Documents">
            {m.documents.map((d) => (
              <li key={d.id}>
                <LigneDocument id={d.id} nom={d.nom} taille={d.taille} />
              </li>
            ))}
          </ul>
        )}
        {m.peutGerer && (
          <div className="border-t border-bordure/60 pt-3">
            <GestesFicheMessage id={m.id} etat={{ titre: m.titre, statut: m.statut, epingle: m.epingle, documents: m.documents.length, aRelancer: 0, lienDrive: "" }} />
          </div>
        )}
      </div>
    </Carte>
  );
}
