"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { definirGroupeBureau } from "@/actions/membres";

/**
 * **« Membre du bureau de l'association »** — une case qui enregistre au clic, comme la liste du rôle
 * de base sur la même ligne : son pire effet se défait du même geste. Le serveur tient les verrous.
 *
 * Miroir de la valeur du serveur (`vuDuServeur`) : après un geste en masse, la case suit ce que le
 * serveur dit, au lieu de garder l'état de son montage.
 */
export function CaseGroupeBureau({ userId, membre, nom }: { userId: string; membre: boolean; nom: string }) {
  const router = useRouter();
  const [coche, setCoche] = useState(membre);
  const [vuDuServeur, setVuDuServeur] = useState(membre);
  if (vuDuServeur !== membre) {
    setVuDuServeur(membre);
    setCoche(membre);
  }
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();
  return (
    <span className="inline-flex flex-col gap-1">
      <label className="flex min-h-12 cursor-pointer items-center gap-3">
        <input
          type="checkbox"
          checked={coche}
          disabled={enCours}
          aria-label={`${nom} : membre du bureau de l'association`}
          onChange={(e) => {
            const suite = e.currentTarget.checked;
            setCoche(suite);
            setErreur(null);
            demarrer(async () => {
              try {
                const r = await definirGroupeBureau(userId, suite);
                if (r.erreur) {
                  setCoche(!suite);
                  setErreur(r.erreur);
                } else router.refresh();
              } catch {
                setCoche(!suite);
                setErreur("L'enregistrement n'a pas abouti. Réessaie.");
              }
            });
          }}
          className="size-6 shrink-0 accent-primaire"
        />
        <span>Bureau de l&apos;association</span>
      </label>
      {erreur && (
        <span className="text-sm font-semibold text-rouge" role="alert">
          {erreur}
        </span>
      )}
    </span>
  );
}
