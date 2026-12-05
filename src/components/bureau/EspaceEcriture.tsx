"use client";

import { useRef, useState } from "react";
import { supprimerMessageBureau } from "@/actions/bureau";
import { Alerte } from "@/components/ui/Alerte";
import { Bouton } from "@/components/ui/Bouton";
import { BoutonAction } from "@/components/ui/BoutonAction";
import { Carte } from "@/components/ui/Carte";
import { Icone } from "@/components/ui/Icone";
import { FormulaireMessage, type BrouillonForm, type CanalPropose, type DefautsFormulaire, type PeriodeChoix, type PersonneChoix } from "./FormulaireMessage";

export type BrouillonListe = BrouillonForm & { auteur: string; creeLe: string; categorieLibelle: string };

/**
 * **L'onglet « Écrire »** : le formulaire en haut ; dessous, les **brouillons**, en liste compacte.
 * Choisir un brouillon le **recharge dans le formulaire** (le formulaire est remonté, donc tous les
 * champs reprennent ses valeurs) ; l'enregistrer, le programmer ou l'envoyer met à jour **ce même**
 * message. « Nouveau message » rend un formulaire vierge.
 */
export function EspaceEcriture({
  personnes,
  canaux,
  periodes,
  absents,
  brouillons,
  repris: reprisInitial,
  defauts,
}: {
  personnes: PersonneChoix[];
  canaux: CanalPropose[];
  periodes: PeriodeChoix[];
  absents: Record<number, number>;
  brouillons: BrouillonListe[];
  /** Le message à reprendre d'emblée (`?brouillon=` — depuis l'onglet Programmés) */
  repris: BrouillonForm | null;
  defauts: DefautsFormulaire;
}) {
  const haut = useRef<HTMLDivElement>(null);
  const [repris, setRepris] = useState<BrouillonForm | null>(reprisInitial);
  const [version, setVersion] = useState(0);
  const [succes, setSucces] = useState<string | null>(null);

  const choisir = (b: BrouillonForm | null) => {
    setRepris(b);
    setVersion((v) => v + 1);
    setSucces(null);
    haut.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <>
      <div ref={haut} className="scroll-mt-28">
        {succes && (
          <Alerte type="succes" className="mb-4">
            {succes}
          </Alerte>
        )}
        <Carte
          titre={
            repris ? (repris.statut === "PROGRAMME" ? `Modifier l'envoi programmé « ${repris.titre} »` : `Reprendre « ${repris.titre} »`) : "Nouveau message"
          }
          actions={
            repris ? (
              <Bouton type="button" variante="secondaire" taille="petite" onClick={() => choisir(null)}>
                <Icone nom="plus" taille={16} />
                Nouveau message
              </Bouton>
            ) : undefined
          }
        >
          <FormulaireMessage
            key={`${repris?.id ?? "neuf"}-${version}`}
            personnes={personnes}
            canaux={canaux}
            periodes={periodes}
            absents={absents}
            brouillon={repris}
            defauts={defauts}
            onReussite={(texte) => {
              setSucces(texte);
              setRepris(null);
              setVersion((v) => v + 1);
              haut.current?.scrollIntoView({ behavior: "smooth", block: "start" });
            }}
          />
        </Carte>
      </div>

      <section className="flex flex-col gap-3" aria-labelledby="titre-brouillons">
        <h2 id="titre-brouillons" className="text-2xl">
          Brouillons
        </h2>
        {brouillons.length === 0 ? (
          <Alerte type="info">Aucun brouillon. « Enregistrer en brouillon » range ici un message à reprendre plus tard.</Alerte>
        ) : (
          <ul className="flex flex-col gap-2">
            {brouillons.map((b) => {
              const actif = repris?.id === b.id;
              return (
                <li
                  key={b.id}
                  className={`flex items-center gap-2 rounded-xl border bg-surface py-1 pl-3 pr-1 ${actif ? "border-primaire ring-1 ring-primaire" : "border-bordure"}`}
                >
                  <button
                    type="button"
                    onClick={() => choisir(b)}
                    className="flex min-h-12 min-w-0 flex-1 flex-col items-start py-1 text-left"
                    aria-pressed={actif}
                  >
                    <span className="w-full truncate font-semibold">{b.titre}</span>
                    <span className="w-full truncate text-sm text-texte-secondaire">
                      {b.categorieLibelle} · {b.auteur} · {b.creeLe}
                      {b.documents.length > 0 ? ` · ${b.documents.length} document${b.documents.length > 1 ? "s" : ""}` : ""}
                    </span>
                  </button>
                  <span className="hidden shrink-0 text-sm font-semibold text-primaire ordi:inline">{actif ? "En cours" : "Reprendre"}</span>
                  <BoutonAction
                    variante="danger"
                    taille="petite"
                    action={async () => {
                      const r = await supprimerMessageBureau(b.id);
                      if (actif) choisir(null);
                      return r;
                    }}
                    confirmation={`Effacer le brouillon « ${b.titre} » ?`}
                    enCours="…"
                    aria-label={`Effacer le brouillon ${b.titre}`}
                  >
                    <Icone nom="alerte" taille={16} />
                    Effacer
                  </BoutonAction>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </>
  );
}
