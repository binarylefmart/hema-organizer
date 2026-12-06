"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Icone } from "./Icone";
import { useEcranTelephone } from "./useEcranTelephone";

/**
 * **Le bouton crayon** — la porte vers la sélection des séances et vers la modification du planning.
 *
 * **Le crayon seul, sans texte ni bulle** : il est assez explicite. Son nom (`libelle`) reste pour le lecteur d'écran et l'infobulle de la souris.
 *
 * - **Au téléphone**, rond et flottant en bas à droite, au-dessus de la barre d'onglets : il reste sous
 *   le pouce pendant qu'on fait défiler la liste et ne prend aucune ligne à la page.
 * - **Sur ordinateur**, le même rond flottant, en bas à droite de la fenêtre — sans barre d'onglets à
 *   enjamber.
 *
 * Il mène quelque part (`href`) ou agit sur place (`onClick`).
 */
export function BoutonCrayon({ libelle, href, onClick }: { libelle: string; href?: string; onClick?: () => void }) {
  const telephone = useEcranTelephone();
  /*
   * **Rendu dans `body`, par un portail.** Sur ordinateur, la liste vit dans un `@container` : la
   * containment de mise en page en fait le bloc de référence des `fixed`, et le crayon se collait au
   * bas de la colonne au lieu du bas de la fenêtre. Monté seulement côté navigateur.
   */
  const [monte, setMonte] = useState(false);
  useEffect(() => setMonte(true), []);
  const rond =
    "grid place-items-center rounded-full bg-primaire text-primaire-texte transition active:scale-95 focus-visible:outline focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-texte";
  const forme = `${rond} size-16 shadow-[0_6px_16px_rgba(0,0,0,0.35)]`;
  const icone = <Icone nom="crayon" taille={28} />;
  const bouton = href ? (
    <Link href={href} aria-label={libelle} title={libelle} className={forme}>
      {icone}
    </Link>
  ) : (
    <button type="button" onClick={onClick} aria-label={libelle} title={libelle} className={forme}>
      {icone}
    </button>
  );
  if (!monte) return null;
  return createPortal(
    <div
      // `--decalage-crayon` : le crayon remonte d'un cran quand le bouton du Drive est posé sous lui
      // (`globals.css`, `body:has([data-bouton-drive])`).
      className={`fixed z-20 ${
        telephone ? "right-4 bottom-[calc(env(safe-area-inset-bottom,0px)+6.5rem+var(--decalage-crayon,0px))]" : "right-8 bottom-[calc(2rem+var(--decalage-crayon,0px))]"
      }`}
      data-bouton-crayon
    >
      {bouton}
    </div>,
    document.body,
  );
}
