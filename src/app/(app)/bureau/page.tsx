import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Link from "next/link";
import { requireUser } from "@/lib/auth/current-user";
import {
  absentsDepuis,
  canauxProposes,
  getLienDrive,
  getReglagesBureau,
  membresDePeriode,
  messagesLisibles,
  personnesJoignables,
  versApercu,
  type ApercuMessage,
} from "@/lib/bureau";
import { grouperArchivesParAnnee } from "@/lib/bureau-archives";
import { ABSENCE_JOURS, LIBELLES_CATEGORIE } from "@/lib/bureau-documents";
import { db } from "@/lib/db";
import { formatDateLongue, formatHorodatage } from "@/lib/dates";
import { can } from "@/lib/permissions";
import type { BrouillonForm } from "@/components/bureau/FormulaireMessage";
import { EspaceEcriture } from "@/components/bureau/EspaceEcriture";
import { CarteProgramme } from "@/components/bureau/CarteProgramme";
import { fuseauCourant } from "@/lib/fuseau";
import { ListeApercus } from "@/components/bureau/ApercuMessage";
import { BasculeArchives } from "@/components/bureau/BasculeArchives";
import { ListeDocuments } from "@/components/bureau/ListeDocuments";
import { DeposerDocuments } from "@/components/bureau/DeposerDocuments";
import { LIBELLES_ONGLET, lienOnglet, lireOnglet, ongletsPour, type OngletBureau } from "@/lib/bureau-onglets";
import { Alerte } from "@/components/ui/Alerte";
import { boutonClasses, LienBouton } from "@/components/ui/Bouton";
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
  if (!equipe) redirect(vue === "archives" || vue === "anciens" ? "/bureau/fil?quand=archives" : "/bureau/fil");
  const onglet = lireOnglet(vue, equipe);
  const messages = await messagesLisibles(user);
  // Les documents déposés seuls ont un porteur caché : jamais parmi les messages.
  const publies = messages.filter((m) => m.statut === "PUBLIE" && !m.documentsSeuls);
  const enAttente = messages.filter((m) => m.statut !== "PUBLIE");
  const archives = publies.filter((m) => m.archive);
  // Les listes ne montrent que des aperçus : un appui ouvre la page du message, seul.
  const apercus = (liste: Lus) => liste.map((m) => versApercu(m, user.id));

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
      {/* Au téléphone : une grille de trois cases, l'icône au-dessus du mot entier, à 16 px ; sur ordinateur, des pastilles. Pas de compte en bulle
          sur les onglets (Delta : « je ne comprends pas pourquoi il y a des pastilles avec des chiffres »). */}
      <nav className="grid grid-cols-3 gap-1.5 ordi:flex ordi:flex-wrap ordi:gap-2" aria-label="Outils du Bureau">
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

      {onglet === "programmes" && <VueProgrammes programmes={enAttente.filter((m) => m.statut === "PROGRAMME")} />}

      {onglet === "messages" && <VueMessages messages={publies.filter((m) => !m.archive)} equipe={equipe} apercus={apercus} />}

      {onglet === "archives" && <VueArchives archives={archives} equipe={equipe} apercus={apercus} />}

      {onglet === "documents" && (
        <>
          {/* **Le Drive du club vit ici** (Delta : en tête de page, « pas très ergonomique ») : avec les
              documents, à côté de la bascule, là où l'on décide de ce qu'on garde. */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <BasculeArchives archives={quand === "archives"} href={(a) => (a ? "/bureau?vue=documents&quand=archives" : "/bureau?vue=documents")} />
            <BoutonDrive estAdmin={user.estAdmin} />
          </div>
          {quand !== "archives" && <DeposerDocuments messages={publies.filter((m) => !m.archive).map((m) => ({ id: m.id, titre: m.titre }))} />}
          <ListeDocuments messages={messages} archives={quand === "archives"} gerer />
        </>
      )}
    </div>
  );
}

const ICONES_ONGLET: Record<OngletBureau, "parchemin" | "crayon" | "horloge" | "calendrier" | "telecharger"> = {
  messages: "parchemin",
  ecrire: "crayon",
  programmes: "horloge",
  archives: "calendrier",
  documents: "telecharger",
};

