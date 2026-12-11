"use client";

import { useState } from "react";
import { Champ } from "@/components/ui/Champ";
import { ChampListe } from "@/components/ui/ChampListe";
import { CHAMPS_REUNION, PROCURATIONS_MAX_CHOIX, PROCURATIONS_MAX_DEFAUT, type ReglagesReunion } from "@/lib/reunions-regles";

export type LieuChoix = { cle: string; lieu: string; adresse: string };

const AUTRE = "__autre";

/** La clé du lieu de départ : celle d'un lieu du club s'il correspond, sinon « Autre lieu… ». */
function cleDepart(lieux: readonly LieuChoix[], lieu: string | undefined): string {
  if (!lieu) return lieux[0]?.cle ?? AUTRE;
  return lieux.find((l) => l.lieu === lieu)?.cle ?? AUTRE;
}

/**
 * **L'étape « La réunion »** du formulaire « Écrire » : quand, où, procurations, et la place dans le
 * Programme. Ses champs vivent **dans le même formulaire** que le message — cachée à l'étape 1, elle
 * reste dans le `FormData`, comme les étapes de « Proposer un atelier ».
 *
 * Le lieu se choisit **dans la liste des lieux des cours** (réglée dans *Thèmes et lieux*), ou « Autre
 * lieu… » pour en écrire un. La liste ne poste pas sa clé : deux champs cachés portent le lieu et son
 * adresse, ceux-là mêmes qu'un lieu écrit à la main remplit.
 */
export function ChampsReunion({
  lieux,
  initial,
  erreurs,
  prefixeId = "reunion",
}: {
  lieux: readonly LieuChoix[];
  initial: Partial<ReglagesReunion> | null;
  erreurs?: Record<string, string>;
  prefixeId?: string;
}) {
  const [cle, setCle] = useState(cleDepart(lieux, initial?.lieu));
  const [procurations, setProcurations] = useState(initial?.procurationsPermises ?? true);
  const [max, setMax] = useState(String(initial?.procurationsMax ?? PROCURATIONS_MAX_DEFAUT));
  const [placer, setPlacer] = useState(initial?.placer ?? true);
  const choisi = lieux.find((l) => l.cle === cle);
  const e = erreurs ?? {};
  return (
    <>
      <Champ label="Jour" name={CHAMPS_REUNION.jour} id={`${prefixeId}-jour`} type="date" required defaultValue={initial?.jour} erreur={e[CHAMPS_REUNION.jour]} />
      <div className="grid grid-cols-2 gap-3">
        <Champ label="Début" name={CHAMPS_REUNION.debut} id={`${prefixeId}-debut`} type="time" required defaultValue={initial?.debut || "14:00"} erreur={e[CHAMPS_REUNION.debut]} />
        <Champ label="Fin" name={CHAMPS_REUNION.fin} id={`${prefixeId}-fin`} type="time" required defaultValue={initial?.fin || "16:00"} erreur={e[CHAMPS_REUNION.fin]} />
      </div>
      <ChampListe
        label="Lieu"
        id={`${prefixeId}-lieu-choix`}
        valeur={cle}
        onChange={setCle}
        entrees={[...lieux.map((l) => ({ valeur: l.cle, libelle: l.lieu })), { valeur: AUTRE, libelle: "Autre lieu…" }]}
        aide={cle === AUTRE ? undefined : "Les lieux des cours, ou « Autre lieu… » pour en écrire un."}
      />
      {choisi ? (
        <>
          <input type="hidden" name={CHAMPS_REUNION.lieu} value={choisi.lieu} />
          <input type="hidden" name={CHAMPS_REUNION.adresse} value={choisi.adresse} />
        </>
      ) : (
        <div className="flex flex-col gap-3 pl-9">
          <Champ label="Nom du lieu" name={CHAMPS_REUNION.lieu} id={`${prefixeId}-lieu`} required maxLength={120} defaultValue={initial?.lieu} erreur={e[CHAMPS_REUNION.lieu]} />
          <Champ label="Adresse (facultatif)" name={CHAMPS_REUNION.adresse} id={`${prefixeId}-adresse`} maxLength={200} defaultValue={initial?.adresse} />
        </div>
      )}
      <div className="flex flex-col gap-1">
        <label className="flex min-h-12 cursor-pointer items-start gap-3 py-3">
          <input
            type="checkbox"
            name={CHAMPS_REUNION.procurations}
            checked={procurations}
            onChange={(ev) => setProcurations(ev.currentTarget.checked)}
            className="mt-px size-6 shrink-0 accent-primaire"
          />
          <span>
            Procurations permises
            <span className="block text-sm text-texte-secondaire tel:hidden">Qui ne vient pas peut confier sa voix à un autre convoqué.</span>
          </span>
        </label>
        {procurations ? (
          <div className="pl-9">
            <ChampListe
              label="Au plus par personne"
              name={CHAMPS_REUNION.procurationsMax}
              id={`${prefixeId}-procurations-max`}
              valeur={max}
              onChange={setMax}
              entrees={PROCURATIONS_MAX_CHOIX.map((n) => ({ valeur: String(n), libelle: `${n} procuration${n > 1 ? "s" : ""}` }))}
            />
          </div>
        ) : (
          <input type="hidden" name={CHAMPS_REUNION.procurationsMax} value={max} />
        )}
        <label className="flex min-h-12 cursor-pointer items-start gap-3 py-3">
          <input type="checkbox" name={CHAMPS_REUNION.placer} checked={placer} onChange={(ev) => setPlacer(ev.currentTarget.checked)} className="mt-px size-6 shrink-0 accent-primaire" />
          <span>
            Placer dans le programme
            <span className="block text-sm text-texte-secondaire">Elle sera proposée dans « Ajouter dans la partie… », comme un atelier en attente.</span>
          </span>
        </label>
      </div>
    </>
  );
}
