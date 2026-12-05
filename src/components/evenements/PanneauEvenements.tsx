"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { marquerEvenementsVus } from "@/actions/evenements";
import { ECU_LIVRE } from "@/lib/constants";
import { QUANDS, QUAND_LABELS, type Quand } from "@/components/filtres/temps";
import {
  BasculeVolet,
  LienCrayon,
  ToutMarquerLu,
  VoletEntete,
} from "@/components/ui/VoletEntete";
import {
  dateEvenement,
  horaireEvenement,
  sourceImage,
  type EvenementAffiche,
} from "./libelles";

/** Ce que le panneau affiche d'un événement : de quoi le reconnaître, rien de plus. */
export type ApercuEvenement = Pick<
  EvenementAffiche,
  | "id"
  | "nom"
  | "dateDebut"
  | "dateFin"
  | "heureDebut"
  | "heureFin"
  | "lieu"
  | "organisateur"
  | "imageUrl"
  | "publie"
> & {
  /** Pas encore ouverte par cette personne : un point dans le volet */
  nonLu?: boolean;
};

type Props = {
  aVenir: ApercuEvenement[];
  passes: ApercuEvenement[];
  /** Le bureau peut ouvrir une annonce : le panneau lui tend le lien, même quand il est vide */
  peutCreer: boolean;
  /** Annonces parues depuis le dernier passage (pastille sur l'icône) */
  nouveautes: number;
  /**
   * Écu du club, pour les aperçus sans affiche. Il arrive en propriété parce que ce panneau est un
   * composant client : l'écu se lit en base (`identite()`), et c'est l'en-tête, côté serveur, qui
   * fait cette lecture. Absent, l'écu livré avec le code — une vignette décorative ne vaut pas que
   * le volet des événements disparaisse.
   */
  ecu?: string;
};

/**
 * Les événements du club, en panneau plutôt qu'en onglet.
 *
 * Une annonce se consulte de temps en temps — elle n'a pas la place qu'ont le planning ou les
 * présences dans la semaine d'un membre. Elle prend donc la forme d'un centre de notifications :
 * une icône dans l'en-tête, un volet qui s'ouvre dessous (feuille pleine largeur sur téléphone,
 * menu ancré à droite sur grand écran), et la liste des aperçus. Un aperçu mène à sa page.
 *
 * Le volet se ferme par Échap, par un clic au dehors, ou par un second appui sur l'icône ; le
 * focus entre dedans à l'ouverture et revient sur l'icône à la fermeture. La bascule
 * « À venir / Passé » y est un **état local** : on regarde, on revient, sans changer d'adresse —
 * d'où cette variante des pilules de `BasculeTemps`, dont elle reprend les mots et l'allure.
 */
