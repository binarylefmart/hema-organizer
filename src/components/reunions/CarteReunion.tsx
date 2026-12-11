"use client";

import Link from "next/link";
import { useEffect, useOptimistic, useState, useTransition } from "react";
import { procurationReunion, repondreReunion } from "@/actions/reunions";
import { ATTENDANCE_STATUTS, type AttendanceStatut } from "@/lib/constants";
import { formatDateSansAnnee, formatHoraire, lienCarte } from "@/lib/dates";
import { STATUT_LABELS } from "@/lib/presences";
import { ETIQUETTE_REUNION } from "@/lib/reunions-regles";
import type { ReunionCarte } from "@/lib/reunions";
import { STYLES_PRESENCE } from "@/components/seances/BoutonsPresence";
import { ChampListe } from "@/components/ui/ChampListe";
import { Icone } from "@/components/ui/Icone";

/**
 * **La carte d'une réunion du Bureau** : la carte d'une séance, avec l'étiquette « Réunion du
 * Bureau » et son titre. Mêmes trois boutons, mêmes chiffres, même « Qui vient ? ».
 *
 * Après « Absent » ou « Peut-être », quand la réunion les accepte, le cadre **« Tu ne viens pas ? »**
 * propose de donner procuration — habillé comme « Quels cours vas-tu suivre ? » sous un « Présent ».
 * Le mandataire se choisit dans une liste déroulante (jamais en puces) ; la liste ne propose que des
 * convoqués qui peuvent encore la porter, le serveur refait la même vérification.
 */
