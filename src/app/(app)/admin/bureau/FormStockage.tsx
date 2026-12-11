"use client";

import { useState } from "react";
import { enregistrerStockageBureau } from "@/actions/bureau";
import { CONSERVATIONS_MOIS, LIMITES_MO, libelleLimite } from "@/lib/bureau-archives";
import { CACHE_KDRIVE_JOURS, NOMS_SERVICE, serviceDuLien } from "@/lib/drive-regles";
import { Case, Champ } from "@/components/ui/Champ";
import { ChampListe } from "@/components/ui/ChampListe";
import { FormulaireAction } from "@/components/ui/FormulaireAction";

const libelleConservation = (m: number) =>
  m < 12 ? `${m} mois après la fin de leur période` : `${m / 12} an${m > 12 ? "s" : ""} après la fin de leur période`;

/**
 * **Le formulaire du stockage** : on choisit d'abord **où** vont les documents, et seules les options de
 * ce choix s'affichent — sur le serveur, l'effacement des archives et la limite d'espace ; sur le Drive,
 * le jeton du kDrive (Google Drive et OneDrive se connectent juste en dessous) et ce que la
 * synchronisation garantit. Le lien du Drive du club, lui, vaut dans les deux cas : il porte le bouton.
 */
export function FormStockage(props: {
  stockage: "serveur" | "drive";
  lienDrive: string;
  jetonKdrive: boolean;
  suppressionAuto: boolean;
  conservationMois: number;
  limiteMo: number;
  dossier: string;
}) {
  const [mode, setMode] = useState(props.stockage);
  const [lien, setLien] = useState(props.lienDrive);
  const service = serviceDuLien(lien);
  return (
    <FormulaireAction action={enregistrerStockageBureau} bouton="Enregistrer le stockage">
      <ChampListe
        label="Où ranger les documents du Bureau"
        name="stockage"
        id="stockage-choix"
        valeur={mode}
        onChange={(v) => setMode(v === "drive" ? "drive" : "serveur")}
        entrees={[
          { valeur: "serveur", libelle: "Sur le serveur de l'application" },
          { valeur: "drive", libelle: "Sur le Drive du club" },
        ]}
      />
      <Champ
        label="Lien du Drive du club"
        name="lienDrive"
        id="lienDrive"
        type="url"
        inputMode="url"
        value={lien}
        onChange={(e) => setLien(e.currentTarget.value)}
        placeholder="https://kdrive.infomaniak.com/app/drive/…"
        aide={`Le rond « Drive du club » de l'application y mène, pour tout le monde (règle les droits de partage dans le Drive lui-même). Vide = pas de bouton.${
          service ? ` Reconnu : ${NOMS_SERVICE[service]}.` : lien ? " Ni kDrive, ni Google Drive, ni OneDrive : un bouton seulement." : ""
        }`}
      />

      {mode === "drive" ? (
        <fieldset className="flex flex-col gap-3 border-t border-bordure/60 pt-4">
          <legend className="mb-1 text-lg font-semibold">Sur le Drive du club</legend>
          {service === "kdrive" && (
            <Champ
              label="Jeton d'accès Infomaniak"
              name="jeton"
              id="jeton"
              type="password"
              autoComplete="off"
              aide={
                props.jetonKdrive
                  ? "Un jeton est enregistré : il ne s'affiche jamais. Laisse vide pour le garder, ou colle un nouveau jeton pour le remplacer (par exemple s'il a expiré)."
                  : "Il autorise l'application à déposer les documents dans le kDrive et à les relire quand quelqu'un les ouvre. Pour le créer : manager Infomaniak → ton profil → Développeur → Jetons d'API → « Créer un jeton », scope « drive » seulement, durée illimitée. Il est vérifié, rangé chiffré, et ne s'affiche plus jamais."
              }
            />
          )}
          {(service === "google" || service === "onedrive") && (
            <p className="text-sm">Enregistre, puis connecte {NOMS_SERVICE[service]} juste en dessous.</p>
          )}
          {!service && <p className="text-sm font-semibold text-rouge">Colle d&apos;abord le lien d&apos;un kDrive, d&apos;un Google Drive ou d&apos;un OneDrive.</p>}
          <ul className="flex list-disc flex-col gap-1 pl-5 text-sm text-texte-secondaire">
            <li>Les documents sont synchronisés dans « {props.dossier} », par catégorie, année, période puis message — à l&apos;envoi, puis toutes les quinze minutes.</li>
            <li>Rien n&apos;est jamais effacé du Drive : c&apos;est l&apos;archive du club. Les messages restent dans l&apos;application, sans effacement automatique.</li>
            <li>
              Le serveur ne garde qu&apos;une copie de passage, effacée {CACHE_KDRIVE_JOURS} jours après la dernière consultation et rapatriée à la demande : plus de
              limite d&apos;espace.
            </li>
            <li>Les membres ouvrent toujours les documents depuis l&apos;application, qui vérifie qu&apos;ils leur sont adressés.</li>
          </ul>
        </fieldset>
      ) : (
        <>
          <fieldset className="flex flex-col gap-3 border-t border-bordure/60 pt-4">
            <legend className="mb-1 text-lg font-semibold">Archives</legend>
            <Case label="Effacer automatiquement les archives" name="suppressionAuto" id="suppressionAuto" defaultChecked={props.suppressionAuto} />
            <p className="-mt-2 text-sm text-texte-secondaire">Décoché : rien n&apos;est jamais effacé, ni rappel ni date d&apos;effacement. Seule la limite d&apos;espace veille.</p>
            <ChampListe
              label="Les effacer au bout de"
              name="conservationMois"
              id="conservationMois"
              valeur={String(props.conservationMois)}
              entrees={CONSERVATIONS_MOIS.map((m) => ({ valeur: String(m), libelle: libelleConservation(m) }))}
              aide="Deux ans au plus. À la fin d'une période, ses messages passent dans « Archivés » ; si l'effacement automatique est coché, ils sont effacés avec leurs documents une fois ce délai écoulé (entretien de 7 h). Le groupe Bureau est prévenu un mois, deux semaines, une semaine puis la veille. Un message épinglé n'est jamais effacé."
            />
          </fieldset>
          <fieldset className="flex flex-col gap-3 border-t border-bordure/60 pt-4">
            <legend className="mb-1 text-lg font-semibold">Espace des documents</legend>
            <ChampListe
              label="Taille totale permise aux documents"
              name="limiteMo"
              id="limiteMo"
              valeur={String(props.limiteMo)}
              entrees={LIMITES_MO.map((m) => ({ valeur: String(m), libelle: libelleLimite(m) }))}
              aide="Au-delà, un envoi avec documents est refusé. Le groupe Bureau est prévenu à 80 % puis 95 %, et si le disque du serveur passe sous 1 Go libre. Rien n'est effacé pour faire de la place."
            />
          </fieldset>
        </>
      )}
      <p className="text-sm text-texte-secondaire">Enregistrer redemande ton code.</p>
    </FormulaireAction>
  );
}
