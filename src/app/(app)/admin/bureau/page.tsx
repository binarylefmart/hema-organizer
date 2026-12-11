import type { Metadata } from "next";
import Link from "next/link";
import { requirePermission } from "@/lib/auth/current-user";
import { espaceDocuments, etatBureau, getReglagesBureau } from "@/lib/bureau";
import { CONSERVATIONS_MOIS, LIMITES_MO, libelleLimite } from "@/lib/bureau-archives";
import { CANAUX_BUREAU, LIBELLES_CANAL_BUREAU, libelleTaille } from "@/lib/bureau-documents";
import { enregistrerReglagesBureau, enregistrerStockageBureau } from "@/actions/bureau";
import { db } from "@/lib/db";
import { getConfigKdrive, getStockage } from "@/lib/kdrive";
import { CACHE_KDRIVE_JOURS, cheminParDefaut } from "@/lib/kdrive-regles";
import { identite } from "@/lib/identite";
import { Carte } from "@/components/ui/Carte";
import { Case, Champ } from "@/components/ui/Champ";
import { ChampListe } from "@/components/ui/ChampListe";
import { DeuxPiles } from "@/components/ui/DeuxPiles";
import { FormulaireAction } from "@/components/ui/FormulaireAction";

export const metadata: Metadata = { title: "Bureau — réglages" };

const libelleConservation = (m: number) =>
  m < 12 ? `${m} mois après la fin de leur période` : `${m / 12} an${m > 12 ? "s" : ""} après la fin de leur période`;

/**
 * **Réglages de l'espace Bureau** (`/bureau`) : le lien du Drive (le bouton de la page), la durée de
 * vie des archives, ce que le formulaire d'envoi coche d'office, et si les membres peuvent répondre.
 * À côté, l'état des lieux : qui est du groupe Bureau, combien de messages et de documents.
 *
 * Un seul formulaire, donc une seule colonne pour les réglages (deux colonnes ne se partagent pas un
 * `<form>`) ; l'état des lieux, lui, se range dans la seconde pile sur un grand écran.
 */
