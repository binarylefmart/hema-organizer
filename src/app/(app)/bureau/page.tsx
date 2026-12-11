import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Link from "next/link";
import { requireUser } from "@/lib/auth/current-user";
import {
  absentsDepuis,
  canauxProposes,
  getReglagesBureau,
  membresDePeriode,
  messagesLisibles,
  personnesJoignables,
} from "@/lib/bureau";
import { ABSENCE_JOURS, LIBELLES_CATEGORIE } from "@/lib/bureau-documents";
import { db } from "@/lib/db";
import { formatHorodatage } from "@/lib/dates";
import { can } from "@/lib/permissions";
import type { BrouillonForm } from "@/components/bureau/FormulaireMessage";
import { EspaceEcriture } from "@/components/bureau/EspaceEcriture";
import { getLieux } from "@/lib/planning";
import { lireReglagesBrouillon } from "@/lib/reunions-regles";
import { ListeBrouillons } from "@/components/bureau/ListeBrouillons";
import { FilMessages } from "@/components/bureau/FilMessages";
import { BoutonCrayon } from "@/components/ui/BoutonCrayon";
import { CarteProgramme } from "@/components/bureau/CarteProgramme";
import { fuseauCourant } from "@/lib/fuseau";
import { BasculeArchives } from "@/components/bureau/BasculeArchives";
import { ListeDocuments } from "@/components/bureau/ListeDocuments";
import { DeposerDocuments } from "@/components/bureau/DeposerDocuments";
import { LIBELLES_ONGLET, lienOnglet, lireOnglet, ongletsPour, type OngletBureau } from "@/lib/bureau-onglets";
import { Alerte } from "@/components/ui/Alerte";
import { Icone } from "@/components/ui/Icone";

export const metadata: Metadata = { title: "Bureau" };

type Props = { searchParams: Promise<{ vue?: string; brouillon?: string; quand?: string }> };

/**
 * **Le Bureau** : la page où le **groupe Bureau** de l'association écrit au club — messages,
 * documents — et où chacun relit ce qui lui a été adressé. Deux onglets (`?vue=documents`).
 *
 * Hors de l'espace admin, exprès : envoyer un compte rendu n'ouvre aucun accès. Ce qui en dépend :
 * - **le groupe Bureau** (`bureau.envoyer`, `estBureau`) : le formulaire, le bouton du Drive, les
 *   brouillons et les envois programmés, tous les messages, qui les a lus ou confirmés ;
 * - **tous les autres**, administrateurs et instructeurs compris, comme les membres : les messages
 *   publiés qui leur sont adressés, « J'ai lu », leurs réponses.
 */
