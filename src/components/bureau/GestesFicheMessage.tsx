"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { archiverMessageBureau, basculerEpingleBureau, deprogrammerMessageBureau, publierMessageBureau, relancerConfirmationsBureau, supprimerMessageBureau } from "@/actions/bureau";
import { ChoixGeste } from "@/components/ui/ChoixGeste";
import { gesteRetenu, messageApresGeste, varianteGeste } from "@/components/ui/choix-geste";
import { gestesMessage, type EtatMessage, type GesteMessage } from "./gestes-message";

/**
 * **« Que veux-tu faire ? »** sur un message du Bureau — la même forme que sur un événement
 * (`GestesEvenement`) : une liste des gestes applicables, l'explication du geste choisi, un bouton.
 */
export function GestesFicheMessage({ id, etat, formulaireSurPlace = false }: { id: string; etat: EtatMessage; formulaireSurPlace?: boolean }) {
  const router = useRouter();
  const gestes = gestesMessage(etat, { formulaireSurPlace });
  const [choisi, setChoisi] = useState<GesteMessage | "">("");
  const [message, setMessage] = useState<{ type: "ok" | "erreur"; texte: string } | null>(null);
  const [enCours, demarrer] = useTransition();
  const geste = gesteRetenu(choisi, gestes);
  useEffect(() => {
    if (geste !== choisi) setChoisi("");
  }, [geste, choisi]);
  const retenu = gestes.find((g) => g.geste === geste) ?? null;

  const lancer = () => {
    if (!retenu) return;
    const g = retenu.geste;
    if (g === "modifier") {
      router.push(etat.statut === "PUBLIE" ? `/bureau/message/${id}?modifier=1` : `/bureau?vue=ecrire&brouillon=${id}`);
      return;
    }
    if (g === "exporter" || g === "telecharger") {
      window.location.href = `/api/bureau/message/${id}/export?format=${g === "exporter" ? "html" : "zip"}`;
      return;
    }
    if (g === "drive") {
      window.open(etat.lienDrive, "_blank", "noopener,noreferrer");
      return;
    }
    if (retenu.confirmation && !window.confirm(retenu.confirmation)) return;
    setMessage(null);
    demarrer(async () => {
      try {
        const action =
          g === "archiver" || g === "desarchiver"
            ? (x: string) => archiverMessageBureau(x, g === "archiver")
            : g === "publier"
            ? publierMessageBureau
            : g === "epingler" || g === "desepingler"
              ? basculerEpingleBureau
              : g === "relancer"
                ? relancerConfirmationsBureau
                : g === "deprogrammer"
                  ? deprogrammerMessageBureau
                  : supprimerMessageBureau;
        const res = await action(id);
        if (res.erreur) {
          setMessage({ type: "erreur", texte: res.erreur });
          return;
        }
        if (g === "supprimer") {
          router.replace("/bureau");
          return;
        }
        setMessage(messageApresGeste(res, retenu.fait));
        setChoisi("");
        router.refresh();
      } catch {
        setMessage({ type: "erreur", texte: "Le geste n'a pas abouti — vérifie ta connexion." });
      }
    });
  };

  return (
    <div className="flex w-full flex-col gap-2">
      <ChoixGeste
        id={`geste-message-${id}`}
        gestes={gestes}
        valeur={geste}
        onChoisir={(v) => {
          setChoisi(gesteRetenu(v as GesteMessage | "", gestes));
          setMessage(null);
        }}
        explication={retenu?.explication ?? null}
        bouton={retenu?.bouton ?? "Appliquer"}
        variante={varianteGeste(retenu?.definitif, retenu?.bouton)}
        inerte={!retenu}
        enCours={enCours}
        onLancer={lancer}
      />
      {/* Région vivante montée en permanence : créée avec son texte, elle ne serait pas annoncée. */}
      <p className="min-h-6 text-base" aria-live="polite">
        {message ? <span className={message.type === "ok" ? "font-semibold text-vert" : "font-semibold text-rouge"}>{message.texte}</span> : null}
      </p>
    </div>
  );
}
