"use client";

import Link from "next/link";
import { retirerReunionDuProgramme } from "@/actions/reunions";
import { formatDateCourte, formatHeure, formatHoraire } from "@/lib/dates";
import type { ReunionDuProgramme } from "@/lib/planning";
import { ETIQUETTE_REUNION } from "@/lib/reunions-regles";
import { Bouton } from "@/components/ui/Bouton";
import { Icone } from "@/components/ui/Icone";
import { useActionPartie } from "./useActionPartie";

/**
 * **Une réunion du Bureau dans le programme d'un cours** : elle s'y lit comme un élément — une
 * étiquette « Réunion » à fond d'encre (aucune nature du programme ne la porte), son titre, son heure —
 * mais elle n'en est pas un : on ne la règle pas ici, on l'ouvre (sa page) ou, en modification, on
 * la **retire** du cours (elle retrouve sa propre ligne et revient dans « Ajouter dans la partie… »).
 */
export function ReunionsPlacees({ reunions, retirable, nbParties }: { reunions: readonly ReunionDuProgramme[]; retirable: boolean; nbParties: number }) {
  if (reunions.length === 0) return null;
  return (
    <ul className="flex flex-col gap-2" aria-label="Réunions du Bureau dans ce cours">
      {reunions.map((r) => (
        <ElementReunion key={r.id} r={r} retirable={retirable} partie={nbParties > 1 ? (r.bloc ?? 1) : null} />
      ))}
    </ul>
  );
}

function ElementReunion({ r, retirable, partie }: { r: ReunionDuProgramme; retirable: boolean; partie: number | null }) {
  const [enVol, lancer, erreur] = useActionPartie();
  return (
    <li className="flex flex-col gap-1.5 rounded-xl border border-bordure/60 bg-surface-douce/60 px-3 py-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-md bg-encre px-2 py-0.5 text-sm font-semibold text-encre-texte">
          <Icone nom="parchemin" taille={16} />
          Réunion{partie ? ` · partie ${partie}` : ""}
        </span>
        {retirable && (
          <Bouton
            type="button"
            variante="danger"
            taille="petite"
            disabled={enVol}
            onClick={() => {
              if (window.confirm(`Retirer « ${r.titre} » de ce cours ? Elle retrouve sa propre ligne à sa date.`)) lancer(() => retirerReunionDuProgramme(r.id));
            }}
          >
            <Icone nom="alerte" taille={16} />
            Retirer
          </Bouton>
        )}
      </div>
      <dl className="flex flex-wrap gap-x-6 gap-y-0.5">
        <div className="flex items-baseline gap-1.5">
          <dt className="shrink-0 text-[0.85em] text-texte-secondaire">Objet</dt>
          <dd>
            <Link href={`/reunions/${r.id}`} className="font-semibold text-lien underline decoration-bordure underline-offset-4">
              {r.titre}
            </Link>
          </dd>
        </div>
        <div className="flex items-baseline gap-1.5">
          <dt className="shrink-0 text-[0.85em] text-texte-secondaire">Heure</dt>
          <dd>{formatHoraire(r.heureDebut, r.heureFin)}</dd>
        </div>
      </dl>
      <p className="text-base font-semibold text-rouge empty:hidden" aria-live="polite">
        {erreur}
      </p>
    </li>
  );
}

/**
 * **Une réunion seule à sa date** (jour sans cours, ou pas encore placée) : une carte du Programme
 * comme celle d'un cours — jour, date, heure et lieu en tête —, qui ne porte que la réunion.
 */
export function CarteReunionProgramme({ r }: { r: ReunionDuProgramme }) {
  const [jour, ...reste] = formatDateCourte(r.date).split(" ");
  return (
    <article id={`reunion-${r.id}`} className="flex min-w-0 scroll-mt-24 flex-col gap-3 rounded-2xl border border-bordure/60 bg-surface p-4 shadow-carte">
      <header className="flex flex-wrap items-start justify-between gap-2 border-b border-bordure/60 pb-2">
        <Link href={`/reunions/${r.id}`} className="block text-texte no-underline hover:text-primaire">
          <span className="block text-base uppercase tracking-wide text-texte-secondaire">{jour}</span>
          <span className="block font-bold">{reste.join(" ")}</span>
          <span className="block text-base text-texte-secondaire">
            {formatHeure(r.heureDebut)}&nbsp;· {r.lieu}
          </span>
        </Link>
        <span className="rounded-md bg-encre px-2 py-0.5 text-sm font-semibold text-encre-texte">{ETIQUETTE_REUNION}</span>
      </header>
      <ReunionsPlacees reunions={[r]} retirable={false} nbParties={1} />
    </article>
  );
}
