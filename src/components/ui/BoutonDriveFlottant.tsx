"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { driveVisibleSur } from "./drive-flottant";
import { createPortal } from "react-dom";
import { Icone } from "./Icone";
import { useEcranTelephone } from "./useEcranTelephone";

/**
 * **Le Drive du club, flottant sur les pages de base** (`driveVisibleSur`) — même rond que le crayon
 * (`BoutonCrayon`), à la même place en bas à droite. Quand une page a aussi son crayon, le Drive
 * reste en bas et **le crayon remonte d'un cran** (`--decalage-crayon`, `globals.css`). Il s'efface
 * pendant une sélection (barre du bas) pour ne rien recouvrir.
 *
 * Rendu dans `body` par un portail, pour la même raison que le crayon : un `@container` ancêtre
 * capturerait le `fixed`. Monté seulement côté navigateur.
 */
export function BoutonDriveFlottant({ lien }: { lien: string }) {
  const telephone = useEcranTelephone();
  // La mise en page ne se re-rend pas d'une page à l'autre : c'est l'adresse, lue ici, qui décide.
  const chemin = usePathname();
  const [monte, setMonte] = useState(false);
  useEffect(() => setMonte(true), []);
  if (!monte || !driveVisibleSur(chemin)) return null;
  return createPortal(
    <div className={`fixed z-20 ${telephone ? "right-4 bottom-[calc(env(safe-area-inset-bottom,0px)+6.5rem)]" : "right-8 bottom-8"}`} data-bouton-drive>
      <a
        href={lien}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Ouvrir le Drive du club"
        title="Drive du club"
        className="grid size-16 place-items-center rounded-full border-2 border-primaire bg-surface text-primaire shadow-[0_6px_16px_rgba(0,0,0,0.35)] transition active:scale-95 focus-visible:outline focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-texte"
      >
        <Icone nom="dossier" taille={28} />
      </a>
    </div>,
    document.body,
  );
}
