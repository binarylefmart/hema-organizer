import Link from "next/link";

/**
 * La bascule « En cours / Archivés » des pages du Bureau, dans l'adresse (`?quand=archives`) — la
 * même forme que « À venir / Passé » du fil des événements (`BasculeTemps`).
 */
export function BasculeArchives({ archives, href }: { archives: boolean; href: (archives: boolean) => string }) {
  return (
    <nav aria-label="Période affichée" className="flex self-start rounded-full border border-bordure bg-surface p-0.5 text-sm font-semibold">
      {[false, true].map((a) => {
        const actif = a === archives;
        return (
          <Link
            key={String(a)}
            href={href(a)}
            aria-current={actif ? "page" : undefined}
            className={`flex min-h-11 items-center whitespace-nowrap rounded-full px-2.5 no-underline sm:px-4 ${actif ? "bg-primaire text-primaire-texte" : "text-texte-secondaire"}`}
          >
            {a ? "Archivés" : "En cours"}
          </Link>
        );
      })}
    </nav>
  );
}
