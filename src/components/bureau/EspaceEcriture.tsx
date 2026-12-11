"use client";

import { useRef, useState } from "react";
import { Alerte } from "@/components/ui/Alerte";
import { Bouton } from "@/components/ui/Bouton";
import { Carte } from "@/components/ui/Carte";
import { Icone } from "@/components/ui/Icone";
import { FormulaireMessage, type BrouillonForm, type CanalPropose, type DefautsFormulaire, type PeriodeChoix, type PersonneChoix } from "./FormulaireMessage";
import type { LieuChoix } from "./EtapeReunion";

/**
 **Le formulaire du Bureau** (ouvert par le crayon flottant, `?vue=ecrire`) : vierge, ou un brouillon
 * repris (`?brouillon=`, depuis l'onglet Brouillons ou Programmés) — l'enregistrer, le programmer ou
 * l'envoyer met à jour **ce même** message. « Nouveau message » rend un formulaire vierge.
 */
export function EspaceEcriture({
  personnes,
  canaux,
  periodes,
  absents,
  repris: reprisInitial,
  defauts,
  lieux,
}: {
  lieux: readonly LieuChoix[];
  personnes: PersonneChoix[];
  canaux: CanalPropose[];
  periodes: PeriodeChoix[];
  absents: Record<number, number>;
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
            lieux={lieux}
            onReussite={(texte) => {
              setSucces(texte);
              setRepris(null);
              setVersion((v) => v + 1);
              haut.current?.scrollIntoView({ behavior: "smooth", block: "start" });
            }}
          />
        </Carte>
      </div>

    </>
  );
}
