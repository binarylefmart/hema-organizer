"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { annulerReunion, modifierReunion, placerReunion, retablirReunion, retirerReunionDuProgramme, supprimerReunion } from "@/actions/reunions";
import type { FormState } from "@/lib/form";
import type { ReglagesReunion } from "@/lib/reunions-regles";
import { ChampsReunion, type LieuChoix } from "@/components/bureau/EtapeReunion";
import { Alerte } from "@/components/ui/Alerte";
import { Bouton } from "@/components/ui/Bouton";
import { Carte } from "@/components/ui/Carte";
import { ChampListe } from "@/components/ui/ChampListe";
import { Icone } from "@/components/ui/Icone";
import { ZoneTexte } from "@/components/ui/ZoneTexte";

export type CoursPlacable = { id: string; libelle: string; parties: number; memeJour: boolean };

/**
 * **Ce que le groupe Bureau peut faire d'une réunion**, sous sa carte : la placer dans un cours (ou
 * l'en retirer), la modifier, l'annuler ou la rétablir, l'effacer. Chaque geste qui défait demande
 * confirmation. Seule l'annulation prévient les convoqués ; le reste se dit par un message.
 */
export function GestesReunion({
  reunionId,
  annulee,
  commencee,
  placee,
  cours,
  lieux,
  reglages,
}: {
  reunionId: string;
  annulee: boolean;
  commencee: boolean;
  placee: boolean;
  cours: CoursPlacable[];
  lieux: readonly LieuChoix[];
  reglages: ReglagesReunion;
}) {
  const router = useRouter();
  const [etat, setEtat] = useState<FormState>({});
  const [enCours, demarrer] = useTransition();
  const [coursChoisi, setCoursChoisi] = useState(cours[0]?.id ?? "");
  const [bloc, setBloc] = useState("1");
  const [motif, setMotif] = useState("");
  const [version, setVersion] = useState(0);

  const lancer = (geste: () => Promise<FormState>, apres?: (r: FormState) => void) =>
    demarrer(async () => {
      try {
        const r = await geste();
        setEtat(r);
        apres?.(r);
        router.refresh();
      } catch {
        setEtat({ erreur: "Le geste n'a pas abouti (connexion ?). Réessaie." });
      }
    });

  const modifier = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    lancer(() => modifierReunion({}, fd), (r) => r.succes && setVersion((v) => v + 1));
  };

  const parties = cours.find((c) => c.id === coursChoisi)?.parties ?? 1;
  const figee = commencee && !annulee;

  return (
    <Carte titre="Que veux-tu faire ?">
      <div className="flex flex-col gap-6">
        {etat.erreur && <Alerte type="erreur">{etat.erreur}</Alerte>}
        {etat.succes && <Alerte type="succes">{etat.succes}</Alerte>}

        {!annulee && !figee && (
          <section className="flex flex-col gap-3">
            <h3 className="text-lg font-semibold">Dans le programme</h3>
            {placee ? (
              <Bouton type="button" variante="danger" disabled={enCours} onClick={() => lancer(() => retirerReunionDuProgramme(reunionId))}>
                <Icone nom="alerte" taille={18} />
                Retirer du cours
              </Bouton>
            ) : cours.length === 0 ? (
              <p className="text-texte-secondaire">Aucun cours à venir ne peut l&apos;accueillir : elle garde sa propre ligne à sa date.</p>
            ) : (
              <>
                <ChampListe
                  label="Placer dans le cours du…"
                  id={`placer-${reunionId}`}
                  valeur={coursChoisi}
                  onChange={(v) => {
                    setCoursChoisi(v);
                    setBloc("1");
                  }}
                  entrees={cours.map((c) => ({ valeur: c.id, libelle: c.memeJour ? `${c.libelle} — même jour` : c.libelle }))}
                />
                {parties > 1 && (
                  <ChampListe
                    label="Dans quelle partie ?"
                    id={`placer-bloc-${reunionId}`}
                    valeur={bloc}
                    onChange={setBloc}
                    entrees={Array.from({ length: parties }, (_, i) => ({ valeur: String(i + 1), libelle: `Partie ${i + 1}` }))}
                  />
                )}
                <Bouton
                  type="button"
                  disabled={enCours || !coursChoisi}
                  onClick={() => lancer(() => placerReunion({ reunionId, sessionId: coursChoisi, bloc: Number(bloc) }))}
                >
                  Placer
                </Bouton>
              </>
            )}
          </section>
        )}

        {!annulee && !figee && (
          <details className="group">
            <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 text-lg font-semibold [&::-webkit-details-marker]:hidden">
              Modifier le jour, l&apos;heure ou le lieu <span aria-hidden className="transition group-open:rotate-90">›</span>
            </summary>
            <form onSubmit={modifier} className="mt-3 flex flex-col gap-4" noValidate key={version}>
              <input type="hidden" name="reunionId" value={reunionId} />
              <ChampsReunion lieux={lieux} initial={reglages} erreurs={etat.erreurs} prefixeId={`modifier-${reunionId}`} />
              <p className="text-sm text-texte-secondaire">Personne n&apos;est prévenu : pour l&apos;annoncer, corrige ou publie un message.</p>
              <Bouton type="submit" disabled={enCours}>
                Enregistrer
              </Bouton>
            </form>
          </details>
        )}

        {!figee && (
          <section className="flex flex-col gap-3">
            {annulee ? (
              <Bouton type="button" variante="secondaire" disabled={enCours} onClick={() => lancer(() => retablirReunion(reunionId))}>
                Rétablir la réunion
              </Bouton>
            ) : (
              <>
                <ZoneTexte
                  label="Motif de l'annulation (facultatif)"
                  name="motif"
                  id={`motif-${reunionId}`}
                  value={motif}
                  onChange={(e) => setMotif(e.currentTarget.value)}
                  maxLength={300}
                  rows={2}
                  aide="Envoyé aux convoqués avec l'annulation."
                />
                <Bouton
                  type="button"
                  variante="danger"
                  disabled={enCours}
                  onClick={() => {
                    if (window.confirm("Annuler la réunion ? Les convoqués seront prévenus.")) lancer(() => annulerReunion(reunionId, motif));
                  }}
                >
                  Annuler la réunion
                </Bouton>
              </>
            )}
          </section>
        )}

        <section className="flex flex-col gap-3 border-t border-bordure/60 pt-4">
          <Bouton
            type="button"
            variante="danger"
            disabled={enCours}
            onClick={() => {
              if (window.confirm("Effacer la réunion, ses réponses et ses procurations ? Cela ne se rattrape pas. Personne n'est prévenu.")) {
                lancer(
                  () => supprimerReunion(reunionId),
                  (r) => r.succes && router.push("/seances"),
                );
              }
            }}
          >
            <Icone nom="alerte" taille={18} />
            Effacer la réunion
          </Bouton>
        </section>
      </div>
    </Carte>
  );
}