export function CarteReunion({ r, lienFiche = true, dansSeance = false }: { r: ReunionCarte; lienFiche?: boolean; dansSeance?: boolean }) {
  const [optimiste, setOptimiste] = useOptimistic<string | null, string>(r.monStatut, (_p, n) => n);
  const [enCours, demarrer] = useTransition();
  const [message, setMessage] = useState<{ type: "ok" | "erreur"; texte: string } | null>(null);
  const verrouille = r.annulee || r.commencee || !r.convoque || r.suitLeCours;

  useEffect(() => {
    if (message?.type !== "ok") return;
    const t = setTimeout(() => setMessage(null), 2500);
    return () => clearTimeout(t);
  }, [message]);

  const choisir = (statut: AttendanceStatut) => {
    if (verrouille || enCours) return;
    demarrer(async () => {
      setOptimiste(statut);
      const res = await repondreReunion({ reunionId: r.id, statut });
      if (res.ok) setMessage({ type: "ok", texte: statut === "PRESENT" ? "C'est noté : tu viens." : statut === "ABSENT" ? "C'est noté : tu ne viens pas." : "C'est noté : à confirmer." });
      else setMessage({ type: "erreur", texte: res.erreur });
    });
  };

  const proposeProcuration =
    r.procurationsPermises && r.convoque && !r.annulee && !r.commencee && (optimiste === "ABSENT" || optimiste === "PEUT_ETRE");

  /*
   * **Dans la carte d'un cours** (la réunion y est placée) : pas de seconde date ni de seconds boutons —
   * la réponse au cours vaut pour la réunion. Restent ce qui lui est propre : son titre, son heure, la
   * procuration, ses chiffres sur les convoqués, et « Qui vient ? ».
   */
  if (dansSeance) {
    return (
      <section
        id={`reunion-${r.id}`}
        aria-label={`Réunion : ${r.titre}`}
        className={`flex flex-col gap-3 rounded-xl border p-3 ${r.annulee ? "border-rouge/30" : "border-bordure"} bg-surface-douce/60`}
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-md bg-encre px-2 py-0.5 text-sm font-semibold text-encre-texte">{ETIQUETTE_REUNION}</span>
          <span className="text-texte-secondaire">{formatHoraire(r.heureDebut, r.heureFin)}</span>
          {r.annulee && <span className="rounded-md bg-rouge-doux px-2 py-0.5 text-sm font-semibold text-rouge">Annulée</span>}
        </div>
        <p className="font-semibold">{r.titre}</p>
        {r.annulee ? (
          <p className="text-texte-secondaire">Réunion annulée{r.motifAnnulation ? ` — ${r.motifAnnulation}` : ""}.</p>
        ) : (
          <>
            {r.convoque && (
              <p className="text-texte-secondaire">
                {r.suitLeCours ? "Ta réponse au cours vaut pour la réunion." : "Tu es convoqué(e) : réponds sur la page de la réunion."}
              </p>
            )}
            {r.suitLeCours && proposeProcuration && <Procuration r={r} />}
            {r.procurationsRecues.length > 0 && (
              <p className="rounded-xl bg-surface px-3 py-2">
                Tu portes la voix de <strong>{r.procurationsRecues.join(", ")}</strong>.
              </p>
            )}
            <Chiffres r={r} />
          </>
        )}
        <div className="flex flex-wrap items-center justify-between gap-x-4">
          <QuiVient r={r} />
          <Link href={`/reunions/${r.id}`} className="inline-flex min-h-12 items-center gap-1 font-semibold text-lien underline decoration-bordure underline-offset-4">
            {r.gestion ? "Gérer la réunion" : "La réunion"} <span aria-hidden>›</span>
          </Link>
        </div>
      </section>
    );
  }

  return (
    <article
      id={`reunion-${r.id}`}
      aria-label={`Réunion du ${formatDateSansAnnee(r.date)} : ${r.titre}`}
      className={`flex scroll-mt-24 flex-col gap-4 rounded-2xl border p-4 shadow-carte tel:gap-3 sm:p-5 ${r.commencee && !r.annulee ? "bg-surface-douce text-texte-secondaire" : "bg-surface"} ${r.annulee ? "border-rouge/30" : "border-bordure"}`}
    >
      <header className="flex flex-wrap items-center gap-x-4 gap-y-1 tel:gap-y-0">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 className={`text-lg font-bold sm:text-xl ${r.annulee ? "line-through" : ""}`}>{formatDateSansAnnee(r.date)}</h2>
          <span className="inline-flex items-center gap-1 rounded-md bg-encre px-2 py-0.5 text-sm font-semibold text-encre-texte">{ETIQUETTE_REUNION}</span>
          {r.annulee && <span className="rounded-md bg-rouge-doux px-2 py-0.5 text-sm font-semibold text-rouge">Annulée</span>}
          {r.commencee && !r.annulee && <span className="rounded-md bg-surface px-2 py-0.5 text-sm font-semibold text-texte-secondaire">Commencé</span>}
        </div>
        <p className="basis-full text-lg font-semibold">{r.titre}</p>
        <p className="flex min-h-12 flex-wrap items-center gap-x-2 text-texte-secondaire tel:basis-full">
          <span>{formatHoraire(r.heureDebut, r.heureFin)}</span>
          <a
            href={lienCarte(r.lieu, r.adresse)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-12 items-center gap-1.5 underline decoration-bordure hover:text-lien hover:decoration-lien"
            title={r.adresse ? `${r.adresse} — ouvrir la carte` : "Ouvrir la carte"}
          >
            <Icone nom="lieu" taille={18} />
            {r.lieu}
          </a>
        </p>
      </header>

      {r.annulee ? (
        <p className="rounded-xl bg-rouge-doux p-3">Réunion annulée{r.motifAnnulation ? ` — ${r.motifAnnulation}` : ""}.</p>
      ) : (
        <>
          {r.convoque && r.suitLeCours && (
            <div className="flex flex-col gap-2">
              <p className="rounded-xl bg-surface-douce px-3 py-2">
                Cette réunion a lieu pendant le cours : <strong>ta réponse au cours vaut pour elle</strong>
                {r.monStatut ? ` (${STATUT_LABELS[r.monStatut as AttendanceStatut] ?? r.monStatut})` : " (pas encore de réponse)"}.{" "}
                {r.placement && (
                  <Link href={`/seances?date=${r.placement.date}`} className="font-semibold text-lien underline">
                    Répondre sur le cours ›
                  </Link>
                )}
              </p>
              {proposeProcuration && <Procuration r={r} />}
              {r.procurationsRecues.length > 0 && (
                <p className="rounded-xl bg-surface-douce px-3 py-2">
                  Tu portes la voix de <strong>{r.procurationsRecues.join(", ")}</strong>.
                </p>
              )}
            </div>
          )}
          {r.convoque && !r.suitLeCours && (
            <div className="flex flex-col gap-2">
              <div role="group" aria-label="Ma réponse" className="grid grid-cols-3 gap-2">
                {ATTENDANCE_STATUTS.map((s) => {
                  const actif = optimiste === s;
                  return (
                    <button
                      key={s}
                      type="button"
                      onClick={() => choisir(s)}
                      disabled={verrouille}
                      aria-pressed={actif}
                      className={[
                        "flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-xl border-2 px-1 text-base font-semibold leading-tight sm:flex-row sm:gap-1.5",
                        "transition active:scale-[0.97] disabled:cursor-not-allowed disabled:saturate-0",
                        actif ? `${STYLES_PRESENCE[s].actif} shadow-bouton` : `${STYLES_PRESENCE[s].inactif} shadow-carte`,
                      ].join(" ")}
                    >
                      <Icone nom={STYLES_PRESENCE[s].icone} taille={20} strokeWidth={2.5} />
                      <span>{STATUT_LABELS[s]}</span>
                    </button>
                  );
                })}
              </div>
              <p className="min-h-6 text-texte-secondaire" aria-live="polite">
                {message ? (
                  <span className={message.type === "ok" ? "font-semibold text-vert" : "font-semibold text-rouge"}>{message.texte}</span>
                ) : r.commencee ? (
                  "La réunion a commencé : réponse figée."
                ) : !optimiste ? (
                  "Tu n'as pas encore répondu."
                ) : null}
              </p>
              {proposeProcuration && <Procuration r={r} />}
              {r.procurationsRecues.length > 0 && (
                <p className="rounded-xl bg-surface-douce px-3 py-2">
                  Tu portes la voix de <strong>{r.procurationsRecues.join(", ")}</strong>.
                </p>
              )}
            </div>
          )}
          <Chiffres r={r} />
        </>
      )}

      <div className="flex flex-wrap items-center justify-between gap-x-4 border-t border-bordure/60 pt-2">
        <QuiVient r={r} />
        {lienFiche && (
          <Link href={`/reunions/${r.id}`} className="inline-flex min-h-12 items-center gap-1 font-semibold text-lien underline decoration-bordure underline-offset-4">
            {r.gestion ? "Gérer la réunion" : "La réunion"} <span aria-hidden>›</span>
          </Link>
        )}
      </div>
    </article>
  );
}

/** « Tu ne viens pas ? » : la procuration, sous la réponse. */
function Procuration({ r }: { r: ReunionCarte }) {
  const [coche, setCoche] = useState(Boolean(r.maProcuration));
  const [choisi, setChoisi] = useState(r.maProcuration?.id ?? "");
  const [enCours, demarrer] = useTransition();
  const [erreur, setErreur] = useState<string | null>(null);
  const [vuDuServeur, setVuDuServeur] = useState(r.maProcuration?.id ?? "");
  // Le serveur reprend la main quand il renvoie une autre valeur (doctrine `vuDuServeur`).
  if (vuDuServeur !== (r.maProcuration?.id ?? "")) {
    setVuDuServeur(r.maProcuration?.id ?? "");
    setChoisi(r.maProcuration?.id ?? "");
    setCoche(Boolean(r.maProcuration));
  }
  const enregistrer = (mandataireId: string) => {
    setErreur(null);
    demarrer(async () => {
      const res = await procurationReunion({ reunionId: r.id, mandataireId });
      if (!res.ok) {
        setErreur(res.erreur);
        setChoisi(r.maProcuration?.id ?? "");
      }
    });
  };
  const choix = r.mandataires.map((m) => ({ valeur: m.id, libelle: m.nom }));
  if (r.maProcuration && !choix.some((x) => x.valeur === r.maProcuration?.id)) choix.unshift({ valeur: r.maProcuration.id, libelle: r.maProcuration.nom });
  const porte = r.mandataires.find((m) => m.id === choisi);
  return (
    <fieldset className="flex flex-col gap-1 rounded-xl bg-surface-douce px-3 py-2">
      <legend className="sr-only">Donner procuration</legend>
      <p className="font-semibold">
        Tu ne viens pas ? <span className="font-normal text-texte-secondaire">(facultatif)</span>
      </p>
      <label className="flex min-h-12 cursor-pointer items-center gap-3">
        <input
          type="checkbox"
          checked={coche}
          disabled={enCours}
          onChange={(e) => {
            const v = e.currentTarget.checked;
            setCoche(v);
            if (!v && r.maProcuration) enregistrer("");
            if (!v) setChoisi("");
          }}
          className="size-6 shrink-0 accent-primaire"
        />
        <span className="font-semibold">Je donne procuration à…</span>
      </label>
      {coche &&
        (choix.length === 0 ? (
          <p className="text-sm text-texte-secondaire">Personne ne peut porter ta voix pour l&apos;instant (chacun a déjà son maximum, ou ne vient pas).</p>
        ) : (
          <ChampListe
            label="Qui porte ta voix ?"
            id={`procuration-${r.id}`}
            valeur={choisi}
            onChange={(v) => {
              setChoisi(v);
              if (v) enregistrer(v);
            }}
            disabled={enCours}
            entrees={[{ valeur: "", libelle: "Choisir une personne…" }, ...choix]}
            aide={
              choisi && choisi === r.maProcuration?.id
                ? `${r.maProcuration.nom.split(" ")[0]} est prévenu(e).${porte ? ` Il ou elle porte ${porte.portees + 1} procuration${porte.portees + 1 > 1 ? "s" : ""} sur ${r.procurationsMax} possibles.` : ""}`
                : `Chaque personne porte au plus ${r.procurationsMax} procuration${r.procurationsMax > 1 ? "s" : ""}.`
            }
          />
        ))}
      <p className="min-h-0 text-sm" aria-live="polite">
        {erreur ? <span className="font-semibold text-rouge">{erreur}</span> : null}
      </p>
    </fieldset>
  );
}

/** Présents, représentés, sur les convoqués ; puis le reste ; puis la jauge. */
function Chiffres({ r }: { r: ReunionCarte }) {
  const c = r.compteurs;
  const part = (n: number) => (c.convoques > 0 ? Math.round((n / c.convoques) * 100) : 0);
  return (
    <div className="flex flex-col gap-1.5">
      <p className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 text-texte-secondaire">
          <strong className="font-bold tabular-nums text-vert">{c.presents}</strong> présent{c.presents > 1 ? "s" : ""}
          {r.procurationsPermises && (
            <>
              {" "}
              + <strong className="font-bold tabular-nums text-texte">{c.representes}</strong> représenté{c.representes > 1 ? "s" : ""}
            </>
          )}{" "}
          sur {c.convoques}
        </span>
        <strong className="shrink-0 font-bold tabular-nums text-texte">{c.taux}&nbsp;%</strong>
      </p>
      <p className="flex flex-wrap gap-x-3 text-texte-secondaire">
        <span className="whitespace-nowrap">
          <strong className="font-bold tabular-nums text-ocre">{c.peutEtre}</strong>&nbsp;peut-être
        </span>
        <span className="whitespace-nowrap">
          <strong className="font-bold tabular-nums text-rouge">{c.absents}</strong>&nbsp;absent{c.absents > 1 ? "s" : ""}
        </span>
        <span className="whitespace-nowrap">
          <strong className="font-bold tabular-nums text-texte">{c.sansReponse}</strong>&nbsp;sans réponse
        </span>
      </p>
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={c.taux}
        aria-label={`${c.presents} présents${r.procurationsPermises ? ` et ${c.representes} représentés` : ""} sur ${c.convoques} convoqués`}
        className="flex h-1.5 w-full overflow-hidden rounded-full bg-surface-douce"
      >
        <div className="h-full bg-jauge" style={{ width: `${part(c.presents)}%` }} />
        {r.procurationsPermises && <div className="h-full bg-texte-secondaire/60" style={{ width: `${part(c.representes)}%` }} />}
      </div>
    </div>
  );
}

/** « Qui vient ? » : les listes nominatives, et qui porte la voix de qui. */
function QuiVient({ r }: { r: ReunionCarte }) {
  const l = r.listes;
  const groupes: [string, string[], string][] = [
    ["Sans réponse", l.sansReponse, "text-texte-secondaire"],
    ["Peut-être", l.peutEtre, "text-ocre"],
    ["Présents", l.presents, "text-vert"],
    ["Absents", l.absents, "text-rouge"],
  ];
  return (
    <details className="group min-w-0">
      <summary className="flex min-h-12 w-fit cursor-pointer list-none items-center gap-2 font-semibold text-lien underline decoration-bordure underline-offset-4 [&::-webkit-details-marker]:hidden">
        <Icone nom="groupe" taille={18} />
        Qui vient ? <span aria-hidden>›</span>
      </summary>
      <div className="grid gap-4 py-3 sm:grid-cols-2">
        {groupes.map(([titre, noms, couleur]) =>
          noms.length > 0 ? (
            <section key={titre}>
              <h3 className={`mb-1 text-sm font-semibold ${couleur}`}>
                {titre}&nbsp;· {noms.length}
              </h3>
              <ul className="text-sm leading-6">
                {noms.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
            </section>
          ) : null,
        )}
        {l.procurations.length > 0 && (
          <section>
            <h3 className="mb-1 text-sm font-semibold text-texte">Procurations&nbsp;· {l.procurations.length}</h3>
            <ul className="text-sm leading-6">
              {l.procurations.map((p) => (
                <li key={`${p.de}-${p.a}`}>
                  {p.de} → {p.a}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </details>
  );
}
