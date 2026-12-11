import type { CurrentUser } from "@/lib/auth/current-user";
import { reunionsAVenir, reunionsPassees } from "@/lib/reunions";
import { CarteReunion } from "./CarteReunion";

/**
 * **Les réunions du Bureau**, au-dessus des cours (Séances, accueil) : seulement celles où la personne
 * est convoquée — et toutes pour le groupe Bureau. Rien du tout quand il n'y en a pas : pas de titre
 * qui annonce une liste vide.
 */
export async function ListeReunions({ user, quand = "avenir", max }: { user: CurrentUser; quand?: "avenir" | "passe"; max?: number }) {
  // Une réunion placée dans un cours où l'on est invité se lit dans la carte du cours : pas de doublon.
  const toutes = (quand === "passe" ? await reunionsPassees(user) : await reunionsAVenir(user)).filter((r) => !r.suitLeCours);
  const reunions = max ? toutes.slice(0, max) : toutes;
  if (reunions.length === 0) return null;
  return (
    <section aria-labelledby="titre-reunions" className="flex flex-col gap-3">
      <h2 id="titre-reunions" className="font-titre text-xl font-normal text-texte-secondaire">
        {quand === "passe" ? "Réunions passées" : reunions.length > 1 ? "Réunions du Bureau" : "Réunion du Bureau"}
      </h2>
      {reunions.map((r) => (
        <CarteReunion key={r.id} r={r} />
      ))}
    </section>
  );
}
