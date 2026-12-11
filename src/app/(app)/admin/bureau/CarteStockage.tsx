import { connecterDrive } from "@/actions/bureau";
import { getLimiteMo, getReglagesBureau } from "@/lib/bureau";
import { cheminParDefaut, NOMS_SERVICE, serviceDuLien } from "@/lib/drive-regles";
import { estConnecte, getStockage } from "@/lib/drive";
import { getConfigKdrive } from "@/lib/drive/kdrive";
import { adresseRetour, getConfigOAuth, type ServiceOAuth } from "@/lib/drive/oauth";
import { db } from "@/lib/db";
import { identite } from "@/lib/identite";
import { Carte } from "@/components/ui/Carte";
import { Champ } from "@/components/ui/Champ";
import { FormulaireAction } from "@/components/ui/FormulaireAction";
import { FormStockage } from "./FormStockage";

/** Le pas-à-pas de la déclaration de l'application chez Google et chez Microsoft (une fois par club). */
const GUIDES: Record<ServiceOAuth, string[]> = {
  google: [
    "Ouvre console.cloud.google.com avec le compte Google du club, et crée un projet (gratuit).",
    "« API et services » → « Bibliothèque » : active « Google Drive API ».",
    "« Écran de consentement OAuth » : type « Externe », nom de l'application, ton adresse ; puis « Publier l'application » (en production) — sinon l'autorisation tombe au bout de 7 jours.",
    "« Identifiants » → « Créer des identifiants » → « ID client OAuth » → « Application Web » ; dans « URI de redirection autorisés », colle l'adresse de retour ci-dessous.",
    "Copie l'ID client et le code secret dans les champs ci-dessous, puis « Connecter ».",
    "Après le premier envoi, partage le dossier créé dans Google Drive avec qui doit le voir.",
  ],
  onedrive: [
    "Ouvre entra.microsoft.com (ou portal.azure.com) avec le compte Microsoft du club → « Inscriptions d'applications » → « Nouvelle inscription ».",
    "Types de comptes : « Comptes dans un annuaire organisationnel et comptes Microsoft personnels ». URI de redirection : plateforme « Web », colle l'adresse de retour ci-dessous.",
    "« Certificats et secrets » → « Nouveau secret client » → copie sa **valeur** (elle ne se réaffiche pas ; elle expire au plus tard dans 2 ans : il faudra alors en créer un autre et reconnecter).",
    "« Autorisations d'API » → Microsoft Graph → autorisations déléguées : « Files.ReadWrite » et « offline_access ».",
    "Copie l'« ID d'application (client) » et la valeur du secret dans les champs ci-dessous, puis « Connecter ».",
    "Après le premier envoi, partage le dossier créé dans OneDrive avec qui doit le voir.",
  ],
};

/**
 * **Stockage des documents** (*Espace admin → Bureau*) : le serveur, ou le **Drive du club** — celui du
 * lien réglé plus haut, kDrive, Google Drive ou OneDrive. Le kDrive se connecte par un jeton ; Google
 * Drive et OneDrive par une autorisation, après une déclaration de l'application faite une fois.
 */
export async function CarteStockage({ lienDrive }: { lienDrive: string }) {
  const service = serviceDuLien(lienDrive);
  const [stockage, connecte, kdrive, oauth, surDrive, enAttente, club, reglages, limiteMo] = await Promise.all([
    getStockage(),
    service ? estConnecte(service) : Promise.resolve(false),
    getConfigKdrive(),
    service === "google" || service === "onedrive" ? getConfigOAuth(service) : Promise.resolve(null),
    db.documentBureau.count({ where: { distantId: { not: null } } }),
    db.documentBureau.count({ where: { distantId: null } }),
    identite(),
    getReglagesBureau(),
    getLimiteMo(),
  ]);
  const dossier = cheminParDefaut(club.nomCourt).join("/");
  return (
    <Carte titre="Stockage des documents" id="stockage">
      <div className="flex flex-col gap-5">
        <p className="rounded-xl bg-surface-douce px-3 py-2 text-sm">
          {service ? (
            <>
              Le lien du Drive du club mène à <strong>{NOMS_SERVICE[service]}</strong>
              {connecte ? " — connecté" : " — pas encore connecté"}. Les documents y vont dans « {service === "kdrive" ? `Documents communs/${dossier}` : dossier} », par
              catégorie, année, période puis message.
            </>
          ) : lienDrive ? (
            "Le lien du Drive du club ne mène ni à un kDrive, ni à Google Drive, ni à OneDrive : il reste un bouton, et les documents restent sur le serveur."
          ) : (
            "Pas encore de lien du Drive du club : les documents sont sur le serveur."
          )}
        </p>



        <FormStockage
          stockage={stockage}
          lienDrive={lienDrive}
          jetonKdrive={kdrive !== null}
          suppressionAuto={reglages.suppressionAuto}
          conservationMois={reglages.conservationMois}
          limiteMo={limiteMo}
          dossier={service === "kdrive" ? `Documents communs/${dossier}` : dossier}
        />
        <p className="text-sm">
          Sur le Drive : <strong>{surDrive}</strong> document{surDrive > 1 ? "s" : ""} · sur le serveur seulement : <strong>{enAttente}</strong>
          {stockage === "drive" && enAttente > 0 ? " (ils y partent peu à peu, toutes les quinze minutes)" : ""}.
        </p>

        {(service === "google" || service === "onedrive") && (
          <FormulaireAction action={connecterDrive} bouton={connecte ? `Reconnecter ${NOMS_SERVICE[service]}` : `Connecter ${NOMS_SERVICE[service]}`}>
            <input type="hidden" name="service" value={service} />
            <details className="rounded-xl border border-bordure/60 px-3 py-2">
              <summary className="min-h-12 cursor-pointer py-2 font-semibold">Déclarer l&apos;application chez {service === "google" ? "Google" : "Microsoft"} (une fois)</summary>
              <ol className="flex list-decimal flex-col gap-2 pb-2 pl-5 text-sm">
                {GUIDES[service].map((etape) => (
                  <li key={etape}>{etape.replace(/\*\*/g, "")}</li>
                ))}
              </ol>
            </details>
            <Champ label="Adresse de retour (à déclarer telle quelle)" name="retour" id={`retour-${service}`} defaultValue={adresseRetour(service)} readOnly />
            <Champ
              label={service === "google" ? "ID client" : "ID d'application (client)"}
              name="clientId"
              id={`clientId-${service}`}
              defaultValue={oauth?.clientId}
              autoComplete="off"
            />
            <Champ
              label="Secret"
              name="clientSecret"
              id={`clientSecret-${service}`}
              type="password"
              autoComplete="off"
              aide={oauth?.clientSecret ? "Un secret est enregistré : il ne s'affiche jamais. Laisse vide pour le garder." : "Il est rangé chiffré et ne s'affiche plus jamais."}
            />
            <p className="text-sm text-texte-secondaire">
              {service === "google"
                ? "L'application ne voit que les fichiers qu'elle crée dans ce Google Drive (autorisation « drive.file »)."
                : "L'application range ses fichiers dans le OneDrive du compte qui autorise l'accès."}{" "}
              « Connecter » ouvre la page d&apos;autorisation, puis revient ici.
            </p>
          </FormulaireAction>
        )}
      </div>
    </Carte>
  );
}
