import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth/current-user";
import { ecritureFermee } from "@/lib/constants";
import { formatDateCourte, formatHeure, seanceCommencee, todayIso, addDays } from "@/lib/dates";
import { db } from "@/lib/db";
import { getLieux } from "@/lib/planning";
import { reunionPour } from "@/lib/reunions";
import { CarteReunion } from "@/components/reunions/CarteReunion";
import { GestesReunion, type CoursPlacable } from "@/components/reunions/GestesReunion";
import { Carte } from "@/components/ui/Carte";

type Props = { params: Promise<{ id: string }> };

export const metadata: Metadata = { title: "Réunion" };

/**
 * **La page d'une réunion du Bureau** : sa carte (répondre, procuration, qui vient), son ordre du jour,
 * le message qui la convoque, et — pour le groupe Bureau — ses gestes. Introuvable pour qui n'est ni
 * convoqué ni du groupe Bureau : on ne confirme pas qu'elle existe.
 */
export default async function PageReunion({ params }: Props) {
  const user = await requireUser();
  const { id } = await params;
  const r = await reunionPour(user, id);
  if (!r) notFound();

  let cours: CoursPlacable[] = [];
  let lieux: { cle: string; lieu: string; adresse: string }[] = [];
  if (r.gestion) {
    const aujourdHui = todayIso();
    const [seances, l] = await Promise.all([
      db.session.findMany({
        where: { annulee: false, date: { gte: aujourdHui, lte: addDays(aujourdHui, 180) } },
        select: { id: true, date: true, heureDebut: true, lieu: true, period: { select: { statut: true } }, parties: { select: { bloc: true } } },
        orderBy: [{ date: "asc" }, { heureDebut: "asc" }],
        take: 80,
      }),
      getLieux(),
    ]);
    cours = seances
      .filter((s) => !ecritureFermee(s.period.statut) && !seanceCommencee(s.date, s.heureDebut))
      .map((s) => ({
        id: s.id,
        libelle: `${formatDateCourte(s.date)} · ${formatHeure(s.heureDebut)} · ${s.lieu}`,
        parties: Math.max(1, ...s.parties.map((p) => p.bloc)),
        memeJour: s.date === r.date,
      }))
      // Le cours du même jour en premier : c'est presque toujours celui qu'on cherche.
      .sort((a, b) => Number(b.memeJour) - Number(a.memeJour));
    lieux = l.map((x) => ({ cle: x.cle, lieu: x.lieu, adresse: x.adresse }));
  }

  return (
    <div className="flex flex-col gap-4">
      <Link href="/seances" className="inline-flex min-h-12 w-fit items-center gap-1 font-semibold text-lien">
        ‹ Séances
      </Link>
      <h1 className="font-titre text-3xl">Réunion</h1>
      <CarteReunion r={r} lienFiche={false} />

      {(r.description.trim() || r.messageId || r.placement) && (
        <Carte titre="Ordre du jour">
          <div className="flex flex-col gap-3">
            {r.description.trim() ? <p className="max-w-prose whitespace-pre-line">{r.description.trim()}</p> : <p className="text-texte-secondaire">Pas d&apos;ordre du jour écrit.</p>}
            {r.placement && (
              <p className="text-texte-secondaire">
                Placée dans le programme du cours du{" "}
                <Link href={`/planning?date=${r.placement.date}#seance-${r.placement.sessionId}`} className="font-semibold text-lien underline">
                  {formatDateCourte(r.placement.date).toLowerCase()} à {formatHeure(r.placement.heureDebut)}
                </Link>
                .
              </p>
            )}
            {r.messageId && (
              <Link href={`/bureau/message/${r.messageId}`} className="inline-flex min-h-12 w-fit items-center gap-1 font-semibold text-lien underline decoration-bordure underline-offset-4">
                Le message de convocation <span aria-hidden>›</span>
              </Link>
            )}
          </div>
        </Carte>
      )}

      {r.gestion && (
        <GestesReunion
          reunionId={r.id}
          annulee={r.annulee}
          commencee={r.commencee}
          placee={r.placement !== null}
          cours={cours}
          lieux={lieux}
          reglages={{
            jour: r.date,
            debut: r.heureDebut,
            fin: r.heureFin,
            lieu: r.lieu,
            adresse: r.adresse,
            procurationsPermises: r.procurationsPermises,
            procurationsMax: r.procurationsMax,
            placer: r.placerDansProgramme,
          }}
        />
      )}
    </div>
  );
}
