"use client";

import Link from "next/link";
import { supprimerMessageBureau } from "@/actions/bureau";
import { Alerte } from "@/components/ui/Alerte";
import { BoutonAction } from "@/components/ui/BoutonAction";
import { Icone } from "@/components/ui/Icone";

export type BrouillonLigne = { id: string; titre: string; auteur: string; creeLe: string; categorieLibelle: string; documents: number };

/**
 * **L'onglet « Brouillons »** (groupe Bureau) : la liste compacte des messages rangés. En choisir un le
 * **recharge dans le formulaire** (`?vue=ecrire&brouillon=`) ; « Effacer » le retire.
 */
export function ListeBrouillons({ brouillons }: { brouillons: readonly BrouillonLigne[] }) {
  if (brouillons.length === 0) {
    return <Alerte type="info">Aucun brouillon. Le crayon ouvre un nouveau message ; « Enregistrer en brouillon » le range ici pour plus tard.</Alerte>;
  }
  return (
    <ul className="flex flex-col gap-2">
      {brouillons.map((b) => (
        <li key={b.id} className="flex items-center gap-2 rounded-xl border border-bordure bg-surface py-1 pl-3 pr-1">
          <Link href={`/bureau?vue=ecrire&brouillon=${b.id}`} className="flex min-h-12 min-w-0 flex-1 flex-col items-start py-1 text-left text-texte no-underline">
            <span className="w-full truncate font-semibold">{b.titre}</span>
            <span className="w-full truncate text-sm text-texte-secondaire">
              {b.categorieLibelle} · {b.auteur} · {b.creeLe}
              {b.documents > 0 ? ` · ${b.documents} document${b.documents > 1 ? "s" : ""}` : ""}
            </span>
          </Link>
          <span className="hidden shrink-0 text-sm font-semibold text-primaire ordi:inline">Reprendre</span>
          <BoutonAction
            variante="danger"
            taille="petite"
            action={() => supprimerMessageBureau(b.id)}
            confirmation={`Effacer le brouillon « ${b.titre} » ?`}
            enCours="…"
            aria-label={`Effacer le brouillon ${b.titre}`}
          >
            <Icone nom="alerte" taille={16} />
            Effacer
          </BoutonAction>
        </li>
      ))}
    </ul>
  );
}