export default async function PageReglagesBureau() {
  await requirePermission("settings.technical");
  const [r, etat, espace, stockage, kdrive, surKdrive, enAttente, club] = await Promise.all([
    getReglagesBureau(),
    etatBureau(),
    espaceDocuments(),
    getStockage(),
    getConfigKdrive(),
    db.documentBureau.count({ where: { kdriveId: { not: null } } }),
    db.documentBureau.count({ where: { kdriveId: null } }),
    identite(),
  ]);
  const limite = espace.limiteMo * 1024 * 1024;
  const pourcent = Math.min(100, Math.round((espace.utilise / limite) * 100));
  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-3xl">Bureau</h1>
        <p className="mt-1 text-texte-secondaire">
          La page où le bureau de l&apos;association écrit au club : messages, documents, envois programmés. <Link href="/bureau">Ouvrir la page Bureau</Link>
        </p>
      </div>
      <DeuxPiles
        gauche={
          <Carte titre="Réglages">
            <FormulaireAction action={enregistrerReglagesBureau} bouton="Enregistrer les réglages du Bureau">
              <fieldset className="flex flex-col gap-3" id="drive">
                <legend className="mb-1 text-lg font-semibold">Drive du club</legend>
                <Champ
                  label="Adresse du Drive"
                  name="lienDrive"
                  type="url"
                  inputMode="url"
                  defaultValue={r.lienDrive}
                  placeholder="https://drive.google.com/…"
                  aide="Le bouton « Drive du club » de la page Bureau y mène, comme « Copier sur le Drive » sur chaque message et le lien des rappels avant effacement. Un rond flottant y mène aussi depuis toutes les pages de l'application, pour tout le monde : règle les droits de partage dans le Drive lui-même. Vide = pas de bouton."
                />
              </fieldset>

              <fieldset className="flex flex-col gap-3 border-t border-bordure/60 pt-4">
                <legend className="mb-1 text-lg font-semibold">Archives</legend>
                <Case
                  label="Effacer automatiquement les archives"
                  name="suppressionAuto"
                  id="suppressionAuto"
                  defaultChecked={r.suppressionAuto}
                />
                <p className="-mt-2 text-sm text-texte-secondaire">Décoché : rien n&apos;est jamais effacé, ni rappel ni date d&apos;effacement. Seule la limite d&apos;espace veille.</p>
                <ChampListe
                  label="Les effacer au bout de"
                  name="conservationMois"
                  id="conservationMois"
                  valeur={String(r.conservationMois)}
                  entrees={CONSERVATIONS_MOIS.map((m) => ({ valeur: String(m), libelle: libelleConservation(m) }))}
                  aide="Deux ans au plus. À la fin d'une période, ses messages passent dans « Archivés » ; si l'effacement automatique est coché, ils sont effacés avec leurs documents une fois ce délai écoulé (entretien de 7 h). Le groupe Bureau est prévenu un mois, deux semaines, une semaine puis la veille, avec la marche à suivre pour les copier sur le Drive. Un message épinglé n'est jamais effacé."
                />
              </fieldset>

              <fieldset className="flex flex-col gap-3 border-t border-bordure/60 pt-4" id="espace">
                <legend className="mb-1 text-lg font-semibold">Espace des documents</legend>
                <ChampListe
                  label="Taille totale permise aux documents"
                  name="limiteMo"
                  id="limiteMo"
                  valeur={String(espace.limiteMo)}
                  entrees={LIMITES_MO.map((m) => ({ valeur: String(m), libelle: libelleLimite(m) }))}
                  aide="Le garde-fou du serveur : au-delà, un envoi avec documents est refusé (le message invite à passer par le Drive). Le groupe Bureau est prévenu à 80 % puis 95 %, et si le disque du serveur passe sous 1 Go libre. Rien n'est effacé pour faire de la place."
                />
              </fieldset>

              <fieldset className="flex flex-col gap-1 border-t border-bordure/60 pt-4">
                <legend className="mb-1 text-lg font-semibold">Canaux cochés d&apos;office</legend>
                <p className="text-sm text-texte-secondaire">
                  Ce que « Prévenir par » coche quand on écrit un message (parmi les canaux configurés). L&apos;auteur peut toujours changer, et les réglages de
                  la matrice <Link href="/admin/notifications">Notifications</Link> s&apos;appliquent en plus.
                </p>
                {CANAUX_BUREAU.map((c) => (
                  <Case
                    key={c}
                    label={LIBELLES_CANAL_BUREAU[c]}
                    name="canalDefaut"
                    id={`canal-defaut-${c}`}
                    value={c}
                    defaultChecked={r.canauxDefaut.includes(c)}
                  />
                ))}
              </fieldset>

              <fieldset className="flex flex-col gap-1 border-t border-bordure/60 pt-4">
                <legend className="mb-1 text-lg font-semibold">Options</legend>
                <Case
                  label="Les membres peuvent répondre aux messages (l'auteur décide message par message)"
                  name="reponsesPermises"
                  id="reponsesPermises"
                  defaultChecked={r.reponsesPermises}
                />
                <Case
                  label="« Autoriser les réponses des membres » coché d'office"
                  name="reponsesDefaut"
                  id="reponsesDefaut"
                  defaultChecked={r.reponsesDefaut}
                />
                <Case label="« Demander une confirmation de lecture » coché d'office" name="accuseDefaut" id="accuseDefaut" defaultChecked={r.accuseDefaut} />
              </fieldset>
            </FormulaireAction>
          </Carte>
        }
        droite={
          <>
            {/* **Où vivent les documents** : le serveur, ou le kDrive du club (le serveur n'en garde alors
                qu'une copie de passage). Un formulaire à part : il porte un secret et exige un code récent. */}
            <Carte titre="Stockage des documents" id="stockage">
              <FormulaireAction action={enregistrerStockageBureau} bouton="Enregistrer le stockage">
                <ChampListe
                  label="Où ranger les documents du Bureau"
                  name="stockage"
                  id="stockage-choix"
                  valeur={stockage}
                  entrees={[
                    { valeur: "serveur", libelle: "Sur le serveur de l'application" },
                    { valeur: "kdrive", libelle: "Sur le kDrive du club" },
                  ]}
                  aide={`Sur le serveur (par défaut, et tant qu'aucun jeton n'est enregistré) : les documents restent sur le disque de l'application, avec la limite d'espace et l'effacement des archives réglés plus haut. Sur le kDrive, le serveur ne garde qu'une copie de passage, effacée ${CACHE_KDRIVE_JOURS} jours après la dernière consultation et rapatriée à la demande. Les membres ouvrent toujours les documents depuis l'application, qui vérifie qu'ils leur sont adressés.`}
                />
                <Champ
                  label="Adresse du kDrive du club"
                  name="lienDossier"
                  id="lienDossier"
                  placeholder="https://ksuite.infomaniak.com/kdrive/app/drive/…"
                  aide={
                    kdrive
                      ? `Dossier enregistré : « ${kdrive.nomDossier || "sans nom"} ». Laisse vide pour le garder.`
                      : `Ouvre le kDrive dans ton navigateur et colle l'adresse de la page : les documents iront dans « ${cheminParDefaut(club.nomCourt).join("/")} » (créé dans les documents communs), par catégorie, année, période puis message. Pour un autre dossier, ouvre-le et colle son adresse.`
                  }
                />
                <Champ
                  label="Jeton d'accès Infomaniak"
                  name="jeton"
                  id="jeton"
                  type="password"
                  autoComplete="off"
                  aide={
                    kdrive
                      ? "Un jeton est enregistré : il ne s'affiche jamais. Laisse vide pour le garder, ou colle un nouveau jeton pour le remplacer (par exemple s'il a expiré)."
                      : "À quoi il sert : il autorise l'application à déposer les documents du Bureau dans le kDrive du club et à les relire quand quelqu'un les ouvre. Sans jeton, les documents restent sur le serveur de l'application. Pour le créer : manager Infomaniak → ton profil → Développeur → Jetons d'API → « Créer un jeton », scope « drive » seulement, durée illimitée. Il est vérifié, rangé chiffré, et ne s'affiche plus jamais."
                  }
                />
                <p className="text-sm text-texte-secondaire">
                  Rien n&apos;est jamais effacé du kDrive : c&apos;est l&apos;archive du club, même quand un message est effacé de l&apos;application. Changer ces réglages
                  redemande ton code.
                </p>
                <p className="text-sm">
                  Sur le kDrive : <strong>{surKdrive}</strong> document{surKdrive > 1 ? "s" : ""} · sur le serveur seulement : <strong>{enAttente}</strong>
                  {stockage === "kdrive" && enAttente > 0 ? " (ils y partent peu à peu, toutes les quinze minutes)" : ""}.
                </p>
              </FormulaireAction>
            </Carte>
            <Carte titre="Le groupe Bureau">
              {etat.groupe.length === 0 ? (
                <p className="font-semibold text-rouge">Personne n&apos;est du groupe Bureau : personne ne peut écrire depuis la page Bureau.</p>
              ) : (
                <ul className="flex flex-col divide-y divide-bordure/60">
                  {etat.groupe.map((p) => (
                    <li key={p.id} className="flex min-h-12 items-center justify-between gap-2 py-1">
                      <Link href={`/admin/membres/${p.id}`} className="font-semibold">
                        {p.prenom} {p.nom}
                      </Link>
                      {!p.actif && <span className="text-sm text-texte-secondaire">désactivé</span>}
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-3 text-sm text-texte-secondaire">
                Seul ce groupe écrit, programme et gère les messages ; administrateurs et instructeurs lisent, comme les membres. On l&apos;ajoute ou le retire
                dans <Link href="/admin/membres">Membres</Link> (case « Bureau de l&apos;association », ou en sélection multiple).
              </p>
            </Carte>
            <Carte titre="État des lieux">
              <dl className="grid grid-cols-2 gap-x-4 gap-y-2">
                <dt className="text-texte-secondaire">Messages publiés</dt>
                <dd className="font-semibold">{etat.publies}</dd>
                <dt className="text-texte-secondaire">Envois programmés</dt>
                <dd className="font-semibold">{etat.programmes}</dd>
                <dt className="text-texte-secondaire">Brouillons</dt>
                <dd className="font-semibold">{etat.brouillons}</dd>
                <dt className="text-texte-secondaire">Documents</dt>
                <dd className="font-semibold">
                  {etat.documents} · {libelleTaille(etat.octets)}
                </dd>
                <dt className="text-texte-secondaire">Disque du serveur</dt>
                <dd className="font-semibold">{espace.libreDisque === null ? "inconnu" : `${libelleTaille(espace.libreDisque)} libres`}</dd>
              </dl>
              {/* La jauge de l'espace des documents, contre sa limite. */}
              <div className="mt-3 flex flex-col gap-1">
                <div className="h-3 overflow-hidden rounded-full bg-surface-douce" role="img" aria-label={`Espace des documents : ${pourcent} % de ${libelleLimite(espace.limiteMo)}`}>
                  <div className={`h-full rounded-full ${pourcent >= 95 ? "bg-rouge" : pourcent >= 80 ? "bg-or" : "bg-primaire"}`} style={{ width: `${Math.max(pourcent, 1)}%` }} />
                </div>
                <p className="text-sm text-texte-secondaire">
                  {libelleTaille(espace.utilise)} sur {libelleLimite(espace.limiteMo)} ({pourcent} %)
                </p>
              </div>
              <p className="mt-3 text-sm text-texte-secondaire">
                La notification « Message du Bureau » et ses canaux se règlent dans <Link href="/admin/notifications">Notifications</Link>.
              </p>
            </Carte>
          </>
        }
      />
    </div>
  );
}