export default async function PageBureau({ searchParams }: Props) {
  const user = await requireUser("/bureau");
  const { vue, brouillon, quand } = await searchParams;
  const equipe = can(user, "bureau.envoyer");
  // **L'espace Bureau est au seul groupe Bureau**. Les autres lisent le fil complet
  // (`/bureau/fil`) et la page de chaque message, où se téléchargent les pièces jointes.
  // Les archives s'ouvrent par la bascule (`?quand=archives`) ; les anciennes adresses (`?vue=archives`) y mènent.
  const archivesDemandees = quand === "archives" || vue === "archives" || vue === "anciens";
  if (!equipe) redirect(archivesDemandees && vue !== "documents" ? "/bureau/fil?quand=archives" : "/bureau/fil");
  const onglet = lireOnglet(vue, equipe);
  const messages = await messagesLisibles(user);
  // Les documents déposés seuls ont un porteur caché : jamais parmi les messages.
  const publies = messages.filter((m) => m.statut === "PUBLIE" && !m.documentsSeuls);
  const enAttente = messages.filter((m) => m.statut !== "PUBLIE");

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl">Bureau</h1>
      </div>
      {/* Au téléphone, les explications s'effacent : la page se lit, elle ne s'explique pas deux fois. */}
      <p className="text-texte-secondaire tel:hidden">
        {equipe
          ? "Écris au club, joins des documents, et choisis qui les reçoit. Chacun relit ici ce qui lui a été envoyé."
          : "Les messages et les documents que le bureau de l'association t'a envoyés."}
      </p>

      {/* **Un onglet par outil** : la page n'empile plus formulaire, brouillons,
          messages et archives les uns sous les autres. */}
      {/* Au téléphone : une grille de deux cases sur deux, l'icône au-dessus du mot entier, à 16 px ; sur ordinateur, des pastilles. Pas de compte en bulle
          sur les onglets (Delta : « je ne comprends pas pourquoi il y a des pastilles avec des chiffres »). */}
      <nav className="grid grid-cols-2 gap-1.5 ordi:flex ordi:flex-wrap ordi:gap-2" aria-label="Outils du Bureau">
        {ongletsPour(equipe).map((o) => {
          const actif = o === onglet;
          return (
            <Link
              key={o}
              href={lienOnglet(o)}
              aria-current={actif ? "page" : undefined}
              className={`flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-xl border px-1 text-base font-semibold no-underline ordi:min-h-12 ordi:flex-row ordi:gap-2 ordi:rounded-full ordi:px-4 ${actif ? "border-primaire bg-primaire text-primaire-texte" : "border-bordure bg-surface text-texte"}`}
            >
              <Icone nom={ICONES_ONGLET[o]} taille={20} />
              <span>{LIBELLES_ONGLET[o]}</span>
            </Link>
          );
        })}
      </nav>

      {onglet === "ecrire" && <Formulaire enAttente={enAttente} reprendre={brouillon} />}

      {onglet === "brouillons" && (
        <ListeBrouillons
          brouillons={enAttente
            .filter((m) => m.statut === "BROUILLON")
            .map((m) => ({
              id: m.id,
              titre: m.titre,
              auteur: m.auteur ? `${m.auteur.prenom} ${m.auteur.nom}`.trim() : "Compte effacé",
              creeLe: formatHorodatage(m.modifieLe ?? m.createdAt).replace(/:\d{2}$/, ""),
              categorieLibelle: LIBELLES_CATEGORIE[m.categorie],
              documents: m.documents.length,
            }))}
        />
      )}

      {/* **Le crayon flottant ouvre le formulaire** (au lieu d'un onglet « Écrire ») ; le rond du Drive,
          s'il est réglé, est posé sous lui par la mise en page. */}
      {equipe && onglet !== "ecrire" && <BoutonCrayon href="/bureau?vue=ecrire" libelle="Écrire un message" />}

      {onglet === "programmes" && <VueProgrammes programmes={enAttente.filter((m) => m.statut === "PROGRAMME")} />}

      {/* **La même vue que le fil, pour tout le monde** (`FilMessages`) : bascule En cours / Archivés. */}
      {onglet === "messages" && (
        <FilMessages messages={publies} archives={archivesDemandees} href={(a) => (a ? "/bureau?quand=archives" : "/bureau")} userId={user.id} />
      )}

      {onglet === "documents" && (
        <>
          {/* Le Drive du club : le rond flottant, en bas à droite (`BoutonDriveFlottant`). */}
          <BasculeArchives archives={quand === "archives"} href={(a) => (a ? "/bureau?vue=documents&quand=archives" : "/bureau?vue=documents")} />
          {quand !== "archives" && <DeposerDocuments messages={publies.filter((m) => !m.archive).map((m) => ({ id: m.id, titre: m.titre }))} />}
          <ListeDocuments messages={messages} archives={quand === "archives"} gerer />
        </>
      )}
    </div>
  );
}

const ICONES_ONGLET: Record<OngletBureau, "parchemin" | "livre" | "horloge" | "telecharger"> = {
  messages: "parchemin",
  brouillons: "livre",
  programmes: "horloge",
  documents: "telecharger",
};


type Lus = Awaited<ReturnType<typeof messagesLisibles>>;

