import Link from "next/link";
import type { ApercuMessage } from "@/lib/bureau";
import { Icone } from "@/components/ui/Icone";

/**
 * **Un message en aperçu** : point « non lu », titre, auteur et date, début du texte, pièces jointes.
 * Un appui ouvre **la page du message, et elle seule** (`/bureau/message/<id>`). Sert au volet du
 * parchemin comme aux listes de la page Bureau : le même aperçu partout.
 */
export function LigneApercuMessage({ apercu: a, onOuvrir }: { apercu: ApercuMessage; onOuvrir?: () => void }) {
  return (
    // Un épinglé (règlement, statuts) est surligné d'une couleur pâle ; son point « non lu » reste tant qu'il n'est pas lu.
    <Link
      href={`/bureau/message/${a.id}`}
      onClick={onOuvrir}
      className={`flex gap-3 px-4 py-3 text-texte no-underline ${a.epingle ? "bg-primaire-doux/60 hover:bg-primaire-doux" : "hover:bg-surface-douce"}`}
    >
      <span className="flex w-3 shrink-0 justify-center pt-2">
        {a.nonLu && <span className="size-2.5 rounded-full bg-primaire" aria-label="Non lu" />}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex items-start gap-2">
          <span className={`min-w-0 flex-1 ${a.nonLu ? "font-bold" : "font-semibold"}`}>{a.titre}</span>
          {a.epingle && <Icone nom="etiquette" taille={16} className="mt-1 shrink-0 text-texte-secondaire" aria-label="Épinglé" />}
        </span>
        <span className="text-sm text-texte-secondaire">
          {a.auteur} · {a.date}
        </span>
        {a.extrait && <span className="line-clamp-2 text-sm text-texte-secondaire">{a.extrait}</span>}
        {a.documents > 0 && (
          <span className="flex items-center gap-1 text-sm text-texte-secondaire">
            <Icone nom="livre" taille={14} /> {a.documents} pièce{a.documents > 1 ? "s" : ""} jointe{a.documents > 1 ? "s" : ""}
          </span>
        )}
      </span>
      <Icone nom="chevronBas" taille={18} className="mt-1 shrink-0 -rotate-90 text-texte-secondaire" />
    </Link>
  );
}

/** Une liste d'aperçus, encadrée comme une carte (page Bureau). */
export function ListeApercus({ apercus }: { apercus: ApercuMessage[] }) {
  return (
    <ul className="divide-y divide-bordure/60 overflow-hidden rounded-2xl border border-bordure bg-surface shadow-carte">
      {apercus.map((a) => (
        <li key={a.id}>
          <LigneApercuMessage apercu={a} />
        </li>
      ))}
    </ul>
  );
}
