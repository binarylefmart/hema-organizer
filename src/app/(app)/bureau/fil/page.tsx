import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/current-user";
import { messagesLisibles } from "@/lib/bureau";
import { can } from "@/lib/permissions";
import { FilMessages } from "@/components/bureau/FilMessages";
import { BasculeArchives } from "@/components/bureau/BasculeArchives";
import { ListeDocuments } from "@/components/bureau/ListeDocuments";
import { Icone } from "@/components/ui/Icone";

export const metadata: Metadata = { title: "Communication associative" };

type Props = { searchParams: Promise<{ quand?: string; vue?: string }> };

/** L'adresse d'une vue du fil, en gardant la bascule de période. */
function lien(vue: "messages" | "documents", archives: boolean): string {
  const p = new URLSearchParams();
  if (vue === "documents") p.set("vue", "documents");
  if (archives) p.set("quand", "archives");
  const q = p.toString();
  return q ? `/bureau/fil?${q}` : "/bureau/fil";
}

/**
 * **La communication associative, pour tout le monde** — le pendant du fil des événements, ouvert par
 * « Voir tout le fil » au pied du volet du parchemin. Deux onglets, comme l'espace Bureau :
 * - **Messages** : tous ceux que la personne peut lire, en aperçu, épinglés en tête ;
 * - **Documents** : toutes les pièces jointes de ces messages, par catégorie, chacune avec sa flèche.
 * La bascule « En cours / Archivés » vaut pour les deux, dans l'adresse (`?quand=archives`).
 */
export default async function PageFilBureau({ searchParams }: Props) {
  const user = await requireUser("/bureau/fil");
  const { quand, vue } = await searchParams;
  const archives = quand === "archives";
  const documents = vue === "documents";
  // **Une seule page pour le groupe Bureau** : son fil, c'est l'espace Bureau (mêmes messages, mêmes documents).
  if (can(user, "bureau.envoyer"))
    redirect(
      documents
        ? archives
          ? "/bureau?vue=documents&quand=archives"
          : "/bureau?vue=documents"
        : archives
          ? "/bureau?quand=archives"
          : "/bureau",
    );
  const lisibles = await messagesLisibles(user);

  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-3xl">Communication associative</h1>

      {/* Les deux onglets, les mêmes cases que l'espace Bureau. */}
      <nav
        className="grid grid-cols-2 gap-1.5 ordi:flex ordi:gap-2"
        aria-label="Messages ou documents"
      >
        {(
          [
            {
              vue: "messages",
              libelle: "Messages",
              icone: "parchemin",
              actif: !documents,
            },
            {
              vue: "documents",
              libelle: "Documents",
              icone: "telecharger",
              actif: documents,
            },
          ] as const
        ).map((o) => (
          <Link
            key={o.vue}
            href={lien(o.vue, archives)}
            aria-current={o.actif ? "page" : undefined}
            className={`flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-xl border px-1 text-base font-semibold no-underline ordi:min-h-12 ordi:flex-row ordi:gap-2 ordi:rounded-full ordi:px-4 ${o.actif ? "border-primaire bg-primaire text-primaire-texte" : "border-bordure bg-surface text-texte"}`}
          >
            <Icone nom={o.icone} taille={20} />
            <span>{o.libelle}</span>
          </Link>
        ))}
      </nav>

      {documents ? (
        <>
          <BasculeArchives archives={archives} href={(a) => lien("documents", a)} />
          <ListeDocuments messages={lisibles} archives={archives} />
        </>
      ) : (
        <FilMessages
          messages={lisibles.filter((m) => m.statut === "PUBLIE" && !m.documentsSeuls)}
          archives={archives}
          href={(a) => lien("messages", a)}
          userId={user.id}
        />
      )}
    </div>
  );
}
