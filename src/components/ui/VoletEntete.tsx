"use client";

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icone, type NomIcone } from "./Icone";

/**
 * **Un volet de l'en-tête** — le bouton rond, sa bulle, et le panneau qu'il ouvre : feuille sous
 * l'en-tête au téléphone, bulle ancrée à droite de l'icône sur grand écran. Extrait du volet des
 * événements pour servir aussi au Bureau : **une seule mécanique** (focus, Échap, appui au dehors),
 * deux contenus.
 *
 * Le contenu reçoit `fermer`, pour qu'un lien suivi referme le volet sans rendre le focus au bouton.
 */
export function VoletEntete({
  icone,
  titre,
  titrePanneau,
  pastille,
  libellePastille,
  prefixeActif,
  onOuvrir,
  enTete,
  pied,
  children,
}: {
  icone: NomIcone;
  /** Le nom du bouton (et le titre du volet, sauf `titrePanneau`) */
  titre: string;
  /** Le titre affiché en tête du volet, quand il diffère du nom du bouton */
  titrePanneau?: string;
  /** La bulle du bouton (0 = pas de bulle) */
  pastille: number;
  /** Le nom accessible du bouton quand la bulle est là (« Événements, 2 nouveautés ») */
  libellePastille: string;
  /** Le bouton s'allume sur les pages qui commencent par ce chemin */
  prefixeActif: string;
  onOuvrir?: () => void;
  /** À droite du titre (une bascule, un compteur) */
  enTete?: ReactNode;
  pied?: (fermer: () => void) => ReactNode;
  children: (fermer: () => void) => ReactNode;
}) {
  const [ouvert, setOuvert] = useState(false);
  const bouton = useRef<HTMLButtonElement>(null);
  const panneau = useRef<HTMLDivElement>(null);
  const enveloppe = useRef<HTMLSpanElement>(null);
  const id = useId();
  const actif = usePathname().startsWith(prefixeActif);

  const ouvrir = useCallback(() => {
    setOuvert(true);
    onOuvrir?.();
  }, [onOuvrir]);

  const fermer = useCallback((rendreLeFocus = true) => {
    setOuvert(false);
    if (rendreLeFocus) bouton.current?.focus();
  }, []);

  // Le focus entre dans le volet dès qu'il s'ouvre : au clavier comme au lecteur d'écran, on est
  // porté là où l'on vient de demander à aller.
  useEffect(() => {
    if (ouvert) panneau.current?.focus();
  }, [ouvert]);

  useEffect(() => {
    if (!ouvert) return;
    const auClavier = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        fermer();
      }
    };
    // `pointerdown` plutôt que `click` : le volet se referme dès l'appui, avant que le clic
    // n'atteigne ce qu'il visait — c'est ce qu'on attend d'un menu.
    const auDehors = (e: PointerEvent) => {
      if (!enveloppe.current?.contains(e.target as Node)) fermer(false);
    };
    document.addEventListener("keydown", auClavier);
    document.addEventListener("pointerdown", auDehors);
    return () => {
      document.removeEventListener("keydown", auClavier);
      document.removeEventListener("pointerdown", auDehors);
    };
  }, [ouvert, fermer]);

  const fermerSansFocus = () => fermer(false);

  return (
    <span ref={enveloppe} className="relative flex">
      <button
        ref={bouton}
        type="button"
        onClick={() => (ouvert ? fermer() : ouvrir())}
        aria-expanded={ouvert}
        aria-controls={id}
        // Le nom accessible porte la nouveauté : une pastille ne dit rien à un lecteur d'écran.
        aria-label={pastille > 0 ? libellePastille : titre}
        title={titre}
        className={`relative flex min-h-12 w-12 items-center justify-center rounded-full text-encre-texte hover:bg-white/10 ${
          ouvert || actif ? "bg-white/15 text-marque ring-1 ring-marque/50" : ""
        }`}
      >
        <Icone nom={icone} taille={22} />
        {pastille > 0 && (
          <span
            aria-hidden
            className="pointer-events-none absolute right-0 top-1 flex h-[1.125rem] min-w-[1.125rem] items-center justify-center rounded-full bg-primaire px-1 text-[0.6875rem] font-bold leading-none text-primaire-texte ring-2 ring-encre"
          >
            {pastille > 9 ? "9+" : pastille}
          </span>
        )}
      </button>

      {ouvert && (
        <div
          id={id}
          ref={panneau}
          tabIndex={-1}
          role="dialog"
          aria-label={titrePanneau ?? titre}
          // Téléphone : feuille pleine largeur accrochée sous l'en-tête (h-20). Grand écran : volet
          // ancré à droite de l'icône. Hauteur bornée dans les deux cas, la liste défile dedans.
          // Sur téléphone, la borne retire l'en-tête (5 rem) **et la barre d'onglets du bas** (~5,5 rem
          // + la zone du geste d'accueil) : sans elle, la barre recouvrait le pied du volet et coupait
          // ses boutons (constaté sur téléphone).
          className="fixed inset-x-0 top-20 z-20 flex max-h-[calc(100dvh-11rem-env(safe-area-inset-bottom,0px))] flex-col overflow-hidden border-b border-bordure bg-surface text-texte shadow-carte sm:absolute sm:inset-x-auto sm:right-0 sm:top-[calc(100%+0.5rem)] sm:max-h-[30rem] sm:w-[22rem] sm:rounded-2xl sm:border"
        >
          <div className="flex items-center justify-between gap-2 border-b border-bordure/60 px-4 py-3">
            <h2 className="text-lg font-bold">{titrePanneau ?? titre}</h2>
            {enTete}
          </div>
          {children(fermerSansFocus)}
          {pied && <div className="flex flex-wrap items-center justify-between gap-2 border-t border-bordure/60 px-4 py-3">{pied(fermerSansFocus)}</div>}
        </div>
      )}
    </span>
  );
}