export function PanneauEvenements({
  aVenir,
  passes,
  peutCreer,
  nouveautes,
  ecu,
}: Props) {
  const [quand, setQuand] = useState<Quand>("avenir");
  /*
   * **Un point par annonce non lue, et la bulle compte les non lues**. Ouvrir le
   * volet ne lit rien : c'est **ouvrir une annonce** qui la marque lue (sa page, `MarquerEvenementLu`).
   * Les annonces touchées ici sont retenues tout de suite, pour que la bulle baisse sans attendre le
   * serveur ; « Tout marquer comme lu » remet tout à zéro.
   */
  const [lusIci, setLusIci] = useState<ReadonlySet<string>>(new Set());
  const [toutLu, setToutLu] = useState(false);
  const estNonLu = (e: ApercuEvenement) =>
    !toutLu && e.nonLu === true && !lusIci.has(e.id);
  const ouvrir = useCallback(
    (id: string) => setLusIci((s) => new Set(s).add(id)),
    [],
  );
  const pastille = toutLu
    ? 0
    : Math.max(
        0,
        nouveautes - aVenir.filter((e) => e.nonLu && lusIci.has(e.id)).length,
      );
  const liste = quand === "passe" ? passes : aVenir;

  return (
    <VoletEntete
      icone="etendard"
      titre="Événements"
      pastille={pastille}
      libellePastille={`Événements, ${pastille} ${pastille > 1 ? "nouveautés" : "nouveauté"}`}
      prefixeActif="/evenements"
      enTete={
        <BasculeVolet
          valeurs={QUANDS}
          libelles={QUAND_LABELS}
          valeur={quand}
          choisir={setQuand}
        />
      }
      pied={(fermer) => (
        <>
          <Link
            href="/evenements"
            onClick={fermer}
            className="min-h-12 content-center"
          >
            Voir tout le fil
          </Link>
          <ToutMarquerLu
            actif={pastille > 0}
            onClick={() => {
              setToutLu(true);
              void marquerEvenementsVus().catch(() => {});
            }}
          />
          {/* Le crayon sur sa ligne à lui, détaché des liens, à droite — comme dans le volet du Bureau. */}
          {peutCreer && (
            <div className="-mx-4 mt-1 flex w-[calc(100%+2rem)] shrink-0 items-center gap-3 border-t border-bordure/60 px-4 pt-3 justify-end">
              <LienCrayon
                href="/evenements/nouveau"
                libelle="Nouvel événement"
                onClick={fermer}
              />
            </div>
          )}
        </>
      )}
    >
      {(fermer) =>
        liste.length === 0 ? (
          <p className="px-4 py-6 text-texte-secondaire">
            {quand === "passe"
              ? "Aucun événement passé."
              : "Aucun événement à venir pour le moment."}
          </p>
        ) : (
          <ul className="min-h-0 flex-1 divide-y divide-bordure/60 overflow-y-auto overscroll-contain">
            {liste.map((e) => (
              <li key={e.id}>
                <Apercu
                  evenement={e}
                  ecu={ecu}
                  nonLu={estNonLu(e)}
                  fermer={() => {
                    ouvrir(e.id);
                    fermer();
                  }}
                />
              </li>
            ))}
          </ul>
        )
      }
    </VoletEntete>
  );
}

/** Une ligne du volet : vignette, nom, date et horaire, lieu, organisateur. */
function Apercu({
  evenement: e,
  ecu,
  nonLu,
  fermer,
}: {
  evenement: ApercuEvenement;
  ecu?: string;
  nonLu: boolean;
  fermer: () => void;
}) {
  const horaire = horaireEvenement(e.heureDebut, e.heureFin);
  return (
    <Link
      href={`/evenements/${e.id}`}
      onClick={fermer}
      className="flex gap-3 px-4 py-3 text-texte no-underline hover:bg-surface-douce"
    >
      {/* Le point « non lu », le même que dans le volet du Bureau. */}
      <span className="flex w-2.5 shrink-0 justify-center pt-5">
        {nonLu && (
          <span
            className="size-2.5 rounded-full bg-primaire"
            aria-label="Non lu"
          />
        )}
      </span>
      <span className="flex h-14 w-20 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-surface-douce">
        {/* eslint-disable-next-line @next/next/no-img-element -- affiche servie par le relais /api/image (voir BandeauEvenement) */}
        <img
          src={e.imageUrl ? sourceImage(e.imageUrl) : (ecu ?? ECU_LIVRE)}
          alt=""
          aria-hidden
          loading="lazy"
          decoding="async"
          className={
            e.imageUrl ? "h-full w-full object-cover" : "h-8 w-auto opacity-55"
          }
        />
      </span>
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="flex flex-wrap items-center gap-x-2 font-semibold">
          <span className={`min-w-0 ${nonLu ? "font-bold" : ""}`}>{e.nom}</span>
          {e.publie === false && (
            <span className="rounded-md bg-ocre-doux px-1.5 text-sm font-semibold text-ocre">
              Brouillon
            </span>
          )}
        </span>
        <span className="text-sm text-texte-secondaire">
          {dateEvenement(e.dateDebut, e.dateFin)}
          {horaire && `\u00a0· ${horaire}`}
        </span>
        {(e.lieu || e.organisateur) && (
          <span className="truncate text-sm text-texte-secondaire">
            {[e.lieu, e.organisateur].filter(Boolean).join(" · ")}
          </span>
        )}
      </span>
    </Link>
  );
}
