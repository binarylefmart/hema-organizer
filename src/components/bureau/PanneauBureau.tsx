"use client";

import { useState } from "react";
import Link from "next/link";
import { marquerMessagesLus } from "@/actions/bureau";
import type { ApercuMessage } from "@/lib/bureau";
import { Icone } from "@/components/ui/Icone";
import {
  BasculeVolet,
  LienCrayon,
  ToutMarquerLu,
  VoletEntete,
} from "@/components/ui/VoletEntete";
import { LigneApercuMessage } from "./ApercuMessage";

const VUES = ["courants", "archives"] as const;
type Vue = (typeof VUES)[number];
const LIBELLES_VUE: Record<Vue, string> = {
  courants: "En cours",
  archives: "Archivés",
};

/**
 * **Le volet du parchemin** — le même que celui des événements (`VoletEntete`) : une bascule
 * « En cours / Archivés » comme « À venir / Passé », les messages en aperçu (un appui ouvre la page du
 * message seul), et en pied la porte de l'**espace Bureau** — en lecture pour tout le monde, complet
 * pour le groupe Bureau, qui a aussi « Écrire un message » (comme « Nouvel événement »).
 *
 * La bulle compte les messages publiés pas encore ouverts ; elle ne baisse qu'en ouvrant un message
 * (sa page le marque lu) : avoir vu un titre n'est pas avoir lu.
 */
export function PanneauBureau({
  apercus,
  nonLus,
  equipe,
}: {
  apercus: ApercuMessage[];
  nonLus: number;
  equipe: boolean;
}) {
  const [vue, setVue] = useState<Vue>("courants");
  // Ce qui a été ouvert ici, retenu tout de suite : la bulle baisse sans attendre le serveur.
  const [lusIci, setLusIci] = useState<ReadonlySet<string>>(new Set());
  const [toutLu, setToutLu] = useState(false);
  const liste = apercus
    .filter((a) => (vue === "archives" ? a.archive : !a.archive))
    .map((a) => (toutLu || lusIci.has(a.id) ? { ...a, nonLu: false } : a));
  const pastille = toutLu
    ? 0
    : Math.max(
        0,
        nonLus - apercus.filter((a) => a.nonLu && lusIci.has(a.id)).length,
      );
  return (
    <VoletEntete
      icone="parchemin"
      titre="Bureau"
      titrePanneau="Communication associative"
      pastille={pastille}
      libellePastille={`Bureau, ${pastille} message${pastille > 1 ? "s" : ""} à lire`}
      prefixeActif="/bureau"
      enTete={
        <BasculeVolet
          valeurs={VUES}
          libelles={LIBELLES_VUE}
          valeur={vue}
          choisir={setVue}
        />
      }
      pied={(fermer) => (
        <>
          {/* Comme les événements : « Voir tout le fil » mène à tous les messages, pour tout le monde. */}
          <Link
            href={
              vue === "archives" ? "/bureau/fil?quand=archives" : "/bureau/fil"
            }
            onClick={fermer}
            className="min-h-12 content-center"
          >
            Voir tout le fil
          </Link>
          <ToutMarquerLu
            actif={pastille > 0}
            onClick={() => {
              setToutLu(true);
              void marquerMessagesLus().catch(() => {});
            }}
          />
          {/* L'espace Bureau, en petit mais **plein, à la couleur primaire** (Delta : « il ne ressort pas ») — au
              seul groupe Bureau : les autres ont le fil et la page des messages. */}
          {/* **Les boutons sur leur ligne à eux**, bien détachés des liens (Delta : « plus d'espace entre les
              lignes et les boutons ») : l'espace Bureau à gauche, le crayon à droite. */}
          {equipe && (
            <div className="-mx-4 mt-1 flex w-[calc(100%+2rem)] shrink-0 items-center gap-3 border-t border-bordure/60 px-4 pt-3">
              <Link
                href="/bureau"
                onClick={fermer}
                className="flex min-h-12 items-center gap-1.5 rounded-full bg-primaire px-3 text-sm font-semibold text-primaire-texte no-underline hover:opacity-90"
              >
                <Icone nom="parchemin" taille={16} />
                Espace Bureau
              </Link>
              {/* Le crayon, toujours à droite. */}
              <LienCrayon
                href="/bureau?vue=ecrire"
                libelle="Écrire un message"
                onClick={fermer}
                className="ml-auto"
              />
            </div>
          )}
        </>
      )}
    >
      {(fermer) =>
        liste.length === 0 ? (
          <p className="px-4 py-6 text-texte-secondaire">
            {vue === "archives"
              ? "Aucun message archivé."
              : "Aucun message pour le moment."}
          </p>
        ) : (
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            {/* **Les épinglés à part** (Delta) : un petit intitulé, puis une séparation franche avant les autres. */}
            {[
              {
                cle: "epingles",
                titre: "Épinglés",
                lignes: liste.filter((a) => a.epingle),
              },
              {
                cle: "autres",
                titre: null,
                lignes: liste.filter((a) => !a.epingle),
              },
            ]
              .filter((g) => g.lignes.length > 0)
              .map((g, rang) => (
                <section
                  key={g.cle}
                  aria-label={g.titre ?? "Messages"}
                  className={rang > 0 ? "border-t-4 border-bordure/60" : ""}
                >
                  {g.titre && (
                    <h3 className="flex items-center gap-1.5 bg-primaire-doux/60 px-4 pb-0 pt-2 text-sm font-semibold text-texte-secondaire">
                      <Icone nom="etiquette" taille={14} />
                      {g.titre}
                    </h3>
                  )}
                  <ul className="divide-y divide-bordure/60">
                    {g.lignes.map((a) => (
                      <li key={a.id}>
                        <LigneApercuMessage
                          apercu={a}
                          onOuvrir={() => {
                            setLusIci((s) => new Set(s).add(a.id));
                            fermer();
                          }}
                        />
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
          </div>
        )
      }
    </VoletEntete>
  );
}