/** Jour et heure d'un instant, au fuseau du club (pour recharger un envoi programmé). */
function jourEtHeure(d: Date | null): { jour: string; heure: string } {
  if (!d) return { jour: "", heure: "" };
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("fr-CA", {
      timeZone: fuseauCourant(),
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(d)
      .map((x) => [x.type, x.value]),
  );
  return { jour: `${p.year}-${p.month}-${p.day}`, heure: `${p.hour}:${p.minute}` };
}

function versFormulaire(m: Lus[number]): BrouillonForm {
  const { jour, heure } = jourEtHeure(m.statut === "PROGRAMME" ? m.programmeLe : null);
  return {
    id: m.id,
    titre: m.titre,
    corps: m.corps,
    categorie: m.categorie,
    cible: m.cible,
    cibleParam: m.cibleParam,
    canaux: m.canaux,
    reponsesOuvertes: m.reponsesOuvertes,
    accuseDemande: m.accuseDemande,
    destinataireIds: m.destinataireIds,
    documents: m.documents.map((d) => ({ id: d.id, nom: d.nom, taille: d.taille })),
    statut: m.statut,
    programmeJour: jour,
    programmeHeure: heure,
    reunion: lireReglagesBrouillon(m.reunionBrouillon),
    aDejaReunion: m.reunion !== null,
  };
}

/** Le formulaire (crayon flottant, `?vue=ecrire`) : vierge, ou le brouillon à reprendre. */
async function Formulaire({ enAttente, reprendre }: { enAttente: Lus; reprendre?: string }) {
  const [joignables, canaux, periodes, reglages, lieux] = await Promise.all([
    personnesJoignables(),
    canauxProposes(),
    db.period.findMany({ where: { statut: { not: "CLOSE" } }, orderBy: { dateDebut: "desc" }, select: { id: true, nom: true } }),
    getReglagesBureau(),
    getLieux(),
  ]);
  const ids = new Set(joignables.map((p) => p.id));
  const compte = (s: Set<string>) => [...s].filter((id) => ids.has(id)).length;
  const [parPeriode, parAbsence] = await Promise.all([
    Promise.all(periodes.map(async (p) => ({ ...p, nombre: compte(await membresDePeriode(p.id)) }))),
    Promise.all(ABSENCE_JOURS.map(async (j) => [j, compte(await absentsDepuis(j))] as const)),
  ]);
  const personnes = joignables.map((p) => ({
    id: p.id,
    nom: `${p.prenom} ${p.nom}`.trim(),
    instructeur: p.role === "INSTRUCTEUR",
    bureau: p.estBureau === true,
  }));
  const defauts = {
    canaux: reglages.canauxDefaut,
    reponses: reglages.reponsesDefaut,
    accuse: reglages.accuseDefaut,
    reponsesPermises: reglages.reponsesPermises,
  };
  const cible = enAttente.find((m) => m.id === reprendre);
  return (
    <EspaceEcriture
      personnes={personnes}
      canaux={canaux}
      periodes={parPeriode}
      absents={Object.fromEntries(parAbsence)}
      repris={cible ? versFormulaire(cible) : null}
      defauts={defauts}
      lieux={lieux.map((l) => ({ cle: l.cle, lieu: l.lieu, adresse: l.adresse }))}
    />
  );
}

/**
 * **L'onglet « Programmés »** : chaque envoi programmé, avec tout ce qu'il emportera — le jour et
 * l'heure, à qui, par quels canaux, ses options, sa catégorie, ses documents — et ses gestes.
 */
function VueProgrammes({ programmes }: { programmes: Lus }) {
  if (programmes.length === 0) {
    return <Alerte type="info">Aucun envoi programmé. Le crayon ouvre le formulaire : coche « Programmer l&apos;envoi » et choisis le jour et l&apos;heure.</Alerte>;
  }
  const tries = [...programmes].sort((a, b) => (a.programmeLe?.getTime() ?? 0) - (b.programmeLe?.getTime() ?? 0));
  return (
    <div className="flex flex-col gap-4">
      {tries.map((m) => (
        <CarteProgramme key={m.id} message={m} />
      ))}
    </div>
  );
}

