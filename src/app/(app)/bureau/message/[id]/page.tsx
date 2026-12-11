import type { Metadata } from "next";
import { requireUser } from "@/lib/auth/current-user";
import { getLienDrive, messagesLisibles } from "@/lib/bureau";
import { db } from "@/lib/db";
import { can } from "@/lib/permissions";
import { modeEditionDemande } from "@/components/planning/mode-edition";
import { FicheMessage } from "@/components/bureau/FicheMessage";
import { AjouterReunion, MarquerLu, ModifierMessage } from "@/components/bureau/FormulairesMessage";
import { formatDateLongue, formatHoraire } from "@/lib/dates";
import { getLieux } from "@/lib/planning";
import { Alerte } from "@/components/ui/Alerte";
import { LienBouton } from "@/components/ui/Bouton";
import { Carte } from "@/components/ui/Carte";
import { EntreeModification } from "@/components/ui/EntreeModification";
import { Icone } from "@/components/ui/Icone";
import { PLEINE_LARGEUR_2XL } from "@/components/ui/pleine-largeur";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ modifier?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const m = await db.messageBureau.findUnique({ where: { id: (await params).id }, select: { titre: true } }).catch(() => null);
  return { title: m?.titre ?? "Message du Bureau" };
}

/**
 * **Un message du Bureau, seul sur sa page** — construite comme celle d'un événement, et qui s'ouvre
 * **en lecture seule pour tout le monde**, groupe Bureau compris, comme la fiche d'une séance. Le
 * groupe Bureau a un bouton « Modifier le message » : le mode modification (`?modifier=1`, qui exige
 * le droit en plus du paramètre) montre le formulaire de correction sur place, « Que veux-tu faire ? »
 * et la modération des réponses ; « Terminer les modifications » le referme.
 *
 * Mêmes droits que la lecture : qui n'en est pas destinataire lit « introuvable ». L'ouvrir le marque lu.
 */
export default async function PageMessageBureau({ params, searchParams }: Props) {
  const { id } = await params;
  const { modifier } = await searchParams;
  const user = await requireUser(`/bureau/message/${id}`);
  const equipe = can(user, "bureau.envoyer");
  const [messages, lienDrive] = await Promise.all([messagesLisibles(user), equipe ? getLienDrive() : Promise.resolve("")]);
  const m = messages.find((x) => x.id === id);
  const enEdition = Boolean(m?.peutGerer) && modeEditionDemande(modifier);
  // Le groupe Bureau revient à l'onglet de son espace ; les autres, au fil (l'espace leur est fermé).
  const retour = !equipe
    ? m?.archive
      ? "/bureau/fil?quand=archives"
      : "/bureau/fil"
    : m?.archive
      ? "/bureau?vue=archives"
      : m?.statut === "PROGRAMME"
        ? "/bureau?vue=programmes"
        : m?.statut === "BROUILLON"
          ? "/bureau?vue=ecrire"
          : "/bureau";

  return (
    <div className={`flex flex-col gap-5 ${PLEINE_LARGEUR_2XL}`}>
      <p>
        <LienBouton href={retour} variante="discret" taille="petite" enCours className="-ml-4">
          <Icone nom="fleche" taille={18} className="rotate-180" />
          Tous les messages
        </LienBouton>
      </p>
      {!m ? (
        <Alerte type="info" titre="Message introuvable">
          Ce message n&apos;existe plus (il a peut-être été effacé), ou il ne t&apos;était pas adressé.
        </Alerte>
      ) : (
        <>
          <MarquerLu id={m.id} nonLu={m.statut === "PUBLIE" && m.moi !== null && m.moi.luLe === null} />

          {/* L'entrée en modification, sous le titre de page, comme sur la fiche d'une séance. */}
          {m.peutGerer && !enEdition && <EntreeModification href={`/bureau/message/${m.id}?modifier=1`}>Modifier le message</EntreeModification>}

          {enEdition && (
            // Le mode se dit, et sa sortie est à la place de l'entrée : on ne se demande jamais où l'on est.
            <div role="status" className="flex flex-col gap-3 rounded-xl border-2 border-primaire bg-surface p-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="font-semibold">Mode modification : chaque changement s&apos;enregistre tout de suite.</p>
              <LienBouton href={`/bureau/message/${m.id}`} className="w-full sm:w-auto">
                Terminer les modifications
              </LienBouton>
            </div>
          )}

          {enEdition && m.statut === "PUBLIE" && (
            <Carte titre="Corriger le message">
              <ModifierMessage id={m.id} titre={m.titre} corps={m.corps} categorie={m.categorie} />
            </Carte>
          )}
          {/* La réunion du message : ajoutée après coup si le message n'en a pas, sinon un lien vers sa page. */}
          {enEdition && m.statut === "PUBLIE" && !m.reunion && (
            <Carte titre="Ajouter une réunion">
              <AjouterReunion id={m.id} nombre={m.nombreDestinataires} lieux={(await getLieux()).map((l) => ({ cle: l.cle, lieu: l.lieu, adresse: l.adresse }))} />
            </Carte>
          )}
          {m.reunion && (
            <Alerte type="info" titre={m.reunion.annulee ? "Réunion annulée" : "Ce message convoque une réunion"}>
              <p>
                {formatDateLongue(m.reunion.date)}, {formatHoraire(m.reunion.heureDebut, m.reunion.heureFin)} · {m.reunion.lieu}
              </p>
              <p className="mt-3">
                <LienBouton href={`/reunions/${m.reunion.id}`} variante="secondaire" taille="petite">
                  <Icone nom="calendrier" taille={16} />
                  {m.peutGerer ? "Gérer la réunion" : "Répondre à la réunion"}
                </LienBouton>
              </p>
            </Alerte>
          )}
          {enEdition && m.statut !== "PUBLIE" && (
            <Alerte type="info" titre={m.statut === "PROGRAMME" ? "Envoi programmé" : "Brouillon"}>
              <p>Texte, documents, destinataires, canaux, options et date d&apos;envoi se changent dans le formulaire.</p>
              <p className="mt-3">
                <LienBouton href={`/bureau?vue=ecrire&brouillon=${m.id}`} variante="secondaire" taille="petite">
                  <Icone nom="crayon" taille={16} />
                  Ouvrir dans le formulaire
                </LienBouton>
              </p>
            </Alerte>
          )}

          <FicheMessage message={m} equipe={equipe} lienDrive={lienDrive} enEdition={enEdition} moi={user.id} />
        </>
      )}
    </div>
  );
}