/** Le Drive du club, toujours montré à le groupe Bureau : réglé, il y mène ; sinon il le dit. */
async function BoutonDrive({ estAdmin }: { estAdmin: boolean }) {
  const lien = await getLienDrive();
  if (lien) {
    return (
      <a href={lien} target="_blank" rel="noopener noreferrer" className={boutonClasses("secondaire")}>
        <Icone nom="lienExterne" taille={20} />
        Drive du club
      </a>
    );
  }
  if (estAdmin) {
    return (
      <LienBouton href="/admin/bureau#drive" variante="secondaire">
        <Icone nom="lienExterne" taille={20} />
        Drive du club : régler le lien
      </LienBouton>
    );
  }
  return (
    <span
      className={`${boutonClasses("secondaire")} cursor-not-allowed opacity-60`}
      aria-disabled="true"
      title="Le bureau n'a pas encore réglé le lien du Drive"
    >
      <Icone nom="lienExterne" taille={20} />
      Drive du club (lien à régler)
    </span>
  );
}

type Lus = Awaited<ReturnType<typeof messagesLisibles>>;
type Apercus = (liste: Lus) => ApercuMessage[];

/** L'onglet « Messages » : les épinglés en tête, puis ceux de la période. */
function VueMessages({ messages, equipe, apercus }: { messages: Lus; equipe: boolean; apercus: Apercus }) {
  const epingles = messages.filter((m) => m.epingle);
  const courants = messages.filter((m) => !m.epingle);
  return (
    <>
      {epingles.length > 0 && (
        <Section titre="Épinglés" id="epingles">
          <ListeApercus apercus={apercus(epingles)} />
        </Section>
      )}
      <Section titre={equipe ? "Messages de la période" : "Mes messages"} id="messages">
        {courants.length === 0 ? (
          <Alerte type="info">{equipe ? "Aucun message envoyé pendant cette période." : "Aucun message pour toi en ce moment."}</Alerte>
        ) : (
          <ListeApercus apercus={apercus(courants)} />
        )}
      </Section>
    </>
  );
}

/** L'onglet « Archivés » : par année, puis par période, en menus dépliants. */
function VueArchives({ archives, equipe, apercus }: { archives: Lus; equipe: boolean; apercus: Apercus }) {
  const annees = grouperArchivesParAnnee(archives);
  if (annees.length === 0) return <Alerte type="info">Aucun message archivé.</Alerte>;
  return (
    <Section titre="Messages archivés" id="archives">
      <p className="text-sm text-texte-secondaire tel:hidden">
        Les messages des périodes terminées, par année puis par période. Ils sont effacés avec leurs documents au bout du délai réglé par le club (deux ans au
        plus){equipe ? " ; le bureau est prévenu un mois, deux semaines, une semaine puis la veille" : ""}. Un message épinglé ne l&apos;est jamais.
      </p>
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
    </Section>
  );
}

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
  };
}

/** L'onglet « Écrire » : le formulaire, et les brouillons à reprendre. */
async function Formulaire({ enAttente, reprendre }: { enAttente: Lus; reprendre?: string }) {
  const [joignables, canaux, periodes, reglages] = await Promise.all([
    personnesJoignables(),
    canauxProposes(),
    db.period.findMany({ where: { statut: { not: "CLOSE" } }, orderBy: { dateDebut: "desc" }, select: { id: true, nom: true } }),
    getReglagesBureau(),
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
  const brouillons = enAttente
    .filter((m) => m.statut === "BROUILLON")
    .map((m) => ({
      ...versFormulaire(m),
      auteur: m.auteur ? `${m.auteur.prenom} ${m.auteur.nom}`.trim() : "Compte effacé",
      creeLe: formatHorodatage(m.modifieLe ?? m.createdAt).replace(/:\d{2}$/, ""),
      categorieLibelle: LIBELLES_CATEGORIE[m.categorie],
    }));
  const cible = enAttente.find((m) => m.id === reprendre);
  return (
    <EspaceEcriture
      personnes={personnes}
      canaux={canaux}
      periodes={parPeriode}
      absents={Object.fromEntries(parAbsence)}
      brouillons={brouillons}
      repris={cible ? versFormulaire(cible) : null}
      defauts={defauts}
    />
  );
}

/**
 * **L'onglet « Programmés »** : chaque envoi programmé, avec tout ce qu'il emportera — le jour et
 * l'heure, à qui, par quels canaux, ses options, sa catégorie, ses documents — et ses gestes.
 */
function VueProgrammes({ programmes }: { programmes: Lus }) {
  if (programmes.length === 0) {
    return <Alerte type="info">Aucun envoi programmé. Dans « Écrire », coche « Programmer l&apos;envoi » et choisis le jour et l&apos;heure.</Alerte>;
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

/** L'onglet Documents : tous les documents qu'on peut lire, rangés par catégorie. */
function Section({ titre, id, children }: { titre: string; id: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-4" aria-labelledby={`titre-${id}`}>
      <h2 id={`titre-${id}`} className="text-2xl">
        {titre}
      </h2>
      {children}
    </section>
  );
}
