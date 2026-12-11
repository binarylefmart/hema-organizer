import { connecterDrive, enregistrerStockageBureau } from "@/actions/bureau";
import { CACHE_KDRIVE_JOURS, cheminParDefaut, NOMS_SERVICE, serviceDuLien } from "@/lib/drive-regles";
import { estConnecte, getStockage } from "@/lib/drive";
import { getConfigKdrive } from "@/lib/drive/kdrive";
import { adresseRetour, getConfigOAuth, type ServiceOAuth } from "@/lib/drive/oauth";
import { db } from "@/lib/db";
import { identite } from "@/lib/identite";
import { Carte } from "@/components/ui/Carte";
import { Champ } from "@/components/ui/Champ";
import { ChampListe } from "@/components/ui/ChampListe";
import { FormulaireAction } from "@/components/ui/FormulaireAction";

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
  const [stockage, connecte, kdrive, oauth, surDrive, enAttente, club] = await Promise.all([
    getStockage(),
    service ? estConnecte(service) : Promise.resolve(false),
    getConfigKdrive(),
    service === "google" || service === "onedrive" ? getConfigOAuth(service) : Promise.resolve(null),
    db.documentBureau.count({ where: { distantId: { not: null } } }),
    db.documentBureau.count({ where: { distantId: null } }),
    identite(),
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
            "Règle d'abord le lien du Drive du club, dans « Réglages » : kDrive, Google Drive ou OneDrive."
          )}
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

        <FormulaireAction action={enregistrerStockageBureau} bouton="Enregistrer le stockage">
          <ChampListe
            label="Où ranger les documents du Bureau"
            name="stockage"
            id="stockage-choix"
            valeur={stockage}
            entrees={[
              { valeur: "serveur", libelle: "Sur le serveur de l'application" },
              { valeur: "drive", libelle: "Sur le Drive du club" },
            ]}
            aide={`Sur le serveur (par défaut, et tant que le Drive n'est pas connecté) : les documents restent sur le disque de l'application, avec la limite d'espace et l'effacement des archives réglés plus haut. Sur le Drive, ils y sont synchronisés, et le serveur n'en garde qu'une copie de passage, effacée ${CACHE_KDRIVE_JOURS} jours après la dernière consultation et rapatriée à la demande. Les membres ouvrent toujours les documents depuis l'application, qui vérifie qu'ils leur sont adressés.`}
          />
          {service === "kdrive" && (
            <Champ
              label="Jeton d'accès Infomaniak"
              name="jeton"
              id="jeton"
              type="password"
              autoComplete="off"
              aide={
                kdrive
                  ? "Un jeton est enregistré : il ne s'affiche jamais. Laisse vide pour le garder, ou colle un nouveau jeton pour le remplacer (par exemple s'il a expiré)."
                  : "À quoi il sert : il autorise l'application à déposer les documents du Bureau dans le kDrive du club et à les relire quand quelqu'un les ouvre. Sans jeton, les documents restent sur le serveur. Pour le créer : manager Infomaniak → ton profil → Développeur → Jetons d'API → « Créer un jeton », scope « drive » seulement, durée illimitée. Il est vérifié, rangé chiffré, et ne s'affiche plus jamais."
              }
            />
          )}
          <p className="text-sm text-texte-secondaire">
            Rien n&apos;est jamais effacé du Drive : c&apos;est l&apos;archive du club, même quand un message est effacé de l&apos;application. Changer ces réglages
            redemande ton code.
          </p>
          <p className="text-sm">
            Sur le Drive : <strong>{surDrive}</strong> document{surDrive > 1 ? "s" : ""} · sur le serveur seulement : <strong>{enAttente}</strong>
            {stockage === "drive" && enAttente > 0 ? " (ils y partent peu à peu, toutes les quinze minutes)" : ""}.
          </p>
        </FormulaireAction>
      </div>
    </Carte>
  );
}