/**
 * La bascule à deux positions d'un volet (« À venir / Passé », « En cours / Archivés ») : des boutons
 * qui ne quittent pas le volet — rien à mettre dans l'adresse de la page.
 */
export function BasculeVolet<T extends string>({
  valeurs,
  libelles,
  valeur,
  choisir,
}: {
  valeurs: readonly T[];
  libelles: Record<T, string>;
  valeur: T;
  choisir: (v: T) => void;
}) {
  return (
    <span className="flex shrink-0 rounded-full border border-bordure bg-fond p-0.5 text-sm font-semibold">
      {valeurs.map((v) => (
        <button
          key={v}
          type="button"
          onClick={() => choisir(v)}
          aria-pressed={v === valeur}
          className={`flex min-h-12 items-center whitespace-nowrap rounded-full px-3 ${v === valeur ? "bg-primaire text-primaire-texte" : "text-texte-secondaire"}`}
        >
          {libelles[v]}
        </button>
      ))}
    </span>
  );
}

/**
 * **Créer, depuis un volet** (« Nouvel événement », « Écrire un message ») : un bouton rond au crayon,
 * le même geste que le crayon des listes, nommé pour le lecteur d'écran et en infobulle.
 */
export function LienCrayon({ href, libelle, onClick, className = "" }: { href: string; libelle: string; onClick?: () => void; className?: string }) {
  return (
    <Link
      href={href}
      onClick={onClick}
      aria-label={libelle}
      title={libelle}
      className={`flex size-12 shrink-0 items-center justify-center rounded-full bg-primaire text-primaire-texte no-underline shadow-bouton hover:brightness-110 ${className}`}
    >
      <Icone nom="crayon" taille={20} />
    </Link>
  );
}

/**
 * **« Tout marquer comme lu »**, toujours présent au pied d'un volet (Delta) : actif s'il reste des
 * non lus, grisé sinon — on sait où il est, même quand il n'y a rien à faire.
 */
export function ToutMarquerLu({ actif, onClick }: { actif: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      disabled={!actif}
      onClick={onClick}
      className="min-h-12 font-semibold text-primaire disabled:cursor-default disabled:text-texte-secondaire disabled:opacity-60"
    >
      Tout marquer comme lu
    </button>
  );
}
