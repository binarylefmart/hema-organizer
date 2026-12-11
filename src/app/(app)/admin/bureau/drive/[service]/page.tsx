import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { terminerConnexionDrive } from "@/actions/bureau";
import { requirePermission } from "@/lib/auth/current-user";
import { NOM_OAUTH } from "@/lib/drive/oauth";
import { Alerte } from "@/components/ui/Alerte";
import { Carte } from "@/components/ui/Carte";
import { FormulaireAction } from "@/components/ui/FormulaireAction";

export const metadata: Metadata = { title: "Connecter le Drive du club" };

type Props = { params: Promise<{ service: string }>; searchParams: Promise<{ code?: string; state?: string; error?: string; error_description?: string }> };

/**
 * **Le retour de Google ou de Microsoft** après « Autoriser » : la page **montre** ce qui va être
 * enregistré et attend un appui — rien ne s'écrit sur un GET (règle du dossier). Le code reçu ne vaut
 * que quelques minutes, et l'état signé ne vaut que pour le compte qui a lancé la connexion.
 */
export default async function PageRetourDrive({ params, searchParams }: Props) {
  await requirePermission("settings.technical");
  const { service } = await params;
  if (service !== "google" && service !== "onedrive") notFound();
  const { code, state, error, error_description } = await searchParams;
  const nom = NOM_OAUTH[service];
  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-3xl">Connecter {nom}</h1>
      {error || !code || !state ? (
        <Alerte type="erreur" titre="L'autorisation n'a pas abouti">
          <p>{error === "access_denied" ? "L'accès a été refusé sur la page d'autorisation." : (error_description ?? "Aucun code d'autorisation n'est revenu.").slice(0, 300)}</p>
          <p className="mt-3">
            <Link href="/admin/bureau#stockage">Revenir aux réglages du Bureau</Link>
          </p>
        </Alerte>
      ) : (
        <Carte titre={`Autoriser l'application à utiliser ce ${nom}`}>
          <FormulaireAction action={terminerConnexionDrive} bouton="Terminer la connexion">
            <input type="hidden" name="service" value={service} />
            <input type="hidden" name="code" value={code} />
            <input type="hidden" name="state" value={state} />
            <p>
              {nom} a accepté. Un appui termine la connexion : l&apos;application pourra ranger les documents du Bureau dans son dossier, et les relire quand
              quelqu&apos;un les ouvre. Rien n&apos;y sera jamais effacé.
            </p>
          </FormulaireAction>
        </Carte>
      )}
    </div>
  );
}
