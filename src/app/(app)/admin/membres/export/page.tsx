import type { Metadata } from "next";
import Link from "next/link";
import { requirePermission } from "@/lib/auth/current-user";
import { db } from "@/lib/db";
import { Carte } from "@/components/ui/Carte";
import { Case } from "@/components/ui/Champ";
import { ChampListe } from "@/components/ui/ChampListe";
import { Bouton } from "@/components/ui/Bouton";
import { Icone } from "@/components/ui/Icone";
import { COLONNES_MEMBRES, type GroupeColonne } from "@/lib/export-membres";

export const metadata: Metadata = { title: "Exporter la liste des membres" };

const STATUTS: Record<string, string> = { ACTIVE: "active", BROUILLON: "brouillon", CLOSE: "close" };

/**
 * **Choisir ce qu'on exporte, puis télécharger** : on coche les colonnes voulues, et le CSV sort.
 *
 * Un formulaire **GET** vers `/api/export/membres` : le choix voyage dans l'adresse de la requête, le
 * navigateur télécharge le fichier et reste sur cette page — on peut décocher une colonne et
 * recommencer. Prénom et nom sont cochés et grisés : une ligne sans nom ne dit à qui elle appartient
 * (la route les ajoute d'office, une case grisée ne partant pas avec le formulaire).
 */
export default async function PageExportMembres() {
  await requirePermission("members.view");
  const periodes = await db.period.findMany({ orderBy: { dateDebut: "desc" }, select: { id: true, nom: true, statut: true } });
  const parDefaut = periodes.find((p) => p.statut === "ACTIVE") ?? periodes[0];
  const entrees = [
    ...periodes.map((p) => ({ valeur: p.id, libelle: `${p.nom} (${STATUTS[p.statut] ?? p.statut})` })),
    ...(periodes.length > 1 ? [{ valeur: "toutes", libelle: "Toutes les périodes, cumulées" }] : []),
  ];

  const cases = (groupe: GroupeColonne) => (
    <div className="grid grid-cols-1 gap-x-6 sm:grid-cols-2">
      {COLONNES_MEMBRES.filter((c) => c.groupe === groupe).map((c) =>
        "toujours" in c && c.toujours ? (
          <Case key={c.cle} id={`colonne-${c.cle}`} name={`toujours-${c.cle}`} label={`${c.libelle} (toujours inclus)`} checked disabled readOnly />
        ) : (
          <Case key={c.cle} id={`colonne-${c.cle}`} name="c" value={c.cle} label={c.libelle} defaultChecked={c.parDefaut} />
        ),
      )}
    </div>
  );

  return (
    <div className="flex flex-col gap-5">
      <div>
        {/* Au téléphone, la mise en page porte déjà « ‹ Membres » : le fil ferait doublon. */}
        <p className="text-sm text-texte-secondaire tel:hidden">
          <Link href="/admin/membres">Membres</Link> / Exporter
        </p>
        <h1 className="text-3xl">Exporter la liste</h1>
        <p className="text-texte-secondaire">Coche ce que tu veux dans le fichier, puis télécharge-le. Il s&apos;ouvre dans un tableur (Excel, LibreOffice).</p>
      </div>

      <form method="get" action="/api/export/membres" className="flex flex-col gap-5">
        <Carte titre="Les personnes">
          {cases("personne")}
          <div className="mt-2 border-t border-bordure pt-2">
            <Case id="inactifs" name="inactifs" value="1" label="Inclure les comptes désactivés" defaultChecked />
          </div>
        </Carte>

        <Carte titre="Les présences">
          {periodes.length === 0 ? (
            <p className="text-texte-secondaire">Aucune période n&apos;existe encore : ces colonnes resteraient vides.</p>
          ) : (
            <ChampListe
              label="Sur quelle période ?"
              name="periode"
              valeur={parDefaut.id}
              entrees={entrees}
              aide="Seuls comptent les cours déjà donnés depuis l'arrivée de chacun dans la période. Une personne qui n'y est pas invitée a ces colonnes vides."
            />
          )}
          <div className="mt-3">{cases("presences")}</div>
        </Carte>

        <div className="flex flex-wrap gap-3">
          <Bouton type="submit">
            <Icone nom="telecharger" />
            Télécharger le CSV
          </Bouton>
          <Link href="/admin/membres" className="inline-flex min-h-12 items-center rounded-xl border-2 border-bordure bg-surface px-5 font-semibold no-underline">
            Retour aux membres
          </Link>
        </div>
      </form>
    </div>
  );
}
