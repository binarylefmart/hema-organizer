import { versApercu, type MessageLu } from "@/lib/bureau";
import { grouperArchivesParAnnee } from "@/lib/bureau-archives";
import { formatDateLongue } from "@/lib/dates";
import { Alerte } from "@/components/ui/Alerte";
import { Icone } from "@/components/ui/Icone";
import { ListeApercus } from "./ApercuMessage";
import { BasculeArchives } from "./BasculeArchives";

/**
 * **La vue des messages, la même pour tout le monde** (Delta : « la même vue pour tout le monde ») —
 * le fil (`/bureau/fil`) et l'onglet Messages de l'espace Bureau la partagent : bascule « En cours /
 * Archivés », nombre de messages, épinglés en tête ; les archivés se rangent par année puis par
 * période (menus dépliants). `messages` : les messages publiés lisibles (hors documents seuls).
 */
export function FilMessages({
  messages,
  archives,
  href,
  userId,
}: {
  messages: readonly MessageLu[];
  archives: boolean;
  href: (archives: boolean) => string;
  userId: string;
}) {
  const liste = messages.filter((m) => (archives ? m.archive : !m.archive));
  const tries = liste;
  const apercus = (l: readonly MessageLu[]) => l.map((m) => versApercu(m, userId));
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <BasculeArchives archives={archives} href={href} />
        {tries.length > 0 && (
          <p className="text-texte-secondaire">
            {tries.length} message{tries.length > 1 ? "s" : ""}
          </p>
        )}
      </div>
      {tries.length === 0 ? (
        <Alerte type="info" titre={archives ? "Aucun message archivé" : "Aucun message en cours"}>
          {archives ? "Les messages des périodes terminées se rangent ici." : "Les messages du bureau de l'association apparaîtront ici."}
        </Alerte>
      ) : archives ? (
        <ArchivesParAnnee archives={liste} apercus={apercus} />
      ) : (
        // **Les épinglés à part, pour tout le monde** (Delta) : leur intitulé, puis une séparation franche
        // avant les autres — comme dans le volet du parchemin.
        <div className="flex flex-col gap-3">
          {[
            { cle: "epingles", titre: "Épinglés", icone: "etiquette" as const, lignes: liste.filter((m) => m.epingle) },
            { cle: "autres", titre: "Messages", icone: "parchemin" as const, lignes: liste.filter((m) => !m.epingle) },
          ]
            .filter((g) => g.lignes.length > 0)
            .map((g, rang, groupes) => (
              <section key={g.cle} aria-labelledby={`fil-${g.cle}`} className={rang > 0 ? "border-t-4 border-bordure/60 pt-4" : ""}>
                {/* L'intitulé « Messages » n'a de sens qu'à côté des épinglés. */}
                {(g.cle === "epingles" || groupes.length > 1) && (
                  <h2 id={`fil-${g.cle}`} className="mb-2 flex items-center gap-1.5 text-base font-semibold text-texte-secondaire">
                    <Icone nom={g.icone} taille={16} />
                    {g.titre}
                  </h2>
                )}
                <ListeApercus apercus={apercus(g.lignes)} />
              </section>
            ))}
        </div>
      )}
    </>
  );
}

/** Les archivés, par année puis par période, en menus dépliants (l'année la plus récente ouverte). */
function ArchivesParAnnee({ archives, apercus }: { archives: readonly MessageLu[]; apercus: (l: readonly MessageLu[]) => ReturnType<typeof versApercu>[] }) {
  const annees = grouperArchivesParAnnee([...archives]);
  return (
    <div className="flex flex-col gap-3">
      {annees.map((a, rang) => (
        <details key={a.annee} open={rang === 0} className="group/annee rounded-2xl border border-bordure bg-surface-douce">
          <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
            <Icone nom="calendrier" taille={22} className="shrink-0 text-primaire" />
            <span className="min-w-0 flex-1">
              <span className="block text-lg font-semibold">{a.annee}</span>
              <span className="block text-sm text-texte-secondaire">
                {a.nombre} message{a.nombre > 1 ? "s" : ""} · {a.periodes.length} période{a.periodes.length > 1 ? "s" : ""}
              </span>
            </span>
            <Icone nom="chevronBas" taille={22} className="shrink-0 transition-transform group-open/annee:rotate-180" />
          </summary>
          <div className="flex flex-col gap-3 border-t border-bordure/60 p-3">
            {a.periodes.map((g) => {
              const efface = g.messages.map((m) => m.effaceLe).filter(Boolean).sort()[0];
              const n = g.messages.length;
              return (
                <details key={g.cle} className="group rounded-2xl border border-bordure bg-surface shadow-carte">
                  <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
                    <Icone nom="parchemin" taille={22} className="shrink-0 text-primaire" />
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold">{g.titre}</span>
                      <span className="block text-sm text-texte-secondaire">
                        {n} message{n > 1 ? "s" : ""}
                        {efface && ` · effacement à partir du ${formatDateLongue(efface).toLowerCase()}`}
                      </span>
                    </span>
                    <Icone nom="chevronBas" taille={22} className="shrink-0 transition-transform group-open:rotate-180" />
                  </summary>
                  <div className="border-t border-bordure/60 p-3">
                    <ListeApercus apercus={apercus(g.messages)} />
                  </div>
                </details>
              );
            })}
          </div>
        </details>
      ))}
    </div>
  );
}
