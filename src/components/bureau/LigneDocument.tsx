import { libelleTaille } from "@/lib/bureau-documents";
import { Icone } from "@/components/ui/Icone";

/**
 * Une pièce jointe : son nom (un appui l'**ouvre** — PDF et images dans le navigateur) et, à côté,
 * une **flèche** qui la **télécharge** (`?telecharger=1`, servie en pièce jointe). Pour tout le monde.
 */
export function LigneDocument({
  id,
  nom,
  taille,
  detail,
  fond = "bg-surface-douce",
}: {
  id: string;
  nom: string;
  taille: number;
  detail?: string;
  fond?: string;
}) {
  const url = `/api/bureau/document/${id}`;
  return (
    <div className={`flex min-h-12 items-center gap-2 rounded-xl border border-bordure ${fond} py-1 pl-3 pr-1`}>
      <a href={url} target="_blank" rel="noopener" className="flex min-h-11 min-w-0 flex-1 items-center gap-3 no-underline hover:underline">
        <Icone nom="livre" taille={20} className="shrink-0 text-primaire" />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">{nom}</span>
          {detail && <span className="block truncate text-sm text-texte-secondaire">{detail}</span>}
        </span>
        <span className="shrink-0 text-sm text-texte-secondaire">{libelleTaille(taille)}</span>
      </a>
      <a
        href={`${url}?telecharger=1`}
        download={nom}
        aria-label={`Télécharger ${nom}`}
        title="Télécharger"
        className="flex size-11 shrink-0 items-center justify-center rounded-full text-primaire no-underline hover:bg-primaire-doux"
      >
        <Icone nom="telecharger" taille={22} />
      </a>
    </div>
  );
}
